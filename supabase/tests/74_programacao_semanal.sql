-- =====================================================================
-- Programação semanal de serviços: abrir, montar, enviar (no prazo ou
-- fora dele), rascunho fora do mapa público, confirmação de execução
-- (executada, cancelada, adiada com nova comunicação), isolamento entre
-- empresas, painel do servidor, prazos e retenção de 5 anos.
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
  ('00000000-0000-4000-8000-000000007401', 'gestor.prog@niteroi.test'),
  ('00000000-0000-4000-8000-000000007402', 'rep.a@prog.test'),
  ('00000000-0000-4000-8000-000000007403', 'rep.b@prog.test'),
  ('00000000-0000-4000-8000-000000007404', 'cisp.prog@niteroi.test');
insert into servidores (user_id, nome, papel, administrador) values
  ('00000000-0000-4000-8000-000000007401', 'Gestor Programação', 'gestor', false),
  ('00000000-0000-4000-8000-000000007404', 'CISP Programação', 'cisp', false);

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a074', '33000167000101', 'Telecom A Programação Ltda.', 'operadora', 'a@prog.test', '{telecom}', true, 'apta', true, 'CADEX-PRG-0001'),
  ('00000000-0000-4000-8000-00000000b074', '24144040000175', 'Gás B Programação Ltda.', 'concessionaria', 'b@prog.test', '{gas}', true, 'apta', true, 'CADEX-PRG-0002'),
  ('00000000-0000-4000-8000-00000000c074', '11222333000181', 'Telecom C Sem Acesso Ltda.', 'operadora', 'c@prog.test', '{telecom}', true, 'apta', true, 'CADEX-PRG-0003');
alter table empresas enable trigger user;

insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000007402', '00000000-0000-4000-8000-00000000a074', 'representante', true, 'Rep A', 'rep.a@prog.test'),
  ('00000000-0000-4000-8000-000000007403', '00000000-0000-4000-8000-00000000b074', 'representante', true, 'Rep B', 'rep.b@prog.test');

-- 1. Prazos: dias úteis e quinta-feira 23h59 de Brasília.
do $$
begin
  perform pg_temp.assert(dia_util_mais('2026-12-16', 2) = '2026-12-18', 'quarta + 2 dias úteis deveria ser sexta');
  perform pg_temp.assert(dia_util_mais('2026-12-18', 2) = '2026-12-22', 'sexta + 2 dias úteis deveria ser terça');
  perform pg_temp.assert(dia_util_mais('2026-12-19', 2) = '2026-12-22', 'sábado + 2 dias úteis deveria ser terça');
  perform pg_temp.assert(prazo_programacao('2026-12-21') = '2026-12-18 03:00:00+00',
    'prazo da semana de 21/12 deveria ser o fim de quinta, 17/12, em Brasília');
  perform pg_temp.assert(extract(isodow from semana_atual_niteroi()) = 1, 'semana atual deveria começar na segunda');
end $$;

-- 2. Abrir: só empresa de telecom, só segunda-feira, da semana atual a quatro à frente.
do $$
declare
  proxima date := semana_atual_niteroi() + 7;
  id1 uuid; id2 uuid;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  id1 := abrir_programacao(proxima);
  id2 := abrir_programacao(proxima);
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima + 1), 'segunda-feira');
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima - 14), 'próximas quatro');
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima + 28), 'próximas quatro');
  -- Escrita direta na tabela é recusada: só pelas funções.
  perform pg_temp.recusa(format($q$insert into programacoes_semanais (empresa_id, semana_inicio) values (%L, %L)$q$,
    '00000000-0000-4000-8000-00000000a074', proxima + 14), 'permission denied');
  perform pg_temp.recusa(format($q$update programacoes_semanais set enviada_em = now(), fora_do_prazo = false where id = %L$q$, id1),
    'permission denied');

  -- Empresa de gás não tem programação semanal.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007403', true);
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima), 'telecomunicações');
  -- Sem verificação em duas etapas, não há empresa do usuário.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal1', true);
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima), 'portal das empresas');
  -- Servidor não abre programação.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007401', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format('select abrir_programacao(%L)', proxima), 'portal das empresas');
  reset role;

  perform pg_temp.assert(id1 is not null and id1 = id2, 'abrir duas vezes deveria devolver a mesma programação');
  perform pg_temp.assert((select enviada_em is null and fora_do_prazo is null and aberta_por = '00000000-0000-4000-8000-000000007402'
                            from programacoes_semanais where id = id1), 'programação deveria nascer como rascunho do representante');
end $$;

