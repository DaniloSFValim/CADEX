-- =====================================================================
-- CADEX — pedido de acesso das empresas ao portal e senha provisória
--
-- Quem pede: qualquer pessoa, pela página pública /empresa/acesso, com o
-- CNPJ de uma empresa ativa no cadastro e um e-mail do mesmo domínio do
-- e-mail do cadastro (ou o mesmo e-mail, quando o cadastro usa um
-- webmail como Gmail ou Hotmail). A resposta é sempre a mesma: o
-- formulário não revela se o CNPJ ou o e-mail existem.
--
-- Quem decide: só o gestor (aal2). Aprovar cria a conta de login na
-- Edge Function admin-contas (chave de serviço), que gera a senha
-- provisória e a mostra uma única vez ao gestor; o vínculo com a empresa
-- e a decisão são gravados aqui, com o token do gestor (auditoria).
--
-- Senha provisória: enquanto a conta de empresa não troca a senha que o
-- gestor recebeu, `empresa_do_usuario()` devolve nulo e o banco não
-- entrega nenhum dado da empresa. A marca é um resumo (md5) do hash da
-- senha em auth.users: trocar a senha muda o hash e a marca deixa de
-- valer sozinha, sem gatilho no schema auth.
--
-- Reversão: restaurar empresa_do_usuario() da migração do portal,
-- remover as funções, as tabelas solicitacoes_acesso e
-- senhas_provisorias e a coluna empresa_usuarios.cargo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Regra do e-mail
-- ---------------------------------------------------------------------
create or replace function public.dominio_webmail(p_dominio text)
returns boolean language sql immutable
set search_path = public as $$
  select lower(btrim(coalesce(p_dominio, ''))) in (
    'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br',
    'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.br', 'ymail.com', 'icloud.com', 'me.com',
    'bol.com.br', 'uol.com.br', 'terra.com.br', 'ig.com.br', 'globo.com', 'globomail.com',
    'zipmail.com.br', 'r7.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com'
  )
$$;

-- O e-mail pedido confere com o do cadastro: mesmo domínio, ou o mesmo
-- endereço quando o cadastro está num webmail (o domínio de um webmail
-- não identifica a empresa).
create or replace function public.email_confere_cadastro(p_email text, p_cadastro text)
returns boolean language sql immutable
set search_path = public as $$
  select case
    when coalesce(p_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
      or coalesce(btrim(p_cadastro), '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then false
    when public.dominio_webmail(split_part(btrim(p_cadastro), '@', 2))
      then lower(btrim(p_email)) = lower(btrim(p_cadastro))
    else lower(split_part(btrim(p_email), '@', 2)) = lower(split_part(btrim(p_cadastro), '@', 2))
  end
$$;

revoke execute on function public.dominio_webmail(text) from public, anon;
revoke execute on function public.email_confere_cadastro(text, text) from public, anon;
grant execute on function public.dominio_webmail(text) to authenticated;
grant execute on function public.email_confere_cadastro(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Cargo de quem tem acesso de empresa (vem do pedido; opcional nos
-- acessos criados à mão antes desta migração)
-- ---------------------------------------------------------------------
alter table public.empresa_usuarios
  add column cargo text check (cargo is null or btrim(cargo) <> '');

-- ---------------------------------------------------------------------
-- Pedidos de acesso
-- ---------------------------------------------------------------------
create table public.solicitacoes_acesso (
  id            uuid primary key default extensions.gen_random_uuid(),
  empresa_id    uuid not null references public.empresas(id) on delete cascade,
  nome          text not null check (char_length(btrim(nome)) between 3 and 120),
  cargo         text not null check (char_length(btrim(cargo)) between 2 and 80),
  email         text not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and email = lower(btrim(email))
                                     and char_length(email) <= 254),
  situacao      text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'recusada')),
  pedida_em     timestamptz not null default now(),
  decidida_em   timestamptz,
  decidida_por  uuid,
  motivo        text,
  user_id       uuid references auth.users(id) on delete set null,
  constraint sa_decisao check (
    (situacao = 'pendente' and decidida_em is null and decidida_por is null and motivo is null and user_id is null)
    or (situacao = 'aprovada' and decidida_em is not null and decidida_por is not null)
    or (situacao = 'recusada' and decidida_em is not null and decidida_por is not null
        and motivo is not null and btrim(motivo) <> '' and user_id is null)
  )
);

