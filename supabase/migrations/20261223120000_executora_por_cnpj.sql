-- Obras públicas agrupadas pela empresa, não pela grafia (decisão do gestor, 16/12/2026).
--
-- Licença anterior ao CADEX pode ter executora ou contratante "sem cadastro":
-- o servidor digita a razão social e o CNPJ. A consulta pública agrupava as
-- obras pelo nome digitado, então erros de grafia viravam empresas diferentes.
-- Em produção: "ÁGAUS DE NITERÓI" e "ÁGUAS DE NITRERÓI" separavam 2 das 75
-- obras da Águas de Niterói; "EFATÁ" e "EFATÁ TELECOM" (16 obras) e "AMP" e
-- "AMP CONSTRUTORA" (10) dividiam uma empresa em duas. O indicador
-- "Empresas executoras" mostrava 25, e as empresas eram 21.
--
-- 1. nome_publico_sem_cadastro(cnpj, nome): um nome por CNPJ. Se o CNPJ é de
--    empresa cadastrada, vale o nome do cadastro. Se não é, vale a grafia mais
--    usada nas licenças públicas com aquele CNPJ (empate: a mais recente).
--    Sem CNPJ, o nome digitado. O CNPJ só é usado para agrupar e não vai
--    para a consulta. obras_publicas, obras_geojson e licenca_publica usam a
--    função, e estatisticas_publicas já lê obras_publicas.
-- 2. vincular_partes_cadastradas(): a licença com executora "sem cadastro"
--    cujo CNPJ é de uma (e só uma) empresa cadastrada passa a apontar para o
--    cadastro. Em produção são as 75 licenças da Águas de Niterói, cadastrada
--    em 24/11/2026, antes de todas elas. O retrato da deferição
--    (empresas_no_deferimento) é devolvido ao que era: guarda o que se
--    registrou ao deferir, e o vínculo é correção posterior. A auditoria
--    guarda o nome e o CNPJ digitados. Sem vínculo continua permitido: é
--    preciso para as licenças emitidas antes do CADEX.
--
-- Reversão: recriar obras_publicas, obras_geojson e licenca_publica como em
-- 20261130120000_trecho_segmentos.sql; apagar as duas funções. O vínculo
-- se desfaz pelos valores "antes" da auditoria (tabela licencas).

create or replace function public.nome_publico_sem_cadastro(p_cnpj text, p_nome text)
returns text language sql stable security definer
set search_path = public, extensions as $$
  select case when p_cnpj is null then p_nome else coalesce(
    (select coalesce(nullif(btrim(e.nome_fantasia), ''), e.razao_social)
       from public.empresas e
      where e.cnpj = p_cnpj and not e.teste
      order by e.criado_em limit 1),
    (select g.nome from (
       select x.nome, count(*) as qtd, max(x.em) as ultimo
         from (select l.executora_razao_social as nome, l.criado_em as em
                 from public.licencas l
                where l.executora_cnpj = p_cnpj and l.executora_razao_social is not null
                  and l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
                  and public.licenca_do_publico(l)
               union all
               select l.contratante_razao_social, l.criado_em
                 from public.licencas l
                where l.contratante_cnpj = p_cnpj and l.contratante_razao_social is not null
                  and l.contratante_cpf is null
                  and l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
                  and public.licenca_do_publico(l)) x
        group by x.nome
        order by qtd desc, ultimo desc, x.nome
        limit 1) g),
    p_nome) end;
$$;

revoke execute on function public.nome_publico_sem_cadastro(text, text) from public, anon, authenticated;

comment on function public.nome_publico_sem_cadastro(text, text) is
  'Nome público de executora ou contratante sem cadastro: o do cadastro com o mesmo CNPJ, ou a grafia mais usada nas licenças públicas com o CNPJ. Só para as funções da consulta.';

