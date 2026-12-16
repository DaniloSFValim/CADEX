-- =====================================================================
-- Obras públicas agrupadas pelo CNPJ (20261223120000): a executora digitada
-- aparece com o nome do cadastro do mesmo CNPJ, ou com a grafia mais usada;
-- vincular_partes_cadastradas() aponta a licença para o cadastro sem mudar
-- o retrato da deferição; o CNPJ não vai para a consulta.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000801', 'gestor.cnpj@niteroi.test');
insert into servidores (user_id, nome, papel) values ('00000000-0000-4000-8000-000000000801', 'Gestor', 'gestor');

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000801', true);

do $$
declare op uuid; terc uuid;
begin
  insert into empresas (cnpj, razao_social, nome_fantasia, tipo, email, setores)
  values ('12345678000195', 'Operadora CNPJ S.A.', 'OpCnpj', 'operadora', 'op@c.test', '{telecom}') returning id into op;
  insert into empresas (cnpj, razao_social, nome_fantasia, tipo, email, setores)
  values ('44455566000183', 'Terceira Cadastrada Ltda.', 'Terceira', 'terceirizada', 't@c.test', '{telecom}') returning id into terc;

  -- Licenças antigas com a executora digitada: uma com o CNPJ da cadastrada
  -- (e grafia errada), três com um CNPJ sem cadastro em duas grafias.
  perform public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'P-80-1', 'numero', '801/2023', 'tipos_obra', array['vala'], 'escopo', 'Vala',
      'executora_razao_social', 'TERCIERA', 'executora_cnpj', '44455566000183', 'contratante_id', op,
      'protocolo_data', '2023-01-10', 'situacao', 'deferida', 'inicio_previsto', '2023-02-01', 'fim_previsto', '2023-03-01'),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua A', 'inicio_lat', -22.90, 'inicio_lng', -43.10)));
  perform public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'P-80-2', 'numero', '802/2023', 'tipos_obra', array['vala'], 'escopo', 'Vala',
      'executora_razao_social', 'EFATA', 'executora_cnpj', '77788899000183', 'contratante_id', op,
      'protocolo_data', '2023-01-10', 'situacao', 'deferida', 'inicio_previsto', '2023-02-01', 'fim_previsto', '2023-03-01'),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua B', 'inicio_lat', -22.90, 'inicio_lng', -43.10)));
  perform public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'P-80-3', 'numero', '803/2023', 'tipos_obra', array['vala'], 'escopo', 'Vala',
      'executora_razao_social', 'EFATA TELECOM', 'executora_cnpj', '77788899000183', 'contratante_id', op,
      'protocolo_data', '2023-01-10', 'situacao', 'deferida', 'inicio_previsto', '2023-02-01', 'fim_previsto', '2023-03-01'),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua C', 'inicio_lat', -22.90, 'inicio_lng', -43.10)));
  perform public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'P-80-4', 'numero', '804/2023', 'tipos_obra', array['vala'], 'escopo', 'Vala',
      'executora_razao_social', 'EFATA TELECOM', 'executora_cnpj', '77788899000183', 'contratante_id', op,
      'protocolo_data', '2023-01-10', 'situacao', 'deferida', 'inicio_previsto', '2023-02-01', 'fim_previsto', '2023-03-01'),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua D', 'inicio_lat', -22.90, 'inicio_lng', -43.10)));
end $$;

reset role;
set local role anon;
do $$
declare j jsonb := public.obras_publicas();
        nomes jsonb;
        lic jsonb;
begin
  select jsonb_object_agg(o ->> 'numero', o ->> 'executora') into nomes from jsonb_array_elements(j) o;
  perform pg_temp.assert(nomes ->> '801/2023' = 'Terceira', 'CNPJ cadastrado não levou ao nome do cadastro: ' || nomes::text);
  perform pg_temp.assert(nomes ->> '802/2023' = 'EFATA TELECOM' and nomes ->> '803/2023' = 'EFATA TELECOM',
    'grafias do mesmo CNPJ não foram unificadas: ' || nomes::text);
  perform pg_temp.assert(j::text not like '%77788899000183%' and j::text not like '%44455566000183%', 'CNPJ foi para a consulta');
  perform pg_temp.assert((public.estatisticas_publicas() ->> 'executoras')::int = 2, 'executoras contadas pela grafia');

  select public.licenca_publica(o ->> 'codigo') into lic from jsonb_array_elements(j) o where o ->> 'numero' = '802/2023';
  perform pg_temp.assert(lic -> 'executora' ->> 'razao_social' = 'EFATA TELECOM', 'página da licença com a grafia digitada');

  perform pg_temp.assert((public.obras_geojson() -> 'features' -> 0 -> 'properties' ->> 'executora') in ('Terceira', 'EFATA TELECOM'),
    'GeoJSON com a grafia digitada');
end $$;

do $$
begin
  perform public.nome_publico_sem_cadastro('77788899000183', 'x');
  raise exception 'ASSERT FALHOU: anônimo chamou nome_publico_sem_cadastro';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  perform public.vincular_partes_cadastradas();
  raise exception 'ASSERT FALHOU: anônimo chamou vincular_partes_cadastradas';
exception when insufficient_privilege then null;
end $$;

reset role;
do $$
declare l record; antes jsonb; terc uuid;
begin
  select id into terc from empresas where cnpj = '44455566000183';
  select empresas_no_deferimento into antes from licencas where numero = '801/2023';

  perform pg_temp.assert(public.vincular_partes_cadastradas() = 1, 'devia vincular só a licença com CNPJ cadastrado');

  select * into l from licencas where numero = '801/2023';
  perform pg_temp.assert(l.executora_id = terc and l.executora_razao_social is null and l.executora_cnpj is null,
    'licença não apontou para o cadastro');
  perform pg_temp.assert(l.empresas_no_deferimento = antes, 'o retrato da deferição mudou');
  perform pg_temp.assert(exists (select 1 from auditoria a where a.tabela = 'licencas' and a.registro_id = l.id
                                    and a.antes ->> 'executora_razao_social' = 'TERCIERA'),
    'a auditoria não guardou a grafia digitada');

  perform pg_temp.assert((select count(*) from licencas where executora_cnpj = '77788899000183' and executora_id is null) = 3,
    'vinculou CNPJ sem cadastro');
  perform pg_temp.assert(public.vincular_partes_cadastradas() = 0, 'a segunda chamada devia não fazer nada');
end $$;

rollback;
