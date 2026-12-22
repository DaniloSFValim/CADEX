-- =====================================================================
-- Expurgo, na auditoria, das cópias das comunicações e programações
-- vencidas (20261221120000): saem junto com a retenção de 5 anos; o resto
-- da auditoria continua imutável.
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
declare
  emp uuid;
  hoje date := public.hoje_niteroi();
  velho_fim date := (public.hoje_niteroi() - interval '5 years')::date - 10;
  vencida    uuid := '00000000-0000-4000-8000-000000007901'; -- vence agora: sai com as cópias
  guardada   uuid := '00000000-0000-4000-8000-000000007902'; -- terminou há 30 dias: fica
  apagada_v  uuid := '00000000-0000-4000-8000-000000007903'; -- apagada antes, fim há mais de 5 anos: cópias saem
  apagada_r  uuid := '00000000-0000-4000-8000-000000007904'; -- apagada antes, fim recente: cópias ficam
  encurtada  uuid := '00000000-0000-4000-8000-000000007905'; -- apagada antes; fim encurtado para o passado: o último estado decide, sai
  alongada   uuid := '00000000-0000-4000-8000-000000007906'; -- apagada antes; fim antigo depois adiado para recente: fica
  prog_velha uuid;
  outra bigint;
  n int;
begin
  alter table empresas disable trigger user;
  insert into empresas (cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex)
  values ('11222333000181', 'Expurgo CSP Ltda.', 'operadora', 'e@csp79.test', '{telecom}', true, 'apta', true, 'CADEX-CSP-0079')
  returning id into emp;
  alter table empresas enable trigger user;

  insert into comunicacoes_servico (id, empresa_id, tipo, tipo_servico, responsavel, placas, local_servico, descricao,
    inicio_previsto, fim_previsto, comunicado_em, inicio_lat, inicio_lng, ordem_servico)
  select x, emp, 'programado', 'Manutenção', 'Fulano de Tal', array['ABC1234'], 'Rua X', 'Manutenção',
         hoje + 1, hoje + 1, now() - interval '1 day', -22.9, -43.1, 'OS-TESTE'
    from unnest(array[vencida, guardada, apagada_v, apagada_r, encurtada, alongada]) x;
  update comunicacoes_servico set inicio_previsto = velho_fim, fim_previsto = velho_fim
   where id in (vencida, apagada_v);
  update comunicacoes_servico set inicio_previsto = hoje - 30, fim_previsto = hoje - 30
   where id in (guardada, apagada_r);
  delete from comunicacoes_servico where id in (apagada_v, apagada_r);
  -- Encurtada: a cópia da criação tem fim recente (hoje + 1); a última, fim antigo.
  update comunicacoes_servico set inicio_previsto = velho_fim, fim_previsto = velho_fim where id = encurtada;
  delete from comunicacoes_servico where id = encurtada;
  -- Alongada: passou por um fim antigo e terminou com fim recente.
  update comunicacoes_servico set inicio_previsto = velho_fim, fim_previsto = velho_fim where id = alongada;
  update comunicacoes_servico set inicio_previsto = hoje - 30, fim_previsto = hoje - 30 where id = alongada;
  delete from comunicacoes_servico where id = alongada;

  insert into programacoes_semanais (empresa_id, semana_inicio)
  values (emp, semana_atual_niteroi() - 7 * 270) returning id into prog_velha;

  select count(*) into n from auditoria
   where tabela = 'comunicacoes_servico' and registro_id in (vencida, apagada_v, apagada_r);
  perform pg_temp.assert(n >= 7, format('as cópias deveriam existir antes do expurgo, havia %s', n));
  select max(id) into outra from auditoria where tabela not in ('comunicacoes_servico', 'programacoes_semanais');

  perform apagar_comunicacoes_vencidas();

  perform pg_temp.assert(not exists (select 1 from comunicacoes_servico where id = vencida), 'a comunicação vencida ficou');
  select count(*) into n from auditoria where tabela = 'comunicacoes_servico' and registro_id in (vencida, apagada_v, encurtada);
  perform pg_temp.assert(n = 0, format('cópias de comunicação vencida ficaram na auditoria (%s), inclusive a do apagamento', n));
  select count(*) into n from auditoria where tabela = 'comunicacoes_servico' and registro_id = guardada;
  perform pg_temp.assert(n >= 2, 'as cópias da comunicação guardada sumiram');
  select count(*) into n from auditoria where tabela = 'comunicacoes_servico' and registro_id = apagada_r;
  perform pg_temp.assert(n >= 3, 'as cópias de comunicação apagada com fim recente sumiram antes dos 5 anos');
  select count(*) into n from auditoria where tabela = 'comunicacoes_servico' and registro_id = alongada;
  perform pg_temp.assert(n >= 4, 'as cópias de comunicação cujo último fim ainda está no prazo sumiram');
  perform pg_temp.assert(not exists (select 1 from programacoes_semanais where id = prog_velha), 'a programação vencida ficou');
  perform pg_temp.assert(not exists (select 1 from auditoria where tabela = 'programacoes_semanais' and registro_id = prog_velha),
    'as cópias da programação vencida ficaram na auditoria');
  perform pg_temp.assert(exists (select 1 from auditoria where id = outra), 'o expurgo apagou auditoria de outra tabela');
  perform pg_temp.assert(coalesce(current_setting('cadex.expurgo_auditoria', true), '') = '', 'a marca do expurgo ficou ligada');

  -- Fora do expurgo a auditoria segue imutável, mesmo com a marca ligada à mão.
  perform pg_temp.recusa(format($q$delete from auditoria where tabela = 'comunicacoes_servico' and registro_id = %L$q$, guardada),
    'não pode ser alterado');
  perform set_config('cadex.expurgo_auditoria', 'comunicacoes_servico', true);
  perform pg_temp.recusa(format($q$delete from auditoria where tabela = 'comunicacoes_servico' and registro_id = %L$q$, guardada),
    'não pode ser alterado');
  perform pg_temp.recusa(format('delete from auditoria where id = %s', outra), 'não pode ser alterado');
  perform pg_temp.recusa(format($q$update auditoria set antes = null where tabela = 'comunicacoes_servico' and registro_id = %L$q$, apagada_r),
    'não pode ser alterado');
  perform set_config('cadex.expurgo_auditoria', '', true);
  perform pg_temp.recusa('truncate auditoria', 'não pode ser alterado');
end $$;

rollback;
