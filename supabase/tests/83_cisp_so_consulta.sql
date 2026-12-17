-- =====================================================================
-- O CISP só consulta: lê o cadastro, as licenças e o painel da
-- programação, mas não cria nem altera nada, nem por tabela nem por função.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

-- Recusa esperada: privilégio ou RLS (42501) ou a checagem de perfil da função.
-- Qualquer outro erro (campo obrigatório, "não encontrado") não prova nada.
create or replace function pg_temp.recusa(p_sql text, p_msg text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ASSERT FALHOU: % (executou)', p_msg;
exception
  when insufficient_privilege then null;
  when others then
    if sqlerrm like 'ASSERT%' then raise; end if;
    if sqlerrm !~* 'restrit|perfil|gestor|administrador|licenciador|só a empresa|somente|permiss|row-level' then
      raise exception 'ASSERT FALHOU: % (recusou por outro motivo: % %)', p_msg, sqlstate, sqlerrm;
    end if;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000008301', 'cisp83@niteroi.test'),
  ('00000000-0000-4000-8000-000000008302', 'gestor83@niteroi.test');
insert into servidores (user_id, nome, papel) values
  ('00000000-0000-4000-8000-000000008301', 'Operador CISP', 'cisp'),
  ('00000000-0000-4000-8000-000000008302', 'Gestora', 'gestor');

-- Só a SECONSER administra contas.
do $$
begin
  begin
    update servidores set administrador = true where user_id = '00000000-0000-4000-8000-000000008301';
    raise exception 'ASSERT FALHOU: CISP não pode ser administrador';
  exception when check_violation then null;
  end;
  update servidores set administrador = true where user_id = '00000000-0000-4000-8000-000000008302';
  begin
    update servidores set papel = 'cisp' where user_id = '00000000-0000-4000-8000-000000008302';
    raise exception 'ASSERT FALHOU: administrador não pode virar CISP sem perder a administração';
  exception when check_violation then null;
  end;
end $$;

-- Dados para o CISP tentar mexer.
insert into empresas (id, cnpj, razao_social, nome_fantasia, tipo, email, processo_numero, data_requerimento, setores)
values ('00000000-0000-4000-8000-000000008310', '83008300000144', 'Telecom 83 S.A.', 'T83', 'operadora',
        'contato@t83.test', '9900/008300/2026', current_date, array['telecom']);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;

set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000008301', true);
select set_config('cadex.test_aal', 'aal2', true);

-- Lê.
select pg_temp.assert(is_servidor() and not is_gestor() and not is_licenciador() and not is_administrador(),
  'CISP é servidor, sem poderes de gestor, licenciador ou administrador');
select pg_temp.assert((select count(*) from empresas where id = '00000000-0000-4000-8000-000000008310') = 1,
  'CISP lê o cadastro');
select pg_temp.assert((select count(*) from painel_programacao(date_trunc('week', current_date)::date)) >= 1,
  'CISP lê o painel da programação');

-- Não cria nada nas tabelas.
select pg_temp.recusa($q$insert into empresas (cnpj, razao_social, tipo, email, processo_numero, data_requerimento)
  values ('83008300000225', 'Nova', 'operadora', 'n@t.test', '9900/008301/2026', current_date)$q$, 'CISP cria empresa');
select pg_temp.recusa($q$insert into avisos_publicos (titulo) values ('x')$q$, 'CISP cria aviso público');
select pg_temp.recusa($q$insert into orgaos_publicos (nome) values ('x')$q$, 'CISP cria órgão');

-- Não altera nem apaga: a RLS não deixa a linha mudar.
update empresas set razao_social = 'Alterada pelo CISP' where id = '00000000-0000-4000-8000-000000008310';
select pg_temp.recusa($q$delete from empresas where id = '00000000-0000-4000-8000-000000008310'$q$, 'CISP apaga empresa');
select pg_temp.assert((select razao_social from empresas where id = '00000000-0000-4000-8000-000000008310') = 'Telecom 83 S.A.',
  'CISP não altera nem apaga empresa');

-- Regra geral, que vale também para tabelas e funções futuras: toda política de
-- gravação e toda função privilegiada que grava depende de um poder que o CISP
-- não tem (gestor, licenciador, administrador ou ser a própria empresa).
select pg_temp.assert(not (is_gestor() or is_licenciador() or is_administrador()) and empresa_do_usuario() is null,
  'CISP não tem nenhum poder de gravação');
select pg_temp.assert(not exists (
  select 1 from pg_policies
   where schemaname in ('public', 'storage') and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
     and coalesce(with_check, qual, '') !~ 'is_gestor\(|is_licenciador\(|is_administrador\(|empresa_do_usuario\('),
  'política de gravação sem checagem de perfil');
select pg_temp.assert(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and has_function_privilege('authenticated', p.oid, 'execute')
     and p.prosrc ~* '\m(insert|update|delete)\M'
     and p.prosrc !~ 'is_gestor\(|is_licenciador\(|is_administrador\(|empresa_do_usuario\('),
  'função privilegiada que grava sem checagem de perfil');

-- Não grava por função.
select pg_temp.recusa($q$select abrir_programacao(date_trunc('week', current_date)::date)$q$, 'CISP abre programação');
select pg_temp.recusa($q$select emitir_documento('certidao', '00000000-0000-4000-8000-000000008310', '{}'::jsonb)$q$, 'CISP emite documento');
select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008301', 'Eu', 'gestor', true)$q$, 'CISP muda o próprio perfil');
select pg_temp.recusa($q$select admin_definir_ativo('00000000-0000-4000-8000-000000008302', false)$q$, 'CISP desativa conta');
select pg_temp.recusa($q$select definir_mapa_base('ruas')$q$, 'CISP muda configuração');

reset role;
rollback;
