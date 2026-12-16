-- =====================================================================
-- Pedido de acesso das empresas: regra do e-mail (domínio ou webmail
-- exato), resposta sempre igual, fila limitada, só o gestor lê e decide,
-- aprovação grava o vínculo e a senha provisória, que bloqueia os dados
-- da empresa até ser trocada.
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

insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-4000-8000-000000007501', 'gestor.acesso@niteroi.test', 'h-gestor'),
  ('00000000-0000-4000-8000-000000007502', 'cisp.acesso@niteroi.test', 'h-cisp'),
  ('00000000-0000-4000-8000-000000007503', 'existente@telecom-a.test', 'h-existente');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000007501', 'Gestor Acesso', 'gestor', false),
  ('00000000-0000-4000-8000-000000007502', 'CISP Acesso', 'cisp', false);

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a075', '33000167000101', 'Telecom A Acesso Ltda.', 'operadora', 'Contato@Telecom-A.test', '{telecom}', true, 'apta', true, 'CADEX-ACS-0001'),
  ('00000000-0000-4000-8000-00000000b075', '24144040000175', 'Telecom B Webmail Ltda.', 'operadora', 'telecomb@gmail.com', '{telecom}', true, 'apta', true, 'CADEX-ACS-0002'),
  ('00000000-0000-4000-8000-00000000c075', '11222333000181', 'Telecom C Desativada Ltda.', 'operadora', 'c@telecom-c.test', '{telecom}', true, 'apta', false, 'CADEX-ACS-0003');
alter table empresas enable trigger user;

-- 1. Regra do e-mail.
do $$
begin
  perform pg_temp.assert(email_confere_cadastro('joao@telecom-a.test', 'Contato@Telecom-A.test'), 'mesmo domínio deveria conferir');
  perform pg_temp.assert(email_confere_cadastro('JOAO@TELECOM-A.TEST', 'contato@telecom-a.test'), 'maiúsculas não deveriam importar');
  perform pg_temp.assert(not email_confere_cadastro('joao@sub.telecom-a.test', 'contato@telecom-a.test'), 'subdomínio não deveria conferir');
  perform pg_temp.assert(not email_confere_cadastro('joao@outra.test', 'contato@telecom-a.test'), 'outro domínio não deveria conferir');
  perform pg_temp.assert(email_confere_cadastro('telecomb@gmail.com', 'TelecomB@gmail.com'), 'webmail: o mesmo endereço confere');
  perform pg_temp.assert(not email_confere_cadastro('outro@gmail.com', 'telecomb@gmail.com'), 'webmail: outro endereço do mesmo domínio não confere');
  perform pg_temp.assert(not email_confere_cadastro('joao@telecom-a.test', 'sem-arroba'), 'cadastro inválido não confere');
end $$;

-- 2. Pedido público: só entra o que confere; a resposta é sempre a mesma. Desde
-- 20261220140000 só a Edge Function (chave de serviço) chama, depois do captcha.
do $$
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '', true);
  perform pg_temp.recusa($q$ select solicitar_acesso_empresa('33000167000101', 'Fulano', 'Gerente', 'f@telecom-a.test') $q$,
    'permission denied');
  reset role;

  set local role service_role;
  -- Preenchimento errado é dito.
  perform pg_temp.recusa($q$ select solicitar_acesso_empresa('123', 'Fulano', 'Gerente', 'f@telecom-a.test') $q$, 'CNPJ com 14');
  perform pg_temp.recusa($q$ select solicitar_acesso_empresa('33.000.167/0001-01', 'Fu', 'Gerente', 'f@telecom-a.test') $q$, 'nome completo');
  perform pg_temp.recusa($q$ select solicitar_acesso_empresa('33.000.167/0001-01', 'Fulano', '', 'f@telecom-a.test') $q$, 'cargo');
  perform pg_temp.recusa($q$ select solicitar_acesso_empresa('33.000.167/0001-01', 'Fulano', 'Gerente', 'sem-arroba') $q$, 'e-mail válido');

  -- Aceitos (com máscara e maiúsculas).
  perform solicitar_acesso_empresa('33.000.167/0001-01', ' Fulano de Tal ', 'Gerente de Rede', ' Fulano@Telecom-A.test ');
  perform solicitar_acesso_empresa('24144040000175', 'Beltrano Silva', 'Sócio', 'telecomb@gmail.com');
  -- Silenciosos: domínio errado, webmail diferente, empresa desativada, CNPJ fora do cadastro,
  -- e-mail que já tem conta, pedido repetido.
  perform solicitar_acesso_empresa('33000167000101', 'Intruso', 'Nenhum', 'intruso@outra.test');
  perform solicitar_acesso_empresa('24144040000175', 'Intruso', 'Nenhum', 'outro@gmail.com');
  perform solicitar_acesso_empresa('11222333000181', 'Ciclano', 'Gerente', 'ciclano@telecom-c.test');
  perform solicitar_acesso_empresa('45997418000153', 'Ciclano', 'Gerente', 'ciclano@telecom-a.test');
  perform solicitar_acesso_empresa('33000167000101', 'Existente', 'Gerente', 'existente@telecom-a.test');
  perform solicitar_acesso_empresa('33000167000101', 'Fulano de Tal', 'Gerente de Rede', 'fulano@telecom-a.test');
  reset role;

  -- O público não lê a fila.
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '', true);
  perform pg_temp.assert((select count(*) from solicitacoes_acesso) = 0, 'o público não deveria ler a fila');
  perform pg_temp.recusa($q$ insert into solicitacoes_acesso (empresa_id, nome, cargo, email)
    values ('00000000-0000-4000-8000-00000000a075', 'Direto', 'Gerente', 'direto@telecom-a.test') $q$, 'permission denied');
  reset role;

  perform pg_temp.assert((select count(*) from solicitacoes_acesso) = 2, 'deveriam entrar só os dois pedidos que conferem');
  perform pg_temp.assert(exists (select 1 from solicitacoes_acesso where email = 'fulano@telecom-a.test'
    and nome = 'Fulano de Tal' and cargo = 'Gerente de Rede' and situacao = 'pendente'), 'pedido normalizado');