-- 3. Montar: itens dentro da semana; rascunho fora do mapa; remover rascunho; outra empresa não mexe.
do $$
declare
  proxima date := semana_atual_niteroi() + 7;
  prog uuid;
  item1 uuid; item2 uuid;
  n int;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  prog := abrir_programacao(proxima);
  insert into comunicacoes_servico (empresa_id, programacao_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', prog, 'Fulano', array['ABC1234'], 'Rua A, 1', 'Lançamento de cabo', 'Cabeamento',
          -22.9, -43.1, proxima + 1, proxima + 2, 'OS-TESTE')
  returning id into item1;
  insert into comunicacoes_servico (empresa_id, programacao_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', prog, 'Fulano', array['ABC1234'], 'Rua B, 2', 'Troca de poste', 'Poste',
          -22.9, -43.1, proxima + 3, proxima + 3, 'OS-TESTE')
  returning id into item2;
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, programacao_id, responsavel, placas, local_servico,
      descricao, tipo_servico, inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
    values (%L, %L, 'Fulano', array['ABC1234'], 'Rua C', 'Fora da semana', 'Teste', -22.9, -43.1, %L, %L, 'OS-TESTE')$q$,
    '00000000-0000-4000-8000-00000000a074', prog, proxima + 8, proxima + 8), 'semana da programação');
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, programacao_id, tipo, responsavel, placas, local_servico,
      descricao, tipo_servico, inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ocorrido_em, ordem_servico)
    values (%L, %L, 'emergencia', 'Plantão', array['ABC1234'], 'Rua D', 'Reparo', 'Rompimento', -22.9, -43.1, current_date, current_date, now() - interval '1 hour', 'OS-TESTE')$q$,
    '00000000-0000-4000-8000-00000000a074', prog), 'não entra na programação');

  -- Rascunho não aparece no mapa público.
  select count(*) into n from comunicacoes_publicas where id in (item1, item2);
  perform pg_temp.assert(n = 0, 'item de programação não enviada apareceu no mapa público');

  -- Empresa B não vê, não remove nem envia a programação de A.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007403', true);
  select count(*) into n from programacoes_semanais where id = prog;
  perform pg_temp.assert(n = 0, 'empresa B viu a programação da empresa A');
  perform pg_temp.recusa(format('select remover_item_programacao(%L)', item2), 'ainda não enviada');
  perform pg_temp.recusa(format('select enviar_programacao(%L)', prog), 'não encontrada');
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'cancelada', 'teste')$q$, item1), 'não encontrada');

  -- A remove o segundo item do rascunho.
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform remover_item_programacao(item2);
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'cancelada', 'teste')$q$, item1), 'Envie a programação');
  reset role;

  perform pg_temp.assert(not exists (select 1 from comunicacoes_servico where id = item2), 'item removido continuou');
  perform pg_temp.assert(exists (select 1 from auditoria where tabela = 'comunicacoes_servico' and registro_id = item2 and operacao = 'DELETE'),
    'remoção do rascunho não ficou na auditoria');
  perform pg_temp.assert((select execucao = 'prevista' and confirmar_ate = dia_util_mais(proxima + 2, 2)
                            from comunicacoes_servico where id = item1), 'item novo deveria estar previsto, com prazo de confirmação');
end $$;

-- 4. Enviar: no prazo conforme o dia de hoje; itens públicos; comunicado_em = envio; fechada para novos itens.
do $$
declare
  proxima date := semana_atual_niteroi() + 7;
  prog uuid;
  enviada timestamptz;
  n int;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  prog := abrir_programacao(proxima);
  enviada := enviar_programacao(prog);
  perform pg_temp.recusa(format('select enviar_programacao(%L)', prog), 'já foi enviada');
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, programacao_id, responsavel, placas, local_servico,
      descricao, tipo_servico, inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
    values (%L, %L, 'Fulano', array['ABC1234'], 'Rua E', 'Depois do envio', 'Teste', -22.9, -43.1, %L, %L, 'OS-TESTE')$q$,
    '00000000-0000-4000-8000-00000000a074', prog, proxima + 4, proxima + 4), 'já foi enviada');
  perform pg_temp.recusa(format('select remover_item_programacao(id) from comunicacoes_servico where programacao_id = %L', prog),
    'ainda não enviada');
  reset role;

  perform pg_temp.assert((select fora_do_prazo = (enviada >= prazo_programacao(proxima))
                                 and enviada_por = '00000000-0000-4000-8000-000000007402'
                            from programacoes_semanais where id = prog), 'marca de prazo do envio errada');
  perform pg_temp.assert(not exists (select 1 from comunicacoes_servico where programacao_id = prog and comunicado_em <> enviada),
    'comunicado_em dos itens deveria ser o momento do envio');
  select count(*) into n from comunicacoes_publicas p join comunicacoes_servico c on c.id = p.id where c.programacao_id = prog;
  perform pg_temp.assert(n = 1, 'item da programação enviada deveria aparecer no mapa público');
end $$;

