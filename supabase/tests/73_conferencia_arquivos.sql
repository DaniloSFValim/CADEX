-- =====================================================================
-- Conferência pública do arquivo de documentos oficiais e licenças:
-- só quem pode emite e registra; o público só fica sabendo se confere.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

create or replace function pg_temp.recusa(p_sql text, p_msg text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ASSERT FALHOU: %', p_msg;
exception
  when others then
    if sqlerrm like 'ASSERT FALHOU%' then raise; end if;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000d01', 'gestor.arq@niteroi.test'),
  ('00000000-0000-4000-8000-000000000d02', 'licenciador.arq@niteroi.test'),
  ('00000000-0000-4000-8000-000000000d04', 'gestor.semcargo@niteroi.test');
insert into servidores (user_id, nome, papel, cargo, matricula) values
  ('00000000-0000-4000-8000-000000000d01', 'Gestora Arquivos', 'gestor', 'Fiscal de Posturas', '111.111-1'),
  ('00000000-0000-4000-8000-000000000d02', 'Licenciador Arquivos', 'licenciador', 'Engenheiro', '222.222-2'),
  ('00000000-0000-4000-8000-000000000d04', 'Gestor Sem Cargo', 'gestor', null, null);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

create temp table ids (k text primary key, v text);
grant select, insert on ids to cadex_test_app;
grant select on ids to anon;

-- Empresa apta e licença deferida (como em 05_licenca_publica).
do $$
declare op uuid; ex uuid; lic uuid; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into empresas (cnpj, razao_social, tipo, email, cidade, uf)
  values ('12345678000195', 'Operadora Arquivo S.A.', 'operadora', 'op@arq.test', 'Niterói', 'RJ') returning id into op;
  insert into empresas (cnpj, razao_social, tipo, email, setores)
  values ('11444777000161', 'Executora Arquivo Ltda.', 'terceirizada', 'ex@arq.test', '{telecom}') returning id into ex;
  insert into vinculos (contratante_id, contratada_id) values (op, ex);
  insert into documentos (empresa_id, tipo, status)
  select e.id, t.codigo, 'entregue' from empresas e join tipos_documento t
    on t.obrigatorio and public.perfil_documental(e.tipo, e.setores) = any(t.perfis)
   where e.id = ex;
  update empresas set situacao = 'apta', portaria_numero = 'P-1', portaria_data = hoje - 5 where id = ex;
  insert into ids values ('empresa', op::text);

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d01', true);
  lic := public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'NIT-050120/000901/2026', 'numero', '901/2026', 'tipos_obra', array['vala'],
      'escopo', 'Travessia', 'executora_id', ex, 'contratante_id', op, 'protocolo_data', hoje - 10,
      'situacao', 'deferida', 'inicio_previsto', hoje - 1, 'fim_previsto', hoje + 20),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua A', 'inicio_lat', -22.9, 'inicio_lng', -43.1)));
  insert into ids values ('licenca', lic::text);
  lic := public.salvar_licenca(jsonb_build_object(
      'setor', 'telecom', 'processo_sei', 'NIT-050120/000902/2026', 'numero', '902/2026', 'tipos_obra', array['vala'],
      'escopo', 'Poste', 'executora_id', ex, 'contratante_id', op, 'protocolo_data', hoje),
    jsonb_build_array(jsonb_build_object('logradouro', 'Rua B', 'inicio_lat', -22.9, 'inicio_lng', -43.1)));
  insert into ids values ('analise', lic::text);
end $$;

-- ---------------------------------------------------------------------
-- Documento oficial
-- ---------------------------------------------------------------------
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d01', true);
insert into ids select 'codigo_doc', codigo_verificacao
  from public.emitir_documento('notificacao', (select v::uuid from ids where k = 'empresa'), '{"prazo_dias": 15}'::jsonb);

-- O gestor registra dois arquivos (dois downloads) e repetir o mesmo não duplica.
select public.registrar_arquivo_documento((select v from ids where k = 'codigo_doc'), repeat('a', 64));
select public.registrar_arquivo_documento(lower((select v from ids where k = 'codigo_doc')), repeat('A', 64));
select public.registrar_arquivo_documento((select v from ids where k = 'codigo_doc'), repeat('b', 64));
select pg_temp.recusa(format('select public.registrar_arquivo_documento(%L, %L)', (select v from ids where k = 'codigo_doc'), 'xyz'),
  'hash inválido foi aceito');
select pg_temp.recusa(format('select public.registrar_arquivo_documento(%L, %L)', 'NAOEXISTE00', repeat('c', 64)),
  'código inexistente foi aceito');

-- O licenciador não lê documentos oficiais, então não registra arquivo deles.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d02', true);
select pg_temp.recusa(format('select public.registrar_arquivo_documento(%L, %L)', (select v from ids where k = 'codigo_doc'), repeat('d', 64)),
  'licenciador registrou arquivo de documento');

-- Anônimo confere: só confere ou não e quantos arquivos há; não grava.
reset role;
set local role anon;
do $$
declare r record; c text := (select v from ids where k = 'codigo_doc');
begin
  select * into r from public.conferir_arquivo_documento(c, repeat('a', 64));
  perform pg_temp.assert(r.confere and r.arquivos_registrados = 2, 'arquivo registrado não conferiu: ' || r::text);
  select * into r from public.conferir_arquivo_documento(substr(c, 1, 4) || '-' || substr(c, 5), upper(repeat('b', 64)));
  perform pg_temp.assert(r.confere, 'código com hífen ou hash em maiúsculas não conferiu');
  select * into r from public.conferir_arquivo_documento(c, repeat('e', 64));
  perform pg_temp.assert(not r.confere and r.arquivos_registrados = 2, 'arquivo alterado conferiu');
  perform pg_temp.assert(not exists (select 1 from public.conferir_arquivo_documento('NAOEXISTE00', repeat('a', 64))),
    'código inexistente devolveu linha');
