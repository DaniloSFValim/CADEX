-- =====================================================================
-- Ordem de serviço interna obrigatória no registro novo (art. 25;
-- 20261229120000): programado avulso, item da programação e emergência não
-- gravam sem ela; o registro antigo sem ordem continua valendo e o seu
-- adiamento copia o que ele tinha.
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

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000008601', 'rep@os86.test');

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a086', '86000186000102', 'Telecom Ordem Ltda.', 'operadora', 'a@os86.test',
   '{telecom}', true, 'apta', true, 'CADEX-OSV-0086');
alter table empresas enable trigger user;

insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000008601', '00000000-0000-4000-8000-00000000a086', 'empresa', true, 'Rep', 'rep@os86.test');

do $$
declare
  emp constant uuid := '00000000-0000-4000-8000-00000000a086';
  hoje date := hoje_niteroi();
  prog uuid; antigo uuid; nova uuid; avulso uuid;
  ins constant text := $q$insert into comunicacoes_servico (empresa_id, programacao_id, tipo_servico, responsavel, placas,
      local_servico, descricao, inicio_previsto, fim_previsto, inicio_lat, inicio_lng, ordem_servico)
    values (%L, %L, 'Emenda de fios ou cabos', 'Fulano', array['ABC1D23'], 'Rua A, 10', 'Cliente novo', %L, %L, -22.9, -43.1, %L)$q$;
begin
  -- Registro antigo, de antes da regra, sem ordem de serviço (como o que havia em produção).
  alter table comunicacoes_servico disable trigger comunicacoes_servico_exige_ordem_servico;
  insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico, descricao,
                                    inicio_previsto, fim_previsto, inicio_lat, inicio_lng, registrado_por)
  values (emp, 'Lançamento de Rede', 'Fulano', array['ABC1D23'], 'Rua Antiga, 1', 'Antes da regra', hoje + 1, hoje + 1,
          -22.9, -43.1, '00000000-0000-4000-8000-000000008601')
  returning id into antigo;
  alter table comunicacoes_servico enable trigger comunicacoes_servico_exige_ordem_servico;

  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000008601', true);
  perform set_config('cadex.test_aal', 'aal2', true);

  -- 1. Programado avulso sem ordem, ou só com espaços: recusado com a mensagem da tela.
  perform pg_temp.recusa(format(ins, emp, null, hoje + 1, hoje + 1, null), 'ordem de serviço interna');
  perform pg_temp.recusa(format(ins, emp, null, hoje + 1, hoje + 1, '   '), 'ordem de serviço interna');

  -- 2. Item da programação semanal sem ordem: recusado já no rascunho.
  prog := abrir_programacao(semana_atual_niteroi() + 7);
  perform pg_temp.recusa(format(ins, emp, prog, semana_atual_niteroi() + 8, semana_atual_niteroi() + 8, null),
    'ordem de serviço interna');

  -- 3. Emergência sem ordem: recusada (o registro vem depois do fato, com a ordem já emitida).
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, tipo, tipo_servico, responsavel, placas,
      local_servico, descricao, inicio_previsto, fim_previsto, ocorrido_em, protocolo_cisp, inicio_lat, inicio_lng)
    values (%L, 'emergencia', 'Rompimento de cabo ou de rede', 'Plantão', array['ABC1234'], 'Rua B', 'Reparo',
      current_date, current_date, now() - interval '1 hour', '153-2026-0086', -22.9, -43.1)$q$, emp),
    'ordem de serviço interna');

  -- 4. Com a ordem, grava (aparada).
  execute format(ins || ' returning id', emp, null, hoje + 1, hoje + 1, '  OS 86/2026 ') into avulso;
  perform pg_temp.assert((select ordem_servico from comunicacoes_servico where id = avulso) = 'OS 86/2026',
    'a ordem de serviço deveria ser gravada aparada');

  -- 5. O registro antigo sem ordem continua confirmável, e o adiamento copia o que ele tinha.
  nova := confirmar_execucao(antigo, 'adiada', 'Cliente remarcou', hoje + 2, hoje + 2);
  perform pg_temp.assert((select ordem_servico is null and remarcada_de = antigo from comunicacoes_servico where id = nova),
    'o adiamento de serviço antigo deveria copiar a ordem vazia, sem recusa');
  reset role;
end $$;

rollback;