-- 5. Envio atrasado: programação vazia da semana atual vale como declaração e fica fora do prazo.
do $$
declare prog uuid;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  prog := abrir_programacao(semana_atual_niteroi());
  perform enviar_programacao(prog);
  reset role;
  perform pg_temp.assert((select fora_do_prazo from programacoes_semanais where id = prog),
    'programação da semana em curso deveria ficar fora do prazo');
end $$;

-- 6. Envio recusado com item que começou antes do dia do envio (dados ajustados como dono da tabela).
do $$
declare
  semana date := semana_atual_niteroi() + 14;
  prog uuid; item uuid;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  prog := abrir_programacao(semana);
  insert into comunicacoes_servico (empresa_id, programacao_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', prog, 'Fulano', array['ABC1234'], 'Rua F', 'Vistoria de rede', 'Rede',
          -22.9, -43.1, semana, semana, 'OS-TESTE')
  returning id into item;
  reset role;
  alter table comunicacoes_servico disable trigger user;
  update comunicacoes_servico set inicio_previsto = hoje_niteroi() - 1, fim_previsto = hoje_niteroi() where id = item;
  alter table comunicacoes_servico enable trigger user;
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format('select enviar_programacao(%L)', prog), 'antes do envio');
  perform remover_item_programacao(item);
  perform enviar_programacao(prog);
  reset role;
end $$;

-- 7. Confirmação: executada só depois do início; motivo obrigatório; adiada gera nova comunicação; definitiva.
do $$
declare
  proxima date := semana_atual_niteroi() + 7;
  item uuid; nova uuid; avulso uuid; emerg uuid; passado uuid;
  n int;
begin
  select id into item from comunicacoes_servico c
   where c.programacao_id = (select id from programacoes_semanais
                              where empresa_id = '00000000-0000-4000-8000-00000000a074' and semana_inicio = proxima);

  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'executada')$q$, item), 'ainda não começou');
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'cancelada', '  ')$q$, item), 'motivo');
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'adiada', 'Chuva')$q$, item), 'nova data');
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'concluida', 'x')$q$, item), 'inválida');
  -- Nova data a no máximo 15 dias de hoje em qualquer dia da semana (a janela do mapa público):
  -- proxima + 9 dava 16 dias quando o teste rodava numa segunda-feira.
  nova := confirmar_execucao(item, 'adiada', 'Chuva forte', proxima + 8, proxima + 9);
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'cancelada', 'Desistência')$q$, item), 'já foi confirmada');
  -- Sem permissão de UPDATE para ninguém da API (20261220120000): só pelas funções.
  perform pg_temp.recusa(format($q$update comunicacoes_servico set execucao_motivo = 'outro' where id = %L$q$, item),
    'permission denied');

  -- Emergência já nasce executada.
  insert into comunicacoes_servico (empresa_id, tipo, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ocorrido_em, protocolo_cisp, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', 'emergencia', 'Plantão', array['ABC1234'], 'Rua G', 'Reparo', 'Rompimento',
          -22.9, -43.1, current_date, current_date, now() - interval '1 hour', 'PROTO-74', 'OS-TESTE')
  returning id into emerg;
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'executada')$q$, emerg), 'já foi confirmada');

  -- Comunicação avulsa (fora da programação), também confirmável.
  insert into comunicacoes_servico (empresa_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', 'Fulano', array['ABC1234'], 'Rua H', 'Avulso', 'Cabeamento',
          -22.9, -43.1, current_date + 5, current_date + 5, 'OS-TESTE')
  returning id into avulso;
  perform confirmar_execucao(avulso, 'cancelada', 'Cliente desistiu');
  reset role;

  perform pg_temp.assert((select execucao = 'adiada' and execucao_motivo = 'Chuva forte'
                                 and execucao_por = '00000000-0000-4000-8000-000000007402' and execucao_em is not null
                            from comunicacoes_servico where id = item), 'item adiado não registrou a confirmação');
  perform pg_temp.assert((select remarcada_de = item and programacao_id is null and execucao = 'prevista'
                                 and inicio_previsto = proxima + 8 and fim_previsto = proxima + 9
                                 and local_servico = 'Rua A, 1' and registrado_por = '00000000-0000-4000-8000-000000007402'
                            from comunicacoes_servico where id = nova), 'nova comunicação do adiamento errada');
  select count(*) into n from comunicacoes_publicas where id in (item, avulso);
  perform pg_temp.assert(n = 0, 'item adiado ou cancelado continuou no mapa público');
  select count(*) into n from comunicacoes_publicas where id = nova;
  perform pg_temp.assert(n = 1, 'nova data do serviço adiado não apareceu no mapa público');
  perform pg_temp.assert((select execucao = 'executada' and execucao_em is not null from comunicacoes_servico where id = emerg),
    'emergência deveria nascer executada');

  -- Serviço que já terminou (datas ajustadas como dono): pendente; a empresa confirma executado.
  insert into comunicacoes_servico (empresa_id, responsavel, placas, local_servico, descricao, tipo_servico,
                                    inicio_lat, inicio_lng, inicio_previsto, fim_previsto, comunicado_em, ordem_servico)
  values ('00000000-0000-4000-8000-00000000a074', 'Fulano', array['ABC1234'], 'Rua I', 'Passado', 'Cabeamento',
          -22.9, -43.1, current_date + 5, current_date + 5, now() - interval '20 days', 'OS-TESTE')
  returning id into passado;
  update comunicacoes_servico set inicio_previsto = hoje_niteroi() - 10, fim_previsto = hoje_niteroi() - 9 where id = passado;
  perform pg_temp.assert((select confirmar_ate < hoje_niteroi() and execucao = 'prevista' from comunicacoes_servico where id = passado),
    'serviço terminado há 9 dias sem confirmação deveria estar vencido');

  -- O CISP e o gestor leem, mas não confirmam (20261219120000): só a empresa confirma.
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007404', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  select count(*) into n from comunicacoes_servico where id = passado;
  perform pg_temp.assert(n = 1, 'CISP deveria ler a comunicação');
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'executada')$q$, passado), 'não encontrada');
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007401', true);
  perform pg_temp.recusa(format($q$select confirmar_execucao(%L, 'executada')$q$, passado), 'não encontrada');
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform confirmar_execucao(passado, 'executada');
  reset role;

  perform pg_temp.assert((select execucao = 'executada' and execucao_por = '00000000-0000-4000-8000-000000007402'
                            from comunicacoes_servico where id = passado), 'empresa não confirmou a execução');

  -- Nem o dono da tabela muda confirmação, programação ou remarcação depois do registro.
  perform pg_temp.recusa(format($q$update comunicacoes_servico set execucao = 'cancelada', execucao_motivo = 'x' where id = %L$q$, passado),
    'já foi confirmada');
  perform pg_temp.recusa(format($q$update comunicacoes_servico set programacao_id = null where id = %L$q$, item),
    'não podem ser alteradas');
  perform pg_temp.recusa(format($q$update comunicacoes_servico set remarcada_de = null where id = %L$q$, nova),
    'não podem ser alteradas');