end $$;
select pg_temp.recusa(format('select public.registrar_arquivo_documento(%L, %L)', (select v from ids where k = 'codigo_doc'), repeat('f', 64)),
  'anônimo registrou arquivo de documento');
select pg_temp.recusa('select count(*) from public.documento_arquivos', 'anônimo leu a tabela de arquivos');

-- ---------------------------------------------------------------------
-- Licença de obra
-- ---------------------------------------------------------------------
reset role;
set local role cadex_test_app;

-- Sem cargo e matrícula, não emite.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d04', true);
select pg_temp.recusa(format('select * from public.registrar_emissao_licenca(%L, %L)', (select v from ids where k = 'licenca'), 'Secretária Teste'),
  'emitiu sem cargo e matrícula');

-- O licenciador emite: a emissão guarda o fiscal do cadastro e a Secretária informada.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d02', true);
select pg_temp.recusa(format('select * from public.registrar_emissao_licenca(%L, %L)', (select v from ids where k = 'licenca'), '  '),
  'emitiu sem o nome da Secretária');
insert into ids select 'emissao', id::text
  from public.registrar_emissao_licenca((select v::uuid from ids where k = 'licenca'), '  Secretária Teste ');
do $$
declare e record;
begin
  select * into e from public.licenca_emissoes where id = (select v::uuid from ids where k = 'emissao');
  perform pg_temp.assert(e.fiscal_nome = 'Licenciador Arquivos' and e.fiscal_cargo = 'Engenheiro'
    and e.fiscal_matricula = '222.222-2' and e.secretaria_nome = 'Secretária Teste' and e.hash_arquivo is null,
    'emissão com dados errados: ' || e::text);
end $$;

-- Outro emissor não grava o arquivo; hash inválido é recusado; o emissor grava uma vez.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d01', true);
select pg_temp.recusa(format('select public.registrar_arquivo_licenca(%L, %L)', (select v from ids where k = 'emissao'), repeat('1', 64)),
  'outro gestor gravou o arquivo da emissão alheia');
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d02', true);
select pg_temp.recusa(format('select public.registrar_arquivo_licenca(%L, %L)', (select v from ids where k = 'emissao'), 'abc'),
  'hash inválido da licença foi aceito');
select public.registrar_arquivo_licenca((select v::uuid from ids where k = 'emissao'), repeat('2', 64));
select pg_temp.recusa(format('select public.registrar_arquivo_licenca(%L, %L)', (select v from ids where k = 'emissao'), repeat('3', 64)),
  'o arquivo da licença foi gravado duas vezes');

-- Licença em análise não tem versão oficial.
select pg_temp.recusa(format('select * from public.registrar_emissao_licenca(%L, %L)', (select v from ids where k = 'analise'), 'Secretária Teste'),
  'emitiu licença em análise');

reset role;
-- O código público é lido agora, já com a licença na situação final.
insert into ids select 'codigo_lic', codigo_publico from licencas where id = (select v::uuid from ids where k = 'licenca');
-- Anônimo confere pela página do QR: só o que o PDF imprime, sem matrícula nem Secretária.
set local role anon;
do $$
declare r record; c text := (select v from ids where k = 'codigo_lic');
begin
  select * into r from public.conferir_arquivo_licenca(c, upper(repeat('2', 64)));
  perform pg_temp.assert(r.confere and r.arquivos_registrados = 1 and r.fiscal_nome = 'Licenciador Arquivos'
    and r.fiscal_cargo = 'Engenheiro' and r.emitida_em is not null, 'arquivo da licença não conferiu: ' || r::text);
  select * into r from public.conferir_arquivo_licenca(c, repeat('9', 64));
  perform pg_temp.assert(not r.confere and r.arquivos_registrados = 1 and r.fiscal_nome is null,
    'arquivo alterado da licença conferiu ou expôs o emissor');
  perform pg_temp.assert(not exists (select 1 from public.conferir_arquivo_licenca('000000000000000000000000', repeat('2', 64))),
    'código de licença inexistente devolveu linha');
  perform pg_temp.assert(not exists (
    select 1 from pg_proc p, unnest(p.proargnames) a
     where p.proname = 'conferir_arquivo_licenca' and a in ('fiscal_matricula', 'secretaria_nome', 'emitido_por')),
    'a conferência pública expõe dados internos da emissão');
end $$;
select pg_temp.recusa(format('select * from public.registrar_emissao_licenca(%L, %L)', (select v from ids where k = 'licenca'), 'Secretária Teste'),
  'anônimo emitiu licença');
select pg_temp.recusa('select count(*) from public.licenca_emissoes', 'anônimo leu as emissões de licença');

-- Licença na lixeira some da conferência.
reset role;
update servidores set administrador = true where user_id = '00000000-0000-4000-8000-000000000d01';
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000000d01', true);
select set_config('cadex.exclusao_logica', (select v from ids where k = 'licenca'), true);
update licencas set excluida_em = now(), excluida_motivo = 'teste' where id = (select v::uuid from ids where k = 'licenca');
set local role anon;
select pg_temp.assert(not exists (select 1 from public.conferir_arquivo_licenca((select v from ids where k = 'codigo_lic'), repeat('2', 64))),
  'licença na lixeira continuou conferível');

rollback;