-- Um pedido pendente por e-mail: repetir o envio não duplica a fila.
create unique index solicitacoes_acesso_pendente_email
  on public.solicitacoes_acesso (email) where situacao = 'pendente';
create index solicitacoes_acesso_empresa_idx on public.solicitacoes_acesso (empresa_id, situacao);

create trigger zz_auditoria after insert or update or delete on public.solicitacoes_acesso
  for each row execute function public.registrar_auditoria();

-- Só o gestor lê (nomes e e-mails de pessoas). Ninguém grava direto:
-- o público pede por solicitar_acesso_empresa e o gestor decide pelas
-- funções abaixo.
alter table public.solicitacoes_acesso enable row level security;
revoke all on public.solicitacoes_acesso from anon, authenticated;
grant select on public.solicitacoes_acesso to authenticated;

create policy sa_gestor_ler on public.solicitacoes_acesso for select to authenticated
  using (public.is_gestor());

-- Limite de pedidos pendentes por empresa: um e-mail falso do domínio da
-- empresa não tem verificação, então a fila de cada empresa é limitada.
create or replace function public.solicitar_acesso_empresa(p_cnpj text, p_nome text, p_cargo text, p_email text)
returns void language plpgsql volatile security definer
set search_path = public as $$
declare
  v_cnpj  text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
  v_nome  text := btrim(coalesce(p_nome, ''));
  v_cargo text := btrim(coalesce(p_cargo, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_empresa public.empresas%rowtype;
begin
  -- Erros de preenchimento podem ser ditos: não revelam nada do cadastro.
  if char_length(v_cnpj) <> 14 then raise exception 'Informe o CNPJ com 14 dígitos.'; end if;
  if char_length(v_nome) not between 3 and 120 then raise exception 'Informe o nome completo.'; end if;
  if char_length(v_cargo) not between 2 and 80 then raise exception 'Informe o cargo.'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(v_email) > 254 then
    raise exception 'Informe um e-mail válido.';
  end if;

  -- Daqui em diante, qualquer recusa é silenciosa: a resposta é a mesma.
  select * into v_empresa from public.empresas where cnpj = v_cnpj and ativa;
  if not found or not public.email_confere_cadastro(v_email, v_empresa.email) then return; end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then return; end if;
  if (select count(*) from public.solicitacoes_acesso
       where empresa_id = v_empresa.id and situacao = 'pendente') >= 10 then return; end if;

  insert into public.solicitacoes_acesso (empresa_id, nome, cargo, email)
  values (v_empresa.id, v_nome, v_cargo, v_email)
  on conflict (email) where situacao = 'pendente' do nothing;
end $$;

revoke execute on function public.solicitar_acesso_empresa(text, text, text, text) from public;
grant execute on function public.solicitar_acesso_empresa(text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Senha provisória
-- ---------------------------------------------------------------------
create table public.senhas_provisorias (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  marca      text not null,
  marcada_em timestamptz not null default now()
);

-- Ninguém lê nem grava pela API: só as funções abaixo (donas da tabela).
alter table public.senhas_provisorias enable row level security;
revoke all on public.senhas_provisorias from anon, authenticated;

create or replace function public.senha_provisoria_pendente(p_user_id uuid)
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1
    from public.senhas_provisorias s
    join auth.users u on u.id = s.user_id
    where s.user_id = p_user_id
      and s.marca = md5(coalesce(u.encrypted_password, ''))
  )
$$;

revoke execute on function public.senha_provisoria_pendente(uuid) from public, anon, authenticated;

-- Marca a senha atual da conta de empresa como provisória. Chamada pela
-- Edge Function (chave de serviço) depois de criar a conta ou redefinir a
-- senha, e por aprovar_solicitacao_acesso. Conta de servidor não é marcada.
create or replace function public.marcar_senha_provisoria(p_user_id uuid)
returns void language plpgsql volatile security definer
set search_path = public as $$
begin
  if not exists (select 1 from public.empresa_usuarios where user_id = p_user_id) then return; end if;
  insert into public.senhas_provisorias (user_id, marca)
  select u.id, md5(coalesce(u.encrypted_password, '')) from auth.users u where u.id = p_user_id
  on conflict (user_id) do update set marca = excluded.marca, marcada_em = now();
end $$;

revoke execute on function public.marcar_senha_provisoria(uuid) from public, anon, authenticated;
grant execute on function public.marcar_senha_provisoria(uuid) to service_role;

-- A própria conta pergunta se ainda está com a senha provisória.
create or replace function public.minha_senha_provisoria()
returns boolean language sql stable security definer
set search_path = public as $$
  select public.senha_provisoria_pendente(auth.uid())
$$;

revoke execute on function public.minha_senha_provisoria() from public, anon;
grant execute on function public.minha_senha_provisoria() to authenticated;

-- Empresa do usuário logado: agora também exige que a senha provisória
-- já tenha sido trocada.
create or replace function public.empresa_do_usuario()
returns uuid language sql stable security definer
set search_path = public as $$
  select e.empresa_id
  from public.empresa_usuarios e
  join public.empresas x on x.id = e.empresa_id
  where e.user_id = auth.uid()
    and e.ativo
    and x.ativa
    and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    and not public.senha_provisoria_pendente(e.user_id)
$$;

-- ---------------------------------------------------------------------
-- Decisão do gestor
-- ---------------------------------------------------------------------
-- A conta de login (p_user_id) já foi criada pela Edge Function com o
-- e-mail do pedido. Aqui: vínculo com a empresa, decisão e senha
-- provisória, com o token do gestor (a auditoria registra o gestor).
create or replace function public.aprovar_solicitacao_acesso(p_id uuid, p_user_id uuid, p_papel text)
returns void language plpgsql volatile security definer
set search_path = public as $$
declare
  v public.solicitacoes_acesso%rowtype;
begin
  if not public.is_gestor() then raise exception 'Só o gestor aprova pedidos de acesso.'; end if;
  if p_papel not in ('representante', 'operador') then raise exception 'Papel inválido.'; end if;
  select * into v from public.solicitacoes_acesso where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v.situacao <> 'pendente' then raise exception 'Este pedido já foi decidido.'; end if;
  if not exists (select 1 from public.empresas where id = v.empresa_id and ativa) then
    raise exception 'A empresa foi desativada; recuse o pedido.';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and lower(u.email) = v.email) then
    raise exception 'A conta de login não corresponde ao e-mail do pedido.';
  end if;

  insert into public.empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email, cargo)
  values (p_user_id, v.empresa_id, p_papel, true, v.nome, v.email, v.cargo);

  update public.solicitacoes_acesso
     set situacao = 'aprovada', decidida_em = now(), decidida_por = auth.uid(), user_id = p_user_id
   where id = p_id;

  perform public.marcar_senha_provisoria(p_user_id);
end $$;

create or replace function public.recusar_solicitacao_acesso(p_id uuid, p_motivo text)
returns void language plpgsql volatile security definer
set search_path = public as $$
declare
  v_situacao text;
begin
  if not public.is_gestor() then raise exception 'Só o gestor recusa pedidos de acesso.'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Informe o motivo da recusa.'; end if;
  select situacao into v_situacao from public.solicitacoes_acesso where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_situacao <> 'pendente' then raise exception 'Este pedido já foi decidido.'; end if;
  update public.solicitacoes_acesso
     set situacao = 'recusada', decidida_em = now(), decidida_por = auth.uid(), motivo = btrim(p_motivo)
   where id = p_id;
end $$;

revoke execute on function public.aprovar_solicitacao_acesso(uuid, uuid, text) from public, anon;
revoke execute on function public.recusar_solicitacao_acesso(uuid, text) from public, anon;
grant execute on function public.aprovar_solicitacao_acesso(uuid, uuid, text) to authenticated;
grant execute on function public.recusar_solicitacao_acesso(uuid, text) to authenticated;
