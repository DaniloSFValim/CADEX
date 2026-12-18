-- =====================================================================
-- Perfis do CADEX, estanques entre órgãos (decisão do gestor, 18/12/2026):
--
--   SECONSER: gestor, fiscal e licenciador.
--   CISP:     cisp (órgão de apoio à SECONSER na rua: confere se a empresa
--             abordada está cadastrada; só consulta).
--   Empresa:  empresa (registra serviços programados e emergências).
--
-- 1. Novo perfil "fiscal": faz tudo o que o gestor faz (cria e altera o
--    cadastro, decide, emite), menos administrar o sistema: nunca é
--    administrador de contas (servidores_administrador_so_gestor continua
--    exigindo papel = 'gestor'). is_gestor() passa a valer para os dois.
-- 2. O perfil CISP não se troca: um servidor da SECONSER nunca vira CISP, e
--    uma conta CISP nunca vira outro perfil. Quem muda de órgão recebe outra
--    conta (a antiga é desativada), para a auditoria nunca misturar o que a
--    pessoa fez em cada órgão. Entre os perfis da SECONSER a troca segue
--    permitida e auditada.
-- 3. Conta de empresa não é conta de servidor: a lista da administração de
--    contas (admin_listar_contas) deixa de mostrá-las como "sem acesso ao
--    CADEX". Elas são geridas na ficha da empresa e nos pedidos de acesso.
-- 4. A exclusividade servidor x empresa (eu_exclusivo) passa a valer também
--    quando o user_id de um servidor é alterado, não só na inclusão.
-- 5. Conta de empresa tem um perfil só, "empresa" (acabam representante e
--    operador). Valores antigos ainda enviados por telas ou funções em
--    trânsito são gravados como "empresa".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfil fiscal
-- ---------------------------------------------------------------------
alter table public.servidores drop constraint servidores_papel_check;
alter table public.servidores add constraint servidores_papel_check
  check (papel in ('gestor', 'fiscal', 'licenciador', 'cisp'));

create or replace function public.is_gestor()
returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from public.servidores
                  where user_id = auth.uid() and papel in ('gestor', 'fiscal') and ativo)
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

comment on function public.is_gestor() is
  'Gestor ou fiscal da SECONSER, ativo e com verificação em duas etapas. Administrar contas é is_administrador().';

-- ---------------------------------------------------------------------
-- 2 a 4. CISP estanque, contas de empresa fora da lista, exclusividade
-- ---------------------------------------------------------------------
create or replace function public.servidores_cisp_estanque()
returns trigger language plpgsql
set search_path = public as $$
begin
  if old.papel is distinct from new.papel and 'cisp' in (old.papel, new.papel) then
    raise exception 'O perfil CISP não se troca por outro. Desative esta conta e crie uma nova com o perfil certo.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke execute on function public.servidores_cisp_estanque() from public, anon, authenticated;

create trigger servidores_cisp_estanque
  before update of papel on public.servidores
  for each row execute function public.servidores_cisp_estanque();

drop trigger servidores_exclusivo on public.servidores;
create trigger servidores_exclusivo
  before insert or update of user_id on public.servidores
  for each row execute function public.eu_exclusivo();

create or replace function public.admin_listar_contas()
returns table (
  user_id uuid, email text, nome text, papel text, administrador boolean, ativo boolean,
  criado_em timestamptz, ultimo_acesso timestamptz, mfa_ativa boolean, matricula text, cargo text
)
language plpgsql stable security definer
set search_path = public as $$
begin
  if not public.is_administrador() then
    raise exception 'Só administrador gerencia contas.' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, s.nome, s.papel, coalesce(s.administrador, false), coalesce(s.ativo, false),
           u.created_at, u.last_sign_in_at,
           exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
           s.matricula, s.cargo
      from auth.users u
      left join public.servidores s on s.user_id = u.id
     -- Conta de empresa (ativa ou não) nunca aparece entre as de servidores.
     where not exists (select 1 from public.empresa_usuarios e where e.user_id = u.id)
     order by s.nome is null, s.nome, u.email;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Perfil único de empresa
-- ---------------------------------------------------------------------
create or replace function public.empresa_usuarios_papel_unico()
returns trigger language plpgsql
set search_path = public as $$
begin
  new.papel := 'empresa';
  return new;
end $$;

revoke execute on function public.empresa_usuarios_papel_unico() from public, anon, authenticated;

create trigger empresa_usuarios_papel_unico
  before insert or update of papel on public.empresa_usuarios
  for each row execute function public.empresa_usuarios_papel_unico();

alter table public.empresa_usuarios drop constraint empresa_usuarios_papel_check;
update public.empresa_usuarios set papel = 'empresa' where papel <> 'empresa';
alter table public.empresa_usuarios alter column papel set default 'empresa';
alter table public.empresa_usuarios add constraint empresa_usuarios_papel_check check (papel = 'empresa');

-- A aprovação do pedido de acesso não escolhe mais papel: o parâmetro fica, e aceita os
-- valores antigos, para a função admin-contas em trânsito continuar funcionando; grava "empresa".
create or replace function public.aprovar_solicitacao_acesso(p_id uuid, p_user_id uuid, p_papel text)
returns void language plpgsql volatile security definer
set search_path = public as $$
declare
  v public.solicitacoes_acesso%rowtype;
begin
  if not public.is_gestor() then raise exception 'Só o gestor aprova pedidos de acesso.'; end if;
  if p_papel is not null and p_papel not in ('empresa', 'representante', 'operador') then
    raise exception 'Papel inválido.';
  end if;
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
  values (p_user_id, v.empresa_id, 'empresa', true, v.nome, v.email, v.cargo);

  update public.solicitacoes_acesso
     set situacao = 'aprovada', decidida_em = now(), decidida_por = auth.uid(), user_id = p_user_id
   where id = p_id;

  perform public.marcar_senha_provisoria(p_user_id);
end $$;
