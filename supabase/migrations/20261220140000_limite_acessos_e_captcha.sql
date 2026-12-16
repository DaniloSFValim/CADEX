-- Pedido de acesso ao portal: no máximo 5 pessoas por empresa e captcha
-- (decisão do gestor, 16/12/2026).
--
-- 1. Limite de 5 acessos ativos por empresa, imposto em empresa_usuarios:
--    vale para a aprovação de pedido, para o acesso criado à mão pelo
--    administrador e para a reativação de um acesso. Para liberar outra
--    pessoa, desativa-se um acesso antes. A empresa é travada durante a
--    conferência, para duas aprovações simultâneas não passarem de 5.
-- 2. O pedido público só entra enquanto acessos ativos + pedidos pendentes
--    da empresa forem menos de 5 (antes: até 10 pendentes). Acima disso o
--    pedido é descartado em silêncio, como os demais casos.
-- 3. Captcha: o pedido deixa de ser chamado direto pelo navegador. Só a
--    Edge Function pedido-acesso (chave de serviço), depois de conferir o
--    captcha, chama solicitar_acesso_empresa. Sem isso, o captcha seria
--    contornado chamando a função do banco direto. O captcha é próprio
--    (prova de trabalho, sem serviço de terceiros); captcha_desafios_usados
--    guarda cada desafio resolvido até ele expirar, para valer uma vez só.

create or replace function public.empresa_usuarios_limite()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if new.ativo and (tg_op = 'INSERT' or not old.ativo or new.empresa_id is distinct from old.empresa_id) then
    perform 1 from public.empresas where id = new.empresa_id for update;
    if (select count(*) from public.empresa_usuarios u
         where u.empresa_id = new.empresa_id and u.ativo and u.user_id <> new.user_id) >= 5 then
      raise exception 'Esta empresa já tem 5 pessoas com acesso ao portal. Desative um acesso antes de liberar outro.';
    end if;
  end if;
  return new;
end $$;

revoke execute on function public.empresa_usuarios_limite() from public, anon, authenticated;

create trigger empresa_usuarios_limite
  before insert or update of ativo, empresa_id on public.empresa_usuarios
  for each row execute function public.empresa_usuarios_limite();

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
  -- Até 5 pessoas por empresa: quem já tem acesso mais quem aguarda decisão.
  if (select count(*) from public.empresa_usuarios where empresa_id = v_empresa.id and ativo)
     + (select count(*) from public.solicitacoes_acesso where empresa_id = v_empresa.id and situacao = 'pendente') >= 5 then
    return;
  end if;

  insert into public.solicitacoes_acesso (empresa_id, nome, cargo, email)
  values (v_empresa.id, v_nome, v_cargo, v_email)
  on conflict (email) where situacao = 'pendente' do nothing;
end $$;

-- Só a Edge Function (chave de serviço) chama o pedido, depois do captcha.
revoke execute on function public.solicitar_acesso_empresa(text, text, text, text) from public, anon, authenticated;
grant execute on function public.solicitar_acesso_empresa(text, text, text, text) to service_role;

-- Desafios do captcha já usados (uso único). Sem política: só a função lê e grava.
create table public.captcha_desafios_usados (
  assinatura text primary key check (assinatura ~ '^[0-9a-f]{64}$'),
  expira_em  timestamptz not null
);
alter table public.captcha_desafios_usados enable row level security;
revoke all on table public.captcha_desafios_usados from public, anon, authenticated;
comment on table public.captcha_desafios_usados is
  'Captcha do pedido de acesso: assinatura de cada desafio já usado, até expirar. Só consumir_desafio_captcha (chave de serviço) acessa.';

-- Devolve true na primeira vez que o desafio é usado e false depois (ou se já expirou).
create or replace function public.consumir_desafio_captcha(p_assinatura text, p_expira timestamptz)
returns boolean language plpgsql volatile security definer
set search_path = public as $$
begin
  if p_assinatura is null or p_expira is null or p_expira <= now() then return false; end if;
  delete from public.captcha_desafios_usados where expira_em <= now();
  insert into public.captcha_desafios_usados (assinatura, expira_em)
  values (p_assinatura, p_expira)
  on conflict (assinatura) do nothing;
  return found;
end $$;

revoke execute on function public.consumir_desafio_captcha(text, timestamptz) from public, anon, authenticated;
grant execute on function public.consumir_desafio_captcha(text, timestamptz) to service_role;
