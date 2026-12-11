-- =====================================================================
-- Emissão do RVC grava e devolve cargo e matrícula de quem gerou o PDF;
-- só gestor emite.
-- =====================================================================
begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000b01', 'gestor.rvc@niteroi.test'),
  ('00000000-0000-4000-8000-000000000b02', 'cisp.rvc@niteroi.test'),
  ('00000000-0000-4000-8000-000000000b03', 'gestor.semcargo@niteroi.test');
insert into servidores (user_id, nome, papel, cargo, matricula) values
  ('00000000-0000-4000-8000-000000000b01', 'Leandro Faria', 'gestor', 'Assistente A', '1245910-0'),
  ('00000000-0000-4000-8000-000000000b02', 'Operador CISP', 'cisp', null, null),
  ('00000000-0000-4000-8000-000000000b03', 'Gestora Sem Cargo', 'gestor', '  ', null);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

create temporary table ids (k text primary key, v uuid) on commit drop;
grant select, insert on ids to cadex_test_app;

do $$
declare v uuid;
begin
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000b01', true);
  insert into public.vistorias_ia (tipo, local, descricao, fotos)
    values ('operacao_fiscalizacao', 'Rua A', 'Cabos soltos no poste.', array['avulsas/a.jpg']) returning id into v;
  insert into ids values ('vistoria', v);
end $$;

set local role cadex_test_app;

-- Gestor com cargo e matrícula: a emissão devolve e grava os dois.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000b01', true);
do $$
declare r record;
begin
  select * into r from public.registrar_emissao_vistoria((select v from ids where k = 'vistoria'), repeat('a', 64), 'teste');
  if r.emissor_nome <> 'Leandro Faria' or r.emissor_cargo is distinct from 'Assistente A' or r.emissor_matricula is distinct from '1245910-0' then
    raise exception 'ASSERT: emissão não devolveu nome, cargo e matrícula (%, %, %)', r.emissor_nome, r.emissor_cargo, r.emissor_matricula;
  end if;
  if r.codigo_verificacao !~ '^[0-9A-F]{4}-[0-9A-F]{4}$' then raise exception 'ASSERT: código de verificação fora do padrão'; end if;
end $$;

-- Cargo em branco vira nulo (a assinatura não imprime cargo vazio).
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000b03', true);
do $$
declare r record;
begin
  select * into r from public.registrar_emissao_vistoria((select v from ids where k = 'vistoria'), repeat('b', 64), null);
  if r.emissor_cargo is not null or r.emissor_matricula is not null then
    raise exception 'ASSERT: cargo/matrícula em branco não viraram nulos';
  end if;
end $$;

-- Quem não é gestor continua sem poder emitir.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000b02', true);
do $$
begin
  perform public.registrar_emissao_vistoria((select v from ids where k = 'vistoria'), repeat('c', 64), null);
  raise exception 'ASSERT: CISP emitiu relatório';
exception when raise_exception then
  if sqlerrm like 'ASSERT%' then raise; end if;
end $$;

reset role;
do $$
begin
  if (select count(*) from public.vistoria_emissoes where vistoria_id = (select v from ids where k = 'vistoria')) <> 2 then
    raise exception 'ASSERT: número de emissões gravadas diferente de 2';
  end if;
  if not exists (select 1 from public.vistoria_emissoes where emissor_cargo = 'Assistente A' and emissor_matricula = '1245910-0') then
    raise exception 'ASSERT: cargo e matrícula não foram gravados na emissão';
  end if;
  if has_function_privilege('anon', 'public.registrar_emissao_vistoria(uuid, text, text)', 'EXECUTE') then
    raise exception 'ASSERT: anon pode emitir';
  end if;
end $$;

rollback;