create or replace function public.obras_publicas()
returns jsonb language sql stable security definer
set search_path = public, extensions as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', l.codigo_publico,
      'setor', l.setor,
      'tipo_intervencao', l.tipo_intervencao,
      'origem', l.origem_intervencao,
      'numero', l.numero,
      'tipos_obra', l.tipos_obra,
      'escopo', l.escopo,
      'inicio_previsto', l.inicio_previsto,
      'fim_previsto', l.fim_previsto,
      'validade_ate', l.validade_ate,
      'situacao', public.situacao_publica(l, hoje.d, exists (select 1 from public.licenca_suspensoes s where s.licenca_id = l.id and s.fim is null)),
      'executora', coalesce(nullif(btrim(ex.nome_fantasia), ''), ex.razao_social,
                            public.nome_publico_sem_cadastro(l.executora_cnpj, l.executora_razao_social)),
      'contratante', coalesce(nullif(btrim(co.nome_fantasia), ''), co.razao_social,
                              nullif(btrim(og.sigla), ''), og.nome,
                              case when l.contratante_cpf is null
                                then public.nome_publico_sem_cadastro(l.contratante_cnpj, l.contratante_razao_social) end),
      'trechos', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'logradouro', t.logradouro, 'bairro', t.bairro,
                 'inicio', jsonb_build_array(t.inicio_lng, t.inicio_lat),
                 'fim', case when t.fim_lat is null then null else jsonb_build_array(t.fim_lng, t.fim_lat) end,
                 'area', case when t.area is null then null else ST_AsGeoJSON(t.area)::jsonb end,
                 'segmentos', case when t.segmentos is null then null else ST_AsGeoJSON(t.segmentos)::jsonb end)
               order by t.ordem)
          from public.licenca_trechos t where t.licenca_id = l.id), '[]'::jsonb))
    order by l.fim_previsto desc), '[]'::jsonb)
    from public.licencas l
    cross join hoje
    left join public.empresas ex on ex.id = l.executora_id
    left join public.empresas co on co.id = l.contratante_id
    left join public.orgaos_publicos og on og.id = l.orgao_contratante_id
   where l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
     and public.licenca_do_publico(l);
$$;

create or replace function public.obras_geojson()
returns jsonb language sql stable security definer
set search_path = public, extensions as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(f.feature order by f.fim_previsto desc nulls last, f.ordem), '[]'::jsonb)
  )
  from (
    select l.fim_previsto, t.ordem,
      jsonb_build_object(
        'type', 'Feature',
        'geometry', case
          when t.segmentos is not null then ST_AsGeoJSON(t.segmentos)::jsonb
          when t.fim_lat is null or t.fim_lng is null
            then jsonb_build_object('type', 'Point',
                   'coordinates', jsonb_build_array(t.inicio_lng, t.inicio_lat))
          else jsonb_build_object('type', 'LineString',
                 'coordinates', jsonb_build_array(
                   jsonb_build_array(t.inicio_lng, t.inicio_lat),
                   jsonb_build_array(t.fim_lng, t.fim_lat))) end,
        'properties', jsonb_build_object(
          'codigo', l.codigo_publico,
          'setor', l.setor,
          'tipo_intervencao', l.tipo_intervencao,
          'origem', l.origem_intervencao,
          'numero', l.numero,
          'tipos_obra', l.tipos_obra,
          'escopo', l.escopo,
          'situacao', public.situacao_publica(l, hoje.d, exists (select 1 from public.licenca_suspensoes s where s.licenca_id = l.id and s.fim is null)),
          'inicio_previsto', l.inicio_previsto,
          'fim_previsto', l.fim_previsto,
          'executora', coalesce(nullif(btrim(ex.nome_fantasia), ''), ex.razao_social,
                                public.nome_publico_sem_cadastro(l.executora_cnpj, l.executora_razao_social)),
          'contratante', coalesce(nullif(btrim(co.nome_fantasia), ''), co.razao_social,
                                  nullif(btrim(og.sigla), ''), og.nome,
                                  case when l.contratante_cpf is null
                                    then public.nome_publico_sem_cadastro(l.contratante_cnpj, l.contratante_razao_social) end),
          'logradouro', t.logradouro,
          'bairro', t.bairro)
      ) as feature
      from public.licencas l
      cross join hoje
      join public.licenca_trechos t on t.licenca_id = l.id
      left join public.empresas ex on ex.id = l.executora_id
      left join public.empresas co on co.id = l.contratante_id
      left join public.orgaos_publicos og on og.id = l.orgao_contratante_id
     where l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
       and public.licenca_do_publico(l)
  ) f;
$$;

