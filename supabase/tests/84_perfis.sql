-- =====================================================================
-- Perfis: SECONSER (gestor, fiscal, licenciador), CISP e empresa.
-- O fiscal faz o que o gestor faz, menos administrar contas; o CISP (órgão
-- de apoio à SECONSER na rua) não se troca por outro perfil; a conta de
-- empresa tem perfil único e não aparece nem vira conta de servidor.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

-- Recusa esperada pela regra do perfil (mensagem própria), não por outro motivo.
create or replace function pg_temp.recusa(p_sql text, p_msg text, p_motivo text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ASSERT FALHOU: % (executou)', p_msg;
exception when others then
  if sqlerrm like 'ASSERT%' then raise; end if;
  if sqlerrm !~* p_motivo then
    raise exception 'ASSERT FALHOU: % (recusou por outro motivo: % %)', p_msg, sqlstate, sqlerrm;
  end if;
end;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000008401', 'admin84@niteroi.test'),
  ('00000000-0000-4000-8000-000000008402', 'gestor84@niteroi.test'),
  ('00000000-0000-4000-8000-000000008403', 'cisp84@niteroi.test'),
  ('00000000-0000-4000-8000-000000008404', 'licenca84@niteroi.test'),
  ('00000000-0000-4000-8000-000000008405', 'empresa84@t84.test'),
  ('00000000-0000-4000-8000-000000008406', 'fiscal84@niteroi.test');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000008401', 'Administradora', 'gestor', true),
  ('00000000-0000-4000-8000-000000008402', 'Gestor', 'gestor', false),
  ('00000000-0000-4000-8000-000000008403', 'Operador CISP', 'cisp', false),
  ('00000000-0000-4000-8000-000000008404', 'Licenciadora', 'licenciador', false),
  ('00000000-0000-4000-8000-000000008406', 'Fiscal', 'fiscal', false);
insert into empresas (id, cnpj, razao_social, nome_fantasia, tipo, email, processo_numero, data_requerimento, setores)
values ('00000000-0000-4000-8000-000000008410', '84008400000133', 'Telecom 84 S.A.', 'T84', 'operadora',
        'contato@t84.test', '9900/008400/2026', current_date, array['telecom']);
insert into empresa_usuarios (user_id, empresa_id, papel, nome, email)
values ('00000000-0000-4000-8000-000000008405', '00000000-0000-4000-8000-000000008410', 'representante',
        'Representante 84', 'empresa84@t84.test');

-- Perfil único de empresa: valor antigo enviado por tela ou função em trânsito vira "empresa".
do $$
begin
  perform pg_temp.assert((select papel = 'empresa' from empresa_usuarios where user_id = '00000000-0000-4000-8000-000000008405'),
    'conta de empresa gravada com papel antigo');
  update empresa_usuarios set papel = 'operador' where user_id = '00000000-0000-4000-8000-000000008405';
  perform pg_temp.assert((select papel = 'empresa' from empresa_usuarios where user_id = '00000000-0000-4000-8000-000000008405'),
    'papel de empresa voltou a ser operador');
end $$;

-- O fiscal nunca administra contas.
select pg_temp.recusa($q$update servidores set administrador = true where user_id = '00000000-0000-4000-8000-000000008406'$q$,
  'fiscal virou administrador', 'administrador');

-- Direto na tabela (dono do banco): a regra vale para qualquer caminho.
select pg_temp.recusa($q$update servidores set papel = 'cisp' where user_id = '00000000-0000-4000-8000-000000008402'$q$,
  'SECONSER virou CISP', 'CISP não se troca');
select pg_temp.recusa($q$update servidores set papel = 'gestor' where user_id = '00000000-0000-4000-8000-000000008403'$q$,
  'CISP virou SECONSER', 'CISP não se troca');
select pg_temp.recusa($q$update servidores set papel = 'licenciador' where user_id = '00000000-0000-4000-8000-000000008403'$q$,
  'CISP virou Licenciamento', 'CISP não se troca');
select pg_temp.recusa($q$update servidores set user_id = '00000000-0000-4000-8000-000000008405' where user_id = '00000000-0000-4000-8000-000000008404'$q$,
  'servidor passou para a conta de uma empresa', 'acesso de empresa');

-- Pela administração de contas, como a administradora.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;
set local role cadex_test_app;
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000008401', true);

select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008404', 'Licenciadora', 'cisp', false)$q$,
  'Licenciamento virou CISP pela administração', 'CISP não se troca');
select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008403', 'Operador CISP', 'gestor', false)$q$,
  'CISP virou SECONSER pela administração', 'CISP não se troca');
select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008405', 'Representante', 'cisp', false)$q$,
  'conta de empresa recebeu perfil de servidor', 'acesso de empresa');

select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008406', 'Fiscal', 'cisp', false)$q$,
  'fiscal virou CISP pela administração', 'CISP não se troca');
select pg_temp.recusa($q$select admin_definir_acesso('00000000-0000-4000-8000-000000008406', 'Fiscal', 'fiscal', true)$q$,
  'fiscal virou administrador pela administração', 'SECONSER \(gestor\)');

-- Entre os perfis da SECONSER a troca segue permitida; o CISP mantém o próprio perfil ao editar o nome.
select admin_definir_acesso('00000000-0000-4000-8000-000000008402', 'Gestor', 'licenciador', false);
select admin_definir_acesso('00000000-0000-4000-8000-000000008402', 'Gestor', 'gestor', false);
select admin_definir_acesso('00000000-0000-4000-8000-000000008403', 'Operador CISP Renomeado', 'cisp', false);

do $$
begin
  perform pg_temp.assert((select papel = 'gestor' from admin_listar_contas() where user_id = '00000000-0000-4000-8000-000000008402'),
    'troca entre SECONSER e Licenciamento não gravou');
  perform pg_temp.assert((select nome = 'Operador CISP Renomeado' from admin_listar_contas() where user_id = '00000000-0000-4000-8000-000000008403'),
    'CISP não pôde ter o nome corrigido');
  perform pg_temp.assert(not exists (select 1 from admin_listar_contas() where user_id = '00000000-0000-4000-8000-000000008405'),
    'conta de empresa apareceu entre as contas de servidores');
end $$;

select admin_definir_acesso('00000000-0000-4000-8000-000000008402', 'Gestor', 'fiscal', false);
select admin_definir_acesso('00000000-0000-4000-8000-000000008402', 'Gestor', 'gestor', false);

-- O fiscal tem os poderes do gestor (cria e altera o cadastro), mas não os do administrador.
select set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000008406', true);
do $$
begin
  perform pg_temp.assert(is_gestor(), 'fiscal sem os poderes do gestor');
  perform pg_temp.assert(not is_administrador(), 'fiscal com poderes de administrador');
  update empresas set nome_fantasia = 'T84 Alterada' where id = '00000000-0000-4000-8000-000000008410';
  perform pg_temp.assert(found, 'fiscal não alterou o cadastro');
end $$;
select pg_temp.recusa($q$select admin_listar_contas()$q$, 'fiscal listou contas', 'Só administrador');
select pg_temp.recusa($q$select definir_mapa_base('ruas')$q$, 'fiscal mudou configuração', 'administrador|Sem permissão');

reset role;
rollback;
