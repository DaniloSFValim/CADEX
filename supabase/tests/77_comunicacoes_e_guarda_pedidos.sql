-- =====================================================================
-- Servidor não grava comunicação (20261220120000) e guarda de 5 anos dos
-- pedidos de acesso, com expurgo da auditoria só deles (20261220130000).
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
  ('00000000-0000-4000-8000-000000007701', 'gestor.fecha@niteroi.test'),
  ('00000000-0000-4000-8000-000000007702', 'rep.fecha@fecha.test'),
  ('00000000-0000-4000-8000-000000007703', 'licenciador.fecha@niteroi.test');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000007701', 'Gestor Fecha', 'gestor', false),
  ('00000000-0000-4000-8000-000000007703', 'Licenciador Fecha', 'licenciador', false);

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a077', '33000167000101', 'Telecom Fecha Ltda.', 'operadora', 'a@fecha.test', '{telecom}', true, 'apta', true, 'CADEX-FCH-0001');
alter table empresas enable trigger user;
insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000007702', '00000000-0000-4000-8000-00000000a077', 'representante', true, 'Rep', 'rep.fecha@fecha.test');

-- 1. Comunicações: a empresa insere; servidor não insere, não altera, não apaga.
do $$
declare
  c uuid;
  ins constant text := $q$insert into comunicacoes_servico (empresa_id, responsavel, placas, local_servico, descricao, tipo_servico,
      inicio_lat, inicio_lng, inicio_previsto, fim_previsto, registrado_por, ordem_servico)
    values ('00000000-0000-4000-8000-00000000a077', 'Fulano', array['ABC1234'], 'Rua %s', 'Serviço', 'Cabeamento',
      -22.9, -43.1, current_date + 5, current_date + 6, %L, 'OS-TESTE')$q$;
begin
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.comunicacoes_servico', 'UPDATE'), 'authenticated não deveria ter UPDATE');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.comunicacoes_servico', 'DELETE'), 'authenticated não deveria ter DELETE');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.comunicacoes_servico', 'TRUNCATE'), 'authenticated não deveria ter TRUNCATE');
  perform pg_temp.assert(not exists (select 1 from pg_policies where tablename = 'comunicacoes_servico' and policyname = 'csp_gravar'),
    'a política csp_gravar deveria ter saído');

  set local role cadex_test_app;
  perform set_config('cadex.test_aal', 'aal2', true);

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007702', true);
  execute format(ins, 'Empresa', '00000000-0000-4000-8000-000000007702');
  select id into c from comunicacoes_servico where local_servico = 'Rua Empresa';
  perform pg_temp.assert(c is not null, 'a empresa deveria comunicar');
  perform pg_temp.recusa(format($q$update comunicacoes_servico set descricao = 'x' where id = %L$q$, c), 'permission denied');

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007701', true);
  perform pg_temp.recusa(format(ins, 'Gestor', '00000000-0000-4000-8000-000000007701'), 'row-level security');
  perform pg_temp.recusa(format($q$update comunicacoes_servico set descricao = 'x' where id = %L$q$, c), 'permission denied');
  perform pg_temp.recusa(format($q$delete from comunicacoes_servico where id = %L$q$, c), 'permission denied');
  perform pg_temp.assert((select count(*) from comunicacoes_servico where id = c) = 1, 'o gestor ainda deveria ler');

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007703', true);
  perform pg_temp.recusa(format(ins, 'Licenciador', '00000000-0000-4000-8000-000000007703'), 'row-level security');
  perform pg_temp.recusa(format($q$delete from comunicacoes_servico where id = %L$q$, c), 'permission denied');
  reset role;
end $$;

-- 2. Pedidos de acesso: 5 anos da decisão (ou do pedido); some também a auditoria deles, só deles.
do $$
declare
  velho_dec uuid; velho_pend uuid; recente uuid; n int; outra bigint;
begin
  insert into solicitacoes_acesso (empresa_id, nome, cargo, email, situacao, pedida_em, decidida_em, decidida_por, motivo)
  values ('00000000-0000-4000-8000-00000000a077', 'Pessoa Antiga', 'Analista', 'antiga@fecha.test', 'recusada',
          now() - interval '6 years', now() - interval '5 years 1 day', '00000000-0000-4000-8000-000000007701', 'Não é da empresa')
  returning id into velho_dec;
  insert into solicitacoes_acesso (empresa_id, nome, cargo, email, pedida_em)
  values ('00000000-0000-4000-8000-00000000a077', 'Pessoa Esquecida', 'Técnico', 'esquecida@fecha.test', now() - interval '5 years 2 days')
  returning id into velho_pend;
  -- Pedido de 6 anos decidido há 4: ainda guardado (conta da decisão).
  insert into solicitacoes_acesso (empresa_id, nome, cargo, email, situacao, pedida_em, decidida_em, decidida_por, motivo)
  values ('00000000-0000-4000-8000-00000000a077', 'Pessoa Recente', 'Gerente', 'recente@fecha.test', 'recusada',
          now() - interval '6 years', now() - interval '4 years', '00000000-0000-4000-8000-000000007701', 'Duplicado')
  returning id into recente;

  select count(*) into n from auditoria where tabela = 'solicitacoes_acesso' and registro_id in (velho_dec, velho_pend, recente);
  perform pg_temp.assert(n = 3, 'a criação dos pedidos deveria estar auditada');
  select max(id) into outra from auditoria where tabela <> 'solicitacoes_acesso';

  n := apagar_pedidos_acesso_vencidos();
  perform pg_temp.assert(n = 2, format('deveria apagar 2 pedidos, apagou %s', n));
  perform pg_temp.assert(not exists (select 1 from solicitacoes_acesso where id in (velho_dec, velho_pend)), 'pedidos vencidos ficaram');
  perform pg_temp.assert(exists (select 1 from solicitacoes_acesso where id = recente), 'pedido decidido há 4 anos foi apagado');
  select count(*) into n from auditoria where tabela = 'solicitacoes_acesso' and registro_id in (velho_dec, velho_pend);
  perform pg_temp.assert(n = 0, 'a auditoria dos pedidos apagados ficou (inclusive a do próprio expurgo)');
  select count(*) into n from auditoria where tabela = 'solicitacoes_acesso' and registro_id = recente;
  perform pg_temp.assert(n = 1, 'a auditoria do pedido guardado sumiu');
  perform pg_temp.assert(coalesce(current_setting('cadex.expurgo_auditoria', true), '') = '', 'a marca do expurgo ficou ligada');

  -- A auditoria segue imutável fora do expurgo: nem com a marca ligada à mão.
  perform pg_temp.recusa(format('delete from auditoria where id = %s', outra), 'não pode ser alterado');
  perform set_config('cadex.expurgo_auditoria', 'solicitacoes_acesso', true);
  perform pg_temp.recusa(format('delete from auditoria where id = %s', outra), 'não pode ser alterado');
  perform pg_temp.recusa(format($q$delete from auditoria where tabela = 'solicitacoes_acesso' and registro_id = %L$q$, recente),
    'não pode ser alterado');
  perform set_config('cadex.expurgo_auditoria', '', true);
  perform pg_temp.recusa('truncate auditoria', 'não pode ser alterado');

  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.apagar_pedidos_acesso_vencidos()', 'execute'),
    'o expurgo não deveria ser executável pela API');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.apagar_pedidos_acesso_vencidos()', 'execute'),
    'o expurgo não deveria ser executável pelo público');
end $$;

rollback;