end $$;

-- 3. Até 5 pessoas por empresa (20261220140000): acessos ativos + pedidos pendentes.
do $$
begin
  for i in 1..7 loop
    perform solicitar_acesso_empresa('33000167000101', 'Pessoa ' || i, 'Técnico', 'pessoa' || i || '@telecom-a.test');
  end loop;
  perform pg_temp.assert((select count(*) from solicitacoes_acesso
    where empresa_id = '00000000-0000-4000-8000-00000000a075' and situacao = 'pendente') = 5, 'fila deveria parar em 5');
  perform pg_temp.assert(not exists (select 1 from solicitacoes_acesso where email = 'pessoa5@telecom-a.test'),
    'o quinto pedido extra não deveria entrar');
end $$;

-- 4. Quem lê: só o gestor.
do $$
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007502', true);
  perform pg_temp.assert((select count(*) from solicitacoes_acesso) = 0, 'CISP não deveria ler os pedidos');
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007501', true);
  perform set_config('cadex.test_aal', 'aal1', true);
  perform pg_temp.assert((select count(*) from solicitacoes_acesso) = 0, 'gestor sem aal2 não deveria ler');
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.assert((select count(*) from solicitacoes_acesso) = 6, 'gestor deveria ler os 6 pedidos');
  reset role;
end $$;

-- 5. Recusar: só o gestor, com motivo, uma vez.
do $$
declare
  v_id uuid := (select id from solicitacoes_acesso where email = 'pessoa1@telecom-a.test');
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_aal', 'aal2', true);
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007502', true);
  perform pg_temp.recusa(format('select recusar_solicitacao_acesso(%L, %L)', v_id, 'não'), 'Só o gestor');
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007501', true);
  perform pg_temp.recusa(format('select recusar_solicitacao_acesso(%L, %L)', v_id, '  '), 'motivo');
  perform recusar_solicitacao_acesso(v_id, 'A empresa não reconhece a pessoa.');
  perform pg_temp.recusa(format('select recusar_solicitacao_acesso(%L, %L)', v_id, 'de novo'), 'já foi decidido');
  reset role;
  perform pg_temp.assert((select situacao = 'recusada' and decidida_por = '00000000-0000-4000-8000-000000007501'
    from solicitacoes_acesso where id = v_id), 'recusa gravada com o gestor');
end $$;

-- 6. Aprovar: a conta de login criada pela Edge Function vira acesso da empresa,
--    com senha provisória que bloqueia os dados até ser trocada.
insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-4000-8000-000000007510', 'fulano@telecom-a.test', 'h-provisoria'),
  ('00000000-0000-4000-8000-000000007511', 'outra.conta@telecom-a.test', 'h-outra');