end $$;

-- 8. Painel: servidores (inclusive o CISP) veem a semana de todas as empresas de telecom; empresa e visitante, não.
do $$
declare
  proxima date := semana_atual_niteroi() + 7;
  linha record;
  n int;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007404', true);
  perform set_config('cadex.test_aal', 'aal1', true);
  select * into linha from painel_programacao(proxima) where empresa_id = '00000000-0000-4000-8000-00000000a074';
  perform pg_temp.assert(linha.enviada_em is not null and linha.com_acesso and linha.itens = 1 and linha.confirmacoes_vencidas = 0,
    'painel errado para a empresa A');
  select * into linha from painel_programacao(proxima) where empresa_id = '00000000-0000-4000-8000-00000000c074';
  perform pg_temp.assert(linha.programacao_id is null and not linha.com_acesso, 'painel errado para a empresa C, sem acesso');
  select count(*) into n from painel_programacao(proxima) where empresa_id = '00000000-0000-4000-8000-00000000b074';
  perform pg_temp.assert(n = 0, 'empresa de gás não deveria estar no painel de programação');
  perform pg_temp.recusa(format('select * from painel_programacao(%L)', proxima + 1), 'segunda-feira');

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000007402', true);
  perform set_config('cadex.test_aal', 'aal2', true);
  perform pg_temp.recusa(format('select * from painel_programacao(%L)', proxima), 'restrito a servidores');
  reset role;

  perform pg_temp.assert(not has_function_privilege('anon', 'public.painel_programacao(date)', 'execute'), 'visitante chama o painel');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.confirmar_execucao(uuid, text, text, date, date)', 'execute'),
    'visitante chama a confirmação');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.abrir_programacao(date)', 'execute'), 'visitante abre programação');
  perform pg_temp.assert(not has_table_privilege('anon', 'public.programacoes_semanais', 'select'), 'visitante lê programações');
end $$;

-- 9. Retenção: programação de mais de 5 anos sem itens é apagada; a recente fica.
do $$
declare
  velha uuid;
begin
  insert into programacoes_semanais (empresa_id, semana_inicio)
  values ('00000000-0000-4000-8000-00000000c074', semana_atual_niteroi() - 7 * 270)
  returning id into velha;
  perform apagar_comunicacoes_vencidas();
  perform pg_temp.assert(not exists (select 1 from programacoes_semanais where id = velha), 'programação de mais de 5 anos continuou');
  perform pg_temp.assert(exists (select 1 from programacoes_semanais where empresa_id = '00000000-0000-4000-8000-00000000a074'),
    'programação recente foi apagada');
end $$;

rollback;
