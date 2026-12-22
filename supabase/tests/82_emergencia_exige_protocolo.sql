-- =====================================================================
-- Emergência exige o protocolo do CISP (20261225120000): a emergência é
-- comunicada primeiro ao 153 (Resolução, art. 19) e o registro no CADEX
-- traz o protocolo (art. 20). O banco recusa a inserção sem protocolo e
-- não deixa apagá-lo depois; o serviço programado continua sem protocolo.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;

create or replace function pg_temp.recusa(p_sql text, p_trecho text, p_msg text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_trecho in sqlerrm) = 0 then raise exception 'ASSERT FALHOU: % (erro: %)', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'ASSERT FALHOU: % (não recusou)', p_msg;
end;
$$;

do $$
declare emp uuid; emerg uuid; prog uuid;
begin
  alter table empresas disable trigger user;
  insert into empresas (cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex)
  values ('82008200000155', 'Protocolo CISP Ltda.', 'operadora', 'e@csp82.test', '{telecom}', true, 'apta', true, 'CADEX-CSP-0082')
  returning id into emp;
  alter table empresas enable trigger user;

  -- 1. Emergência sem protocolo é recusada, com a mensagem da tela.
  perform pg_temp.recusa(format($f$insert into comunicacoes_servico (empresa_id, tipo, tipo_servico, responsavel, placas,
      local_servico, descricao, inicio_previsto, fim_previsto, ocorrido_em, inicio_lat, inicio_lng, ordem_servico)
    values (%L, 'emergencia', 'Rompimento', 'Plantão', array['ABC1234'], 'Rua A', 'Reparo', current_date, current_date,
      now() - interval '1 hour', -22.9, -43.1, 'OS-TESTE')$f$, emp),
    'Informe o protocolo do CISP', 'emergência sem protocolo foi aceita');

  -- 2. Protocolo em branco vale como ausente.
  perform pg_temp.recusa(format($f$insert into comunicacoes_servico (empresa_id, tipo, tipo_servico, responsavel, placas,
      local_servico, descricao, inicio_previsto, fim_previsto, ocorrido_em, protocolo_cisp, inicio_lat, inicio_lng, ordem_servico)
    values (%L, 'emergencia', 'Rompimento', 'Plantão', array['ABC1234'], 'Rua A', 'Reparo', current_date, current_date,
      now() - interval '1 hour', '   ', -22.9, -43.1, 'OS-TESTE')$f$, emp),
    'Informe o protocolo do CISP', 'emergência com protocolo em branco foi aceita');

  -- 3. Com protocolo, grava (aparado).
  insert into comunicacoes_servico (empresa_id, tipo, tipo_servico, responsavel, placas, local_servico, descricao,
    inicio_previsto, fim_previsto, ocorrido_em, protocolo_cisp, inicio_lat, inicio_lng, ordem_servico)
  values (emp, 'emergencia', 'Rompimento', 'Plantão', array['ABC1234'], 'Rua B', 'Reparo', current_date, current_date,
    now() - interval '1 hour', '  153-2026-0001 ', -22.9, -43.1, 'OS-TESTE')
  returning id into emerg;
  perform pg_temp.assert((select protocolo_cisp from comunicacoes_servico where id = emerg) = '153-2026-0001',
    'protocolo não foi gravado aparado');

  -- 4. Depois de gravada, a emergência não perde o protocolo.
  perform pg_temp.recusa(format($f$update comunicacoes_servico set protocolo_cisp = null where id = %L$f$, emerg),
    'csp_emergencia_tem_protocolo', 'protocolo da emergência foi apagado');
  perform pg_temp.recusa(format($f$update comunicacoes_servico set protocolo_cisp = '' where id = %L$f$, emerg),
    'csp_emergencia_tem_protocolo', 'protocolo da emergência foi esvaziado');

  -- 5. Serviço programado segue sem protocolo (não se comunica ao CISP).
  insert into comunicacoes_servico (empresa_id, tipo, tipo_servico, responsavel, placas, local_servico, descricao,
    inicio_previsto, fim_previsto, inicio_lat, inicio_lng, ordem_servico)
  values (emp, 'programado', 'Manutenção', 'Fulano', array['ABC1234'], 'Rua C', 'Manutenção', current_date + 3, current_date + 3,
    -22.9, -43.1, 'OS-TESTE')
  returning id into prog;
  perform pg_temp.assert((select protocolo_cisp from comunicacoes_servico where id = prog) is null,
    'serviço programado ganhou protocolo');
end $$;

rollback;
