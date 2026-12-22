-- =====================================================================
-- Confirmação de execução só pela empresa (20261219120000): gestor, CISP
-- e licenciador não tiram a comunicação de "prevista", nem pela função
-- nem por UPDATE direto (desde 20261220120000 nem têm permissão de UPDATE;
-- o gatilho fica como segunda barreira); sem usuário na requisição
-- (manutenção) o gatilho não age.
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
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_msg || '%' then
      raise exception 'ASSERT FALHOU: erro inesperado em "%": %', p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'ASSERT FALHOU: operação foi aceita: %', p_sql;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cadex_test_app') then
    create role cadex_test_app nologin nosuperuser nobypassrls;
  end if;
end $$;
grant authenticated to cadex_test_app;
grant anon to cadex_test_app;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000007601', 'gestor.conf@niteroi.test'),
  ('00000000-0000-4000-8000-000000007602', 'rep.conf@conf.test'),
  ('00000000-0000-4000-8000-000000007603', 'licenciador.conf@niteroi.test');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000007601', 'Gestor Confirmação', 'gestor', false),
  ('00000000-0000-4000-8000-000000007603', 'Licenciador Confirmação', 'licenciador', false);

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a076', '33000167000101', 'Telecom Confirmação Ltda.', 'operadora', 'a@conf.test', '{telecom}', true, 'apta', true, 'CADEX-CNF-0001');
alter table empresas enable trigger user;
insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000007602', '00000000-0000-4000-8000-00000000a076', 'representante', true, 'Rep', 'rep.conf@conf.test');

do $$
declare
  c1 uuid; c2 uuid;
begin
  -- Dois serviços avulsos já terminados, registrados como dono (sem usuário).
  insert into comunicacoes_servico (empresa_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, comunicado_em, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a076', 'Fulano', array['ABC1234'], 'Rua 1', 'Serviço', 'Cabeamento',
          -22.9, -43.1, current_date + 5, current_date + 5, now() - interval '20 days', 'OS-TESTE')
  returning id into c1;
  insert into comunicacoes_servico (empresa_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, comunicado_em, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a076', 'Fulano', array['ABC1234'], 'Rua 2', 'Serviço', 'Cabeamento',
          -22.9, -43.1, current_date + 5, current_date + 5, now() - interval '20 days', 'OS-TESTE')
  returning id into c2;
  update comunicacoes_servico set inicio_previsto = hoje_niteroi() - 10, fim_previsto = hoje_niteroi() - 9 where id in (c1, c2);

  set local role cadex_test_app;
  perform set_config('cadex.test_aal', 'aal2', true);

  -- Gestor: nem pela função nem por UPDATE direto (sem permissão desde 20261220120000).
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007601', true);
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'executada')$q$, c1), 'não encontrada');
  perform pg_temp.recusa(format($q$update comunicacoes_servico set execucao = 'executada' where id = %L$q$, c1),
    'permission denied');

  -- Licenciador: o mesmo.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007603', true);
  perform pg_temp.recusa(format($q$update comunicacoes_servico set execucao = 'executada' where id = %L$q$, c1),
    'permission denied');
  reset role;

  -- O gatilho segue como segunda barreira: mesmo com permissão de gravar (aqui, o dono
  -- da tabela), uma requisição em nome do gestor não confirma.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007601', true);
  perform pg_temp.recusa(format($q$update comunicacoes_servico set execucao = 'cancelada', execucao_motivo = 'x' where id = %L$q$, c1),
    'Só a empresa confirma');
  update comunicacoes_servico set protocolo_cisp = 'CISP-123' where id = c1;
  set local role cadex_test_app;

  -- A empresa confirma.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007602', true);
  perform confirmar_execucao(c1, 'executada');
  reset role;

  perform pg_temp.assert((select execucao = 'executada' and protocolo_cisp = 'CISP-123'
                                 and execucao_por = '00000000-0000-4000-8000-000000007602'
                            from comunicacoes_servico where id = c1), 'a empresa deveria ter confirmado');

  -- Manutenção sem usuário na requisição (SQL editor, chave de serviço): o gatilho não age.
  perform set_config('cadex.test_user_id', '', true);
  update comunicacoes_servico set execucao = 'cancelada', execucao_motivo = 'Correção administrativa' where id = c2;
  perform pg_temp.assert((select execucao = 'cancelada' from comunicacoes_servico where id = c2),
    'manutenção sem usuário deveria gravar');

  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.csp_confirmacao_so_empresa()', 'execute'),
    'função do gatilho não deveria ser executável pela API');
end $$;

rollback;