create or replace function public.licenca_publica(p_codigo text)
returns jsonb language sql stable security definer
set search_path = public, extensions as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'numero', l.numero,
    'processo_sei', l.processo_sei,
    'tipos_obra', l.tipos_obra,
    'escopo', l.escopo,
    'inicio_previsto', l.inicio_previsto,
    'fim_previsto', l.fim_previsto,
    'concluida_em', l.concluida_em,
    'setor', l.setor,
    'tipo_intervencao', l.tipo_intervencao,
    'origem', l.origem_intervencao,
    'imovel_endereco', l.imovel_endereco,
    'anterior_resolucao', l.anterior_resolucao and l.setor = 'telecom',
    'situacao', public.situacao_publica(l, hoje.d, exists (select 1 from public.licenca_suspensoes s where s.licenca_id = l.id and s.fim is null)),
    'hoje', hoje.d,
    'executora', case
      when ex.id is not null then jsonb_build_object(
        'razao_social', ex.razao_social, 'nome_fantasia', ex.nome_fantasia, 'codigo_cadex', ex.codigo_cadex,
        'situacao_cadex', public.situacao_efetiva(ex.situacao, ex.validade_ate))
      else jsonb_build_object('razao_social', public.nome_publico_sem_cadastro(l.executora_cnpj, l.executora_razao_social),
                              'nome_fantasia', null, 'codigo_cadex', null, 'situacao_cadex', null) end,
    'contratante', case
      when co.id is not null then jsonb_build_object(
        'razao_social', co.razao_social, 'nome_fantasia', co.nome_fantasia, 'codigo_cadex', co.codigo_cadex)
      -- Órgão público contratante: a sigla aparece como "nome fantasia".
      when og.id is not null then jsonb_build_object(
        'razao_social', og.nome, 'nome_fantasia', og.sigla, 'codigo_cadex', null)
      -- Pessoa física (CPF): o nome não é publicado (LGPD).
      when l.contratante_razao_social is not null and l.contratante_cpf is null then jsonb_build_object(
        'razao_social', public.nome_publico_sem_cadastro(l.contratante_cnpj, l.contratante_razao_social),
        'nome_fantasia', null, 'codigo_cadex', null) end,
    'trechos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'logradouro', t.logradouro, 'bairro', t.bairro, 'referencia', t.referencia,
               'inicio_lat', t.inicio_lat, 'inicio_lng', t.inicio_lng, 'fim_lat', t.fim_lat, 'fim_lng', t.fim_lng,
               'segmentos', case when t.segmentos is null then null else ST_AsGeoJSON(t.segmentos)::jsonb end)
             order by t.ordem)
        from public.licenca_trechos t where t.licenca_id = l.id), '[]'::jsonb))
    from public.licencas l
    cross join hoje
    left join public.empresas ex on ex.id = l.executora_id
    left join public.empresas co on co.id = l.contratante_id
    left join public.orgaos_publicos og on og.id = l.orgao_contratante_id
   where l.codigo_publico = lower(btrim(p_codigo))
     and l.situacao in ('deferida', 'cancelada') and l.excluida_em is null
     and public.licenca_do_publico(l);
$$;

-- Vincula ao cadastro a executora "sem cadastro" cujo CNPJ é de uma só empresa
-- cadastrada (fora as de teste). Devolve quantas licenças vinculou.
create or replace function public.vincular_partes_cadastradas()
returns integer language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_n integer;
begin
  create temporary table if not exists pg_temp.vinculo_cadastro (
    licenca_id uuid primary key, empresa_id uuid not null, retrato jsonb
  ) on commit drop;
  truncate pg_temp.vinculo_cadastro;

  insert into pg_temp.vinculo_cadastro (licenca_id, empresa_id, retrato)
  select l.id, e.id, l.empresas_no_deferimento
    from public.licencas l
    join public.empresas e on e.cnpj = l.executora_cnpj and not e.teste
   where l.executora_id is null and l.executora_cnpj is not null and l.excluida_em is null
     and (select count(*) from public.empresas e2 where e2.cnpj = l.executora_cnpj and not e2.teste) = 1;

  update public.licencas l
     set executora_id = v.empresa_id, executora_razao_social = null, executora_cnpj = null
    from pg_temp.vinculo_cadastro v
   where l.id = v.licenca_id;
  get diagnostics v_n = row_count;

  -- Mudar a executora refaz o retrato da deferição; ele volta ao registrado.
  update public.licencas l
     set empresas_no_deferimento = v.retrato
    from pg_temp.vinculo_cadastro v
   where l.id = v.licenca_id and l.empresas_no_deferimento is distinct from v.retrato;

  return v_n;
end;
$$;

revoke execute on function public.vincular_partes_cadastradas() from public, anon, authenticated;

comment on function public.vincular_partes_cadastradas() is
  'Correção de dados: aponta para o cadastro a executora digitada cujo CNPJ é de uma só empresa cadastrada. Só pelo dono do banco.';

select public.vincular_partes_cadastradas();
