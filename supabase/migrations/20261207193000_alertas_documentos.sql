-- CADEX — alerta antecipado de documentos, reaproveitando a rotina diária existente.
-- Sem arquivos, CPF ou contatos de terceiros no conteúdo do e-mail.
begin;
alter table public.alertas_email_envios drop constraint alertas_email_envios_tipo_check;
alter table public.alertas_email_envios add constraint alertas_email_envios_tipo_check
  check (tipo in ('cadastro_vencendo', 'obra_prazo_vencido', 'documento_vencendo'));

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
  -- E-mail da empresa e dos representantes ativos do portal.
  contatos_empresa as (
    select e.id as empresa_id, lower(btrim(e.email)) as email from public.empresas e
    union
    select eu.empresa_id, lower(btrim(u.email))
      from public.empresa_usuarios eu join auth.users u on u.id = eu.user_id
     where eu.ativo and eu.papel = 'representante' and u.email is not null
  ),
  gestores as (
    select lower(btrim(u.email)) as email
      from public.servidores s join auth.users u on u.id = s.user_id
     where s.ativo and s.papel = 'gestor' and u.email is not null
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
  -- Apenas o registro mais recente de cada tipo representa a situação atual.
  -- Não filtrar status antes do DISTINCT: uma pendência nova substitui a entrega antiga.
  documentos_atuais as (
    select distinct on (d.empresa_id, d.tipo) d.*
      from public.documentos d
     order by d.empresa_id, d.tipo, d.enviado_em desc, d.id desc
  ),
  contatos_documentos as (
    select empresa_id, email from contatos_empresa
    union
    select rt.empresa_id, lower(btrim(rt.email))
      from public.responsaveis_tecnicos rt
     where rt.ativo and rt.email is not null
  ),
  documento as (
    select 'documento_vencendo'::text as tipo, d.id as referencia_id,
           -- A validade integra a chave do marco: renovar o mesmo registro rearma o aviso.
           public.alerta_marco_cadastro(d.validade - h.d) || ':' || d.validade::text as marco,
           coalesce(nullif(btrim(e.nome_fantasia), ''), e.razao_social) as empresa_nome,
           td.nome || ' (CNPJ ' || e.cnpj || ')' as descricao,
           d.validade as data_limite, c.email as destinatario
      from documentos_atuais d
      join public.empresas e on e.id = d.empresa_id and e.ativa and not e.teste
      join public.tipos_documento td on td.codigo = d.tipo and td.tem_validade
      join contatos_documentos c on c.empresa_id = e.id
      cross join hoje h
     where d.status = 'entregue' and d.validade is not null
       and public.alerta_marco_cadastro(d.validade - h.d) is not null
  ),
  todos as (select * from cadastro union all select * from obra union all select * from documento)
  select t.* from todos t
   where t.destinatario ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
     and not exists (
       select 1 from public.alertas_email_envios a
        where a.tipo = t.tipo and a.referencia_id = t.referencia_id
          and a.marco = t.marco and a.destinatario = t.destinatario
          and a.status = 'enviado')
    order by t.data_limite, t.tipo, t.referencia_id, t.destinatario;
$$;

revoke execute on function public.alertas_pendentes(date) from public, anon, authenticated;
grant execute on function public.alertas_pendentes(date) to service_role;
grant all on public.alertas_email_envios to service_role;
commit;