do $$
declare
  v_id uuid := (select id from solicitacoes_acesso where email = 'fulano@telecom-a.test');
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_aal', 'aal2', true);
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007502', true);
  perform pg_temp.recusa(format('select aprovar_solicitacao_acesso(%L, %L, %L)', v_id,
    '00000000-0000-4000-8000-000000007510', 'representante'), 'Só o gestor');
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007501', true);
  perform pg_temp.recusa(format('select aprovar_solicitacao_acesso(%L, %L, %L)', v_id,
    '00000000-0000-4000-8000-000000007510', 'dono'), 'Papel inválido');
  perform pg_temp.recusa(format('select aprovar_solicitacao_acesso(%L, %L, %L)', v_id,
    '00000000-0000-4000-8000-000000007511', 'representante'), 'não corresponde');
  perform aprovar_solicitacao_acesso(v_id, '00000000-0000-4000-8000-000000007510', 'representante');
  perform pg_temp.recusa(format('select aprovar_solicitacao_acesso(%L, %L, %L)', v_id,
    '00000000-0000-4000-8000-000000007510', 'representante'), 'já foi decidido');
  -- Funções internas fora do alcance da API.
  perform pg_temp.recusa($q$ select marcar_senha_provisoria('00000000-0000-4000-8000-000000007510') $q$, 'permission denied');
  perform pg_temp.recusa($q$ select senha_provisoria_pendente('00000000-0000-4000-8000-000000007510') $q$, 'permission denied');
  perform pg_temp.recusa($q$ select * from senhas_provisorias $q$, 'permission denied');
  reset role;

  perform pg_temp.assert(exists (select 1 from empresa_usuarios where user_id = '00000000-0000-4000-8000-000000007510'
    and empresa_id = '00000000-0000-4000-8000-00000000a075' and papel = 'representante' and ativo
    and nome = 'Fulano de Tal' and cargo = 'Gerente de Rede' and email = 'fulano@telecom-a.test'), 'vínculo criado com os dados do pedido');
  perform pg_temp.assert((select situacao = 'aprovada' and user_id = '00000000-0000-4000-8000-000000007510'
    from solicitacoes_acesso where id = v_id), 'pedido aprovado com a conta');
end $$;

-- 7. Senha provisória: sem trocar, nenhum dado da empresa; trocou, entra.
do $$
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007510', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.assert(minha_senha_provisoria(), 'deveria estar com a senha provisória');
  perform pg_temp.assert(empresa_do_usuario() is null, 'senha provisória não deveria dar acesso à empresa');
  perform pg_temp.assert((select count(*) from empresas) = 0, 'senha provisória não deveria ler o cadastro');
  -- O próprio vínculo continua legível (a tela precisa saber que é empresa).
  perform pg_temp.assert((select count(*) from empresa_usuarios) = 1, 'deveria ler o próprio vínculo');
  reset role;

  -- A pessoa troca a senha (o Supabase Auth regrava o hash).
  update auth.users set encrypted_password = 'h-nova' where id = '00000000-0000-4000-8000-000000007510';

  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007510', true);
  perform pg_temp.assert(not minha_senha_provisoria(), 'senha trocada não deveria ser provisória');
  perform pg_temp.assert(empresa_do_usuario() = '00000000-0000-4000-8000-00000000a075', 'senha trocada deveria dar acesso');
  perform pg_temp.assert((select count(*) from empresas) = 1, 'deveria ler só a própria empresa');
  reset role;

  -- Senha redefinida (Edge Function, chave de serviço) volta a ser provisória.
  update auth.users set encrypted_password = 'h-redefinida' where id = '00000000-0000-4000-8000-000000007510';
  set local role service_role;
  perform marcar_senha_provisoria('00000000-0000-4000-8000-000000007510');
  reset role;
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007510', true);
  perform pg_temp.assert(empresa_do_usuario() is null, 'senha redefinida deveria bloquear de novo');
  reset role;

  -- Conta de servidor nunca é marcada.
  perform marcar_senha_provisoria('00000000-0000-4000-8000-000000007502');
  perform pg_temp.assert(not exists (select 1 from senhas_provisorias where user_id = '00000000-0000-4000-8000-000000007502'),
    'servidor não deveria ter senha provisória');
end $$;

-- 8. Acesso criado antes desta migração (sem marca) continua funcionando.
insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-4000-8000-000000007520', 'antigo@telecom-b.test', 'h-antigo');
insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000007520', '00000000-0000-4000-8000-00000000b075', 'representante', true, 'Antigo', 'antigo@telecom-b.test');
do $$
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007520', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.assert(empresa_do_usuario() = '00000000-0000-4000-8000-00000000b075', 'acesso antigo sem marca deveria seguir valendo');
  reset role;
end $$;

-- 9. Empresa desativada depois do pedido: não aprova.
do $$
declare
  v_id uuid := (select id from solicitacoes_acesso where email = 'telecomb@gmail.com');
begin
  alter table empresas disable trigger user;
  update empresas set ativa = false where id = '00000000-0000-4000-8000-00000000b075';
  alter table empresas enable trigger user;
  insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000007530', 'telecomb@gmail.com');
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007501', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format('select aprovar_solicitacao_acesso(%L, %L, %L)', v_id,
    '00000000-0000-4000-8000-000000007530', 'representante'), 'desativada');
  reset role;
end $$;

rollback;
