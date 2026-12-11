-- =====================================================================
-- Verificação pública do RVC: hash do arquivo gravado uma vez, só por quem
-- emitiu; conferência pública devolve só dados já impressos no relatório.
-- =====================================================================
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000c01', 'gestor.verif@niteroi.test'),
  ('00000000-0000-4000-8000-000000000c02', 'outro.gestor@niteroi.test');
insert into servidores (user_id, nome, papel, cargo, matricula) values
  ('00000000-0000-4000-8000-000000000c01', 'Leandro Faria', 'gestor', 'Assistente A', '1245910-0'),
  ('00000000-0000-4000-8000-000000000c02', 'Outro Gestor', 'gestor', null, null);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

create temporary table ids (k text primary key, v text) on commit drop;
grant select, insert on ids to cadex_test_app;
grant select on ids to anon;

do $$
declare v uuid;
begin
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000c01', true);
  insert into public.vistorias_ia (tipo, local, descricao, fotos)
    values ('drenagem', 'Rua Sigilosa, 10', 'Fatos que não são públicos.', array['avulsas/a.jpg']) returning id into v;
  insert into ids values ('vistoria', v::text);
end $$;

set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000c01', true);
insert into ids select 'codigo', codigo_verificacao
  from public.registrar_emissao_vistoria((select v::uuid from ids where k = 'vistoria'), repeat('a', 64), 'navegador secreto');

-- Outro gestor não grava o arquivo da emissão alheia.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000c02', true);
do $$
begin
  perform public.registrar_arquivo_vistoria((select v from ids where k = 'codigo'), repeat('b', 64));
  raise exception 'ASSERT: outro gestor gravou o arquivo';
exception when raise_exception then
  if sqlerrm like 'ASSERT%' then raise; end if;
end $$;

-- Quem emitiu grava uma vez; a segunda tentativa é recusada; hash inválido também.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000c01', true);
do $$
begin
  begin
    perform public.registrar_arquivo_vistoria((select v from ids where k = 'codigo'), 'nao-e-hash');
    raise exception 'ASSERT: hash inválido aceito';
  exception when check_violation then null;
  end;
  perform public.registrar_arquivo_vistoria(lower((select v from ids where k = 'codigo')), repeat('B', 64));
  begin
    perform public.registrar_arquivo_vistoria((select v from ids where k = 'codigo'), repeat('c', 64));
    raise exception 'ASSERT: arquivo regravado';
  exception when raise_exception then
    if sqlerrm like 'ASSERT%' then raise; end if;
  end;
end $$;

-- Público (anon) confere pelo código e só vê o que o relatório imprime.
reset role;
set local role anon;
select set_config('cadex.test_user_id', '', true);
do $$
declare r record;
begin
  select * into r from public.verificar_rvc(' ' || lower((select v from ids where k = 'codigo')) || ' ');
  if r.emissor_nome <> 'Leandro Faria' or r.emissor_cargo <> 'Assistente A' or r.tipo <> 'drenagem'
     or r.hash <> repeat('a', 64) or r.hash_arquivo <> repeat('b', 64) then
    raise exception 'ASSERT: verificação pública não devolveu a emissão';
  end if;
  if exists (select 1 from public.verificar_rvc('0000-0000')) then raise exception 'ASSERT: código inexistente encontrado'; end if;
end $$;

reset role;
do $$
declare saida text;
begin
  select pg_get_function_result('public.verificar_rvc(text)'::regprocedure) into saida;
  if saida ~* '(ip|user_agent|matricula|local|descricao|fotos)\M' then
    raise exception 'ASSERT: verificação pública expõe dado privado: %', saida;
  end if;
  if has_function_privilege('anon', 'public.registrar_arquivo_vistoria(text, text)', 'EXECUTE') then
    raise exception 'ASSERT: anon pode gravar arquivo';
  end if;
end $$;

rollback;
