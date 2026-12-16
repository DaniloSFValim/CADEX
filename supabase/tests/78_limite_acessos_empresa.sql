-- =====================================================================
-- Até 5 pessoas com acesso ativo por empresa (20261220140000): vale para
-- aprovação, acesso criado à mão e reativação; pedidos novos param quando
-- ativos + pendentes chegam a 5; desativar um libera a vaga.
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

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000007801', 'p1@limite.test'),
  ('00000000-0000-4000-8000-000000007802', 'p2@limite.test'),
  ('00000000-0000-4000-8000-000000007803', 'p3@limite.test'),
  ('00000000-0000-4000-8000-000000007804', 'p4@limite.test'),
  ('00000000-0000-4000-8000-000000007805', 'p5@limite.test'),
  ('00000000-0000-4000-8000-000000007806', 'p6@limite.test'),
  ('00000000-0000-4000-8000-000000007807', 'p7@limite.test'),
  ('00000000-0000-4000-8000-000000007808', 'p8@limite.test'),
  ('00000000-0000-4000-8000-000000007899', 'gestor.limite@niteroi.test');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000007899', 'Gestor Limite', 'gestor', false);

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a078', '33000167000101', 'Telecom Limite Ltda.', 'operadora', 'contato@limite.test', '{telecom}', true, 'apta', true, 'CADEX-LIM-0001'),
  ('00000000-0000-4000-8000-00000000b078', '24144040000175', 'Outra Limite Ltda.', 'operadora', 'contato@outra-limite.test', '{telecom}', true, 'apta', true, 'CADEX-LIM-0002');
alter table empresas enable trigger user;

do $$
declare
  ped uuid;
begin
  -- Cinco acessos ativos e um desativado.
  for n in 1..5 loop
    insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email)
    values (format('00000000-0000-4000-8000-0000000078%s', lpad(n::text, 2, '0'))::uuid,
            '00000000-0000-4000-8000-00000000a078', 'representante', true, 'Pessoa ' || n, format('p%s@limite.test', n));
  end loop;
  insert into empresa_usuarios (user_id, empresa_id, papel, ativo, desativado_em, nome, email)
  values ('00000000-0000-4000-8000-000000007806', '00000000-0000-4000-8000-00000000a078', 'operador', false, now(), 'Pessoa 6', 'p6@limite.test');

  -- O sexto ativo não entra: nem novo, nem reativado, nem movido de outra empresa.
  perform pg_temp.recusa($q$ insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email)
    values ('00000000-0000-4000-8000-000000007807', '00000000-0000-4000-8000-00000000a078', 'representante', true, 'Pessoa 7', 'p7@limite.test') $q$,
    'já tem 5 pessoas');
  perform pg_temp.recusa($q$ update empresa_usuarios set ativo = true, desativado_em = null
    where user_id = '00000000-0000-4000-8000-000000007806' $q$, 'já tem 5 pessoas');
  insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email)
  values ('00000000-0000-4000-8000-000000007808', '00000000-0000-4000-8000-00000000b078', 'representante', true, 'Pessoa 8', 'p8@outra-limite.test');
  perform pg_temp.recusa($q$ update empresa_usuarios set empresa_id = '00000000-0000-4000-8000-00000000a078'
    where user_id = '00000000-0000-4000-8000-000000007808' $q$, 'já tem 5 pessoas');

  -- Alterar um dos cinco (sem mudar empresa nem reativar) continua livre.
  update empresa_usuarios set papel = 'operador' where user_id = '00000000-0000-4000-8000-000000007801';

  -- Com 5 ativos, pedido novo é descartado em silêncio.
  perform solicitar_acesso_empresa('33000167000101', 'Pessoa Nova', 'Técnica', 'nova@limite.test');
  perform pg_temp.assert(not exists (select 1 from solicitacoes_acesso where email = 'nova@limite.test'),
    'pedido com 5 acessos ativos deveria ser descartado');

  -- Desativar um libera a vaga: o pedido entra; a aprovação passa.
  update empresa_usuarios set ativo = false, desativado_em = now() where user_id = '00000000-0000-4000-8000-000000007805';
  perform solicitar_acesso_empresa('33000167000101', 'Pessoa Nova', 'Técnica', 'nova@limite.test');
  select id into ped from solicitacoes_acesso where email = 'nova@limite.test';
  perform pg_temp.assert(ped is not null, 'com uma vaga, o pedido deveria entrar');

  -- Mas a vaga é uma só: reativar alguém antes da aprovação faz a aprovação ser recusada.
  update empresa_usuarios set ativo = true, desativado_em = null where user_id = '00000000-0000-4000-8000-000000007805';
  insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000007810', 'nova@limite.test');
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007899', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format($q$ select aprovar_solicitacao_acesso(%L, '00000000-0000-4000-8000-000000007810', 'representante') $q$, ped),
    'já tem 5 pessoas');
  reset role;

  update empresa_usuarios set ativo = false, desativado_em = now() where user_id = '00000000-0000-4000-8000-000000007804';
  set local role cadex_test_app;
  perform aprovar_solicitacao_acesso(ped, '00000000-0000-4000-8000-000000007810', 'representante');
  reset role;
  perform pg_temp.assert((select count(*) from empresa_usuarios
    where empresa_id = '00000000-0000-4000-8000-00000000a078' and ativo) = 5, 'deveria ficar com 5 ativos');

  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.empresa_usuarios_limite()', 'execute'),
    'a função do gatilho não deveria ser executável pela API');
end $$;

-- Captcha: cada desafio vale uma vez; desafio vencido não vale; a API não chega à tabela nem à função.
do $$
declare
  a text := repeat('ab', 32);
  b text := repeat('cd', 32);
begin
  set local role service_role;
  perform pg_temp.assert(public.consumir_desafio_captcha(a, now() + interval '10 minutes'), 'primeiro uso do desafio deveria valer');
  perform pg_temp.assert(not public.consumir_desafio_captcha(a, now() + interval '10 minutes'), 'segundo uso do mesmo desafio não deveria valer');
  perform pg_temp.assert(not public.consumir_desafio_captcha(b, now() - interval '1 second'), 'desafio vencido não deveria valer');
  perform pg_temp.assert(public.consumir_desafio_captcha(b, now() + interval '5 minutes'), 'outro desafio deveria valer');
  reset role;
  -- Os vencidos saem na próxima chamada.
  update public.captcha_desafios_usados set expira_em = now() - interval '1 minute' where assinatura = a;
  set local role service_role;
  perform public.consumir_desafio_captcha(repeat('ef', 32), now() + interval '10 minutes');
  reset role;
  perform pg_temp.assert(not exists (select 1 from public.captcha_desafios_usados where assinatura = a), 'desafio vencido deveria ser apagado');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.consumir_desafio_captcha(text, timestamptz)', 'execute'),
    'anon não deveria consumir desafio');
  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.consumir_desafio_captcha(text, timestamptz)', 'execute'),
    'authenticated não deveria consumir desafio');
  perform pg_temp.assert(not has_table_privilege('anon', 'public.captcha_desafios_usados', 'select'), 'anon não deveria ler os desafios');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.captcha_desafios_usados', 'insert'),
    'authenticated não deveria gravar desafios');
end $$;

rollback;
