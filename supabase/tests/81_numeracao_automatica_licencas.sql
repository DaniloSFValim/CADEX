-- =====================================================================
-- Numeração automática das licenças (20261224120000): de 2027 em diante
-- o CADEX gera 000/AAAA ao gravar a licença deferida sem número, numa
-- sequência por ano que começa depois do maior número já gravado e nunca
-- muda; número de 2027 em diante não se digita; de 2026 para trás, sim.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

create or replace function pg_temp.recusa(p_sql text, p_trecho text, p_msg text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_trecho in sqlerrm) = 0 then raise exception 'ASSERT FALHOU: % (erro: %)', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'ASSERT FALHOU: % (não recusou)', p_msg;
end;
$$;

-- Grava uma licença nova pela mesma função da tela e devolve o id.
create or replace function pg_temp.licenca(p_sei text, p_numero text, p_situacao text default 'deferida')
returns uuid language plpgsql as $$
begin
  return public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', p_sei, 'numero', p_numero, 'tipos_obra', array['vala'], 'escopo', 'Vala',
      'executora_razao_social', 'EXECUTORA', 'executora_cnpj', '77788899000183',
      'contratante_id', (select id from public.empresas where cnpj = '12345678000195'),
      'protocolo_data', '2023-01-10', 'situacao', p_situacao, 'inicio_previsto', '2023-02-01', 'fim_previsto', '2023-03-01'),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua A', 'inicio_lat', -22.90, 'inicio_lng', -43.10)));
end;
$$;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000811', 'gestor.num@niteroi.test');
insert into servidores (user_id, nome, papel) values ('00000000-0000-4000-8000-000000000811', 'Gestor', 'gestor');
insert into empresas (cnpj, razao_social, nome_fantasia, tipo, email, setores)
values ('12345678000195', 'Operadora Numeração S.A.', 'OpNum', 'operadora', 'op@n.test', '{telecom}');

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

-- O navegador não lê nem escreve a sequência; a virada é a meia-noite de Brasília.
select pg_temp.assert(not has_table_privilege('authenticated', 'public.licencas_numeracao', 'select'), 'authenticated lê a sequência');
select pg_temp.assert(not has_table_privilege('authenticated', 'public.licencas_numeracao', 'insert'), 'authenticated escreve a sequência');
select pg_temp.assert(not has_function_privilege('anon', 'public.licenca_ano_numeracao(timestamptz)', 'execute'), 'anon executa o ano');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.licencas_a_numerar()', 'execute'), 'authenticated executa o gatilho');
select pg_temp.assert(public.licenca_ano_numeracao(timestamptz '2026-12-31 23:59:59-03') is null, '31/12/2026 em Brasília já numerava');
select pg_temp.assert(public.licenca_ano_numeracao(timestamptz '2027-01-01 02:59:59+00') is null, 'antes da meia-noite de Brasília já numerava');
select pg_temp.assert(public.licenca_ano_numeracao(timestamptz '2027-01-01 00:00:00-03') = 2027, '01/01/2027 em Brasília não numerava');
select pg_temp.assert(public.licenca_ano_numeracao(timestamptz '2028-01-01 01:00:00-03') = 2028, 'a sequência não troca de ano');

set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000811', true);

-- Hoje (2026): o número é digitado; o de 2027 em diante, nunca.
select pg_temp.recusa($$select pg_temp.licenca('P-81-0', null)$$, 'Informe o número', 'em 2026 a deferida sem número passou');
select pg_temp.recusa($$select pg_temp.licenca('P-81-0', '001/2027')$$, 'gerado pelo CADEX', 'aceitou número de 2027 digitado');
select pg_temp.assert(pg_temp.licenca('P-81-1', ' 237/2026 ') is not null, 'recusou número de 2026 digitado');

-- Um número de 2027 já gravado (por fora do gatilho) não é reaproveitado.
reset role;
alter table licencas disable trigger licencas_a_numerar;
update licencas set numero = '005/2027' where processo_sei = 'P-81-1';
alter table licencas enable trigger licencas_a_numerar;

-- Simula 2027 (o resto do teste roda com o relógio "em 2027").
create or replace function public.licenca_ano_numeracao(p_instante timestamptz)
returns int language sql stable set search_path = '' as $$ select 2027 $$;

set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000811', true);

create temp table ids (nome text primary key, id uuid);
insert into ids values
  ('a', pg_temp.licenca('P-81-2', null)),
  ('b', pg_temp.licenca('P-81-3', '')),
  ('c', pg_temp.licenca('P-81-4', null, 'em_analise')),
  ('d', pg_temp.licenca('P-81-5', '238/2026'));

select pg_temp.assert((select numero from licencas where id = (select id from ids where nome = 'a')) = '006/2027',
  'a primeira gerada não seguiu o maior número do ano');
select pg_temp.assert((select numero from licencas where id = (select id from ids where nome = 'b')) = '007/2027',
  'a segunda gerada não é a seguinte');
select pg_temp.assert((select numero from licencas where id = (select id from ids where nome = 'c')) is null,
  'em análise recebeu número');
select pg_temp.assert((select numero from licencas where id = (select id from ids where nome = 'd')) = '238/2026',
  'licença emitida antes do CADEX perdeu o número digitado');
select pg_temp.recusa($$select pg_temp.licenca('P-81-6', '099/2027')$$, 'gerado pelo CADEX', 'em 2027 aceitou número de 2027 digitado');
select pg_temp.recusa($$select * from licencas_numeracao$$, 'permission denied', 'authenticated leu a sequência');

reset role;
-- Deferir depois dá o próximo número; o número gerado não muda nem some.
update licencas set situacao = 'deferida' where id = (select id from ids where nome = 'c');
select pg_temp.assert((select numero from licencas where id = (select id from ids where nome = 'c')) = '008/2027',
  'a deferição não deu o próximo número');
select pg_temp.recusa($$update licencas set numero = '050/2027' where id = (select id from ids where nome = 'a')$$,
  'não muda', 'trocou o número gerado');
select pg_temp.recusa($$update licencas set numero = '050/2026' where id = (select id from ids where nome = 'a')$$,
  'não muda', 'trocou o número gerado por um de 2026');
select pg_temp.recusa($$update licencas set numero = null where id = (select id from ids where nome = 'a')$$,
  'não muda', 'apagou o número gerado');
select pg_temp.assert((select ultimo from licencas_numeracao where ano = 2027) = 8, 'a sequência não está em 8');

rollback;
