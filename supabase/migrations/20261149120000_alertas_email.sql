-- =====================================================================
-- CADEX — Fase 2: alertas regulatórios por e-mail.
--
-- 1. Cadastro vencendo: avisa a empresa 30, 15 e 5 dias antes de vencer a
--    validade da inscrição no CADEX (um aviso por marco).
-- 2. Obra com prazo vencido: avisa a executora e os gestores da Prefeitura
--    quando a licença deferida passa do fim previsto sem conclusão (um aviso).
--
-- O banco só calcula quem deve ser avisado e guarda o histórico; quem envia
-- é a função `alertas-email`, com a chave de serviço. A tabela de envios
-- impede repetir o mesmo aviso ao mesmo destinatário.
--
-- Reversão: remover alertas_pendentes, alerta_marco_cadastro e a tabela
-- alertas_email_envios. Não altera dados existentes.
-- =====================================================================

create table public.alertas_email_envios (
  id            uuid primary key default extensions.gen_random_uuid(),
  tipo          text not null check (tipo in ('cadastro_vencendo', 'obra_prazo_vencido')),
  referencia_id uuid not null,      -- empresa (cadastro) ou licença (obra)
  marco         text not null,      -- '30' | '15' | '5' | 'vencida'
  destinatario  text not null check (btrim(destinatario) <> ''),
  status        text not null check (status in ('enviado', 'falhou')),
  erro          text,
  enviado_em    timestamptz not null default now(),
  unique (tipo, referencia_id, marco, destinatario)
);

create index alertas_email_envios_data_idx on public.alertas_email_envios (enviado_em desc);

revoke all on public.alertas_email_envios from public, anon, authenticated;
grant select on public.alertas_email_envios to authenticated;
alter table public.alertas_email_envios enable row level security;

-- Só gestor acompanha o histórico; ninguém grava pelo navegador.
create policy alertas_email_envios_gestor_le on public.alertas_email_envios
  for select to authenticated using (public.is_gestor());

-- Marco do aviso de cadastro: o menor marco já alcançado. Se a rotina diária
-- falhar um dia, o aviso sai no dia seguinte; a tabela de envios evita repetir.
create or replace function public.alerta_marco_cadastro(p_dias int)
returns text language sql immutable as $$
  select case
    when p_dias < 0   then null
    when p_dias <= 5  then '5'
    when p_dias <= 15 then '15'
    when p_dias <= 30 then '30'
    else null end;
$$;

create or replace function public.alertas_pendentes(p_hoje date default null)
returns table (
  tipo          text,
  referencia_id uuid,
  marco         text,
  empresa_nome  text,
  descricao     text,
  data_limite   date,
  destinatario  text
)
language sql stable security definer
set search_path = public as $$
  with hoje as (
    select coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date) as d
  ),
  -- E-mail da empresa e das contas ativas do portal (perfil único "empresa" desde 20261227120000;
  -- esta migração ainda não foi aplicada em produção, por isso a regra nova entra aqui).
  contatos_empresa as (
    select e.id as empresa_id, lower(btrim(e.email)) as email from public.empresas e
    union
    select eu.empresa_id, lower(btrim(u.email))
      from public.empresa_usuarios eu join auth.users u on u.id = eu.user_id
     where eu.ativo and u.email is not null
  ),
  gestores as (
    select lower(btrim(u.email)) as email
      from public.servidores s join auth.users u on u.id = s.user_id
     where s.ativo and s.papel in ('gestor', 'fiscal') and u.email is not null
  ),
  cadastro as (
    select 'cadastro_vencendo'::text as tipo, e.id as referencia_id,
           public.alerta_marco_cadastro(e.validade_ate - h.d) as marco,
           coalesce(e.nome_fantasia, e.razao_social) as empresa_nome,
           'Inscrição no CADEX (CNPJ ' || e.cnpj || ')' as descricao,
           e.validade_ate as data_limite, c.email as destinatario
      from public.empresas e cross join hoje h
      join contatos_empresa c on c.empresa_id = e.id
     where e.situacao in ('deferida', 'apta', 'em_saneamento')
       and e.validade_ate is not null
       and public.alerta_marco_cadastro(e.validade_ate - h.d) is not null
  ),
  obras as (
    select l.id, l.executora_id, l.processo_sei, l.numero, l.fim_previsto
      from public.licencas l cross join hoje h
     where l.situacao = 'deferida' and l.concluida_em is null
       and l.fim_previsto is not null and l.fim_previsto < h.d
  ),
  obra as (
    select 'obra_prazo_vencido'::text, o.id, 'vencida'::text,
           coalesce(e.nome_fantasia, e.razao_social),
           'Licença ' || coalesce(o.numero, 'sem número') || ' — processo ' || o.processo_sei,
           o.fim_previsto, d.email
      from obras o join public.empresas e on e.id = o.executora_id
      join lateral (
        select c.email from contatos_empresa c where c.empresa_id = o.executora_id
        union select g.email from gestores g
      ) d on true
  ),
  todos as (select * from cadastro union all select * from obra)
  select t.* from todos t
   where t.destinatario <> ''
     and not exists (
       select 1 from public.alertas_email_envios a
        where a.tipo = t.tipo and a.referencia_id = t.referencia_id
          and a.marco = t.marco and a.destinatario = t.destinatario
          and a.status = 'enviado');
$$;

revoke execute on function public.alerta_marco_cadastro(int) from public, anon;
revoke execute on function public.alertas_pendentes(date) from public, anon, authenticated;
-- Só a chave de serviço (função alertas-email) calcula e grava envios.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.alertas_email_envios to service_role;
    grant execute on function public.alertas_pendentes(date) to service_role;
  end if;
end $$;
