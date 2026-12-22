-- =====================================================================
-- Serviço programado aceito até o próprio dia de início (art. 17: antes do
-- deslocamento das equipes), caminho do serviço com vários pontos, ordem de
-- serviço interna fora da consulta pública e o adiamento que copia os dois
-- (20261228120000).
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

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000008501', 'rep@caminho85.test');

alter table empresas disable trigger user;
insert into empresas (id, cnpj, razao_social, tipo, email, setores, executa_obras, situacao, ativa, codigo_cadex) values
  ('00000000-0000-4000-8000-00000000a085', '33000167000101', 'Telecom Caminho Ltda.', 'operadora', 'a@caminho85.test',
   '{telecom}', true, 'apta', true, 'CADEX-CAM-0085');
alter table empresas enable trigger user;

insert into empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email) values
  ('00000000-0000-4000-8000-000000008501', '00000000-0000-4000-8000-00000000a085', 'empresa', true, 'Rep', 'rep@caminho85.test');

do $$
declare
  emp constant uuid := '00000000-0000-4000-8000-00000000a085';
  hoje date := hoje_niteroi();
  do_dia uuid; amanha uuid; caminho uuid; nova uuid;
  c record;
begin
  set local role cadex_test_app;
  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-000000008501', true);
  perform set_config('cadex.test_aal', 'aal2', true);

  -- 1. Serviço para hoje e para amanhã: aceitos (antes eram recusados pelas 24 horas).
  insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico, descricao,
                                    inicio_previsto, fim_previsto, inicio_lat, inicio_lng, ordem_servico)
  values (emp, 'Lançamento de rede', 'Fulano', array['ABC1D23'], 'Rua A, 30', 'Cliente novo', hoje, hoje, -22.9, -43.1, 'OS-TESTE')
  returning id into do_dia;
  insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico, descricao,
                                    inicio_previsto, fim_previsto, inicio_lat, inicio_lng, ordem_servico)
  values (emp, 'Lançamento de rede', 'Fulano', array['ABC1D23'], 'Rua B, 40', 'Cliente novo', hoje + 1, hoje + 1, -22.9, -43.1, 'OS-TESTE')
  returning id into amanha;

  -- 2. Início em dia que já passou: recusado.
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico,
      descricao, inicio_previsto, fim_previsto, inicio_lat, inicio_lng, ordem_servico)
    values (%L, 'Rede', 'Fulano', array['ABC1D23'], 'Rua C', 'Atrasado', %L, %L, -22.9, -43.1, 'OS-TESTE')$q$, emp, hoje - 1, hoje),
    'até o dia do serviço');

  -- 3. Caminho: arredonda a 6 casas e grava as pontas em início e fim.
  insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico, descricao,
                                    inicio_previsto, fim_previsto, ordem_servico, trajeto)
  values (emp, 'Lançamento de rede', 'Fulano', array['ABC1D23'], 'Pereira da Silva, 87', 'Da caixa de emenda ao prédio',
          hoje + 2, hoje + 2, '  OS-2026-4471 ',
          '[[-43.0751234567, -22.9305611111], [-43.0749, -22.9308], [-43.0746, -22.9306]]'::jsonb)
  returning id into caminho;

  -- 4. Caminho fora de Niterói, com um ponto só ou mal formado: recusado.
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico,
      descricao, inicio_previsto, fim_previsto, trajeto, ordem_servico)
    values (%L, 'Rede', 'Fulano', array['ABC1D23'], 'Rua D', 'Fora', %L, %L, '[[-43.07, -22.93], [-43.5, -22.93]]', 'OS-TESTE')$q$, emp, hoje + 2, hoje + 2),
    'precisa ficar em Niterói');
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico,
      descricao, inicio_previsto, fim_previsto, trajeto, ordem_servico)
    values (%L, 'Rede', 'Fulano', array['ABC1D23'], 'Rua D', 'Um ponto', %L, %L, '[[-43.07, -22.93]]', 'OS-TESTE')$q$, emp, hoje + 2, hoje + 2),
    'de 2 a 100 pontos');
  perform pg_temp.recusa(format($q$insert into comunicacoes_servico (empresa_id, tipo_servico, responsavel, placas, local_servico,
      descricao, inicio_previsto, fim_previsto, trajeto, ordem_servico)
    values (%L, 'Rede', 'Fulano', array['ABC1D23'], 'Rua D', 'Texto', %L, %L, '[["a", "b"], [-43.07, -22.93]]', 'OS-TESTE')$q$, emp, hoje + 2, hoje + 2),
    '[longitude, latitude]');

  -- 5. Adiamento copia o caminho; a nova data pode ser hoje.
  nova := confirmar_execucao(caminho, 'adiada', 'Cliente remarcou', hoje, hoje);
  reset role;

  select * into c from comunicacoes_servico where id = caminho;
  perform pg_temp.assert(c.trajeto = '[[-43.075123, -22.930561], [-43.0749, -22.9308], [-43.0746, -22.9306]]'::jsonb,
    format('caminho não foi arredondado: %s', c.trajeto));
  perform pg_temp.assert(c.inicio_lng = -43.075123 and c.inicio_lat = -22.930561
                         and c.fim_lng = -43.0746 and c.fim_lat = -22.9306, 'início e fim deveriam ser as pontas do caminho');
  perform pg_temp.assert(c.ordem_servico = 'OS-2026-4471', 'a ordem de serviço deveria ser gravada sem espaços nas pontas');
  perform pg_temp.assert((select trajeto = c.trajeto and ordem_servico = c.ordem_servico and inicio_previsto = hoje
                            from comunicacoes_servico where id = nova),
    'a nova data do adiamento deveria copiar o caminho e a ordem de serviço');
  perform pg_temp.assert(not exists (select 1 from information_schema.columns
                                      where table_schema = 'public' and table_name = 'comunicacoes_publicas'
                                        and column_name = 'ordem_servico'),
    'a ordem de serviço interna não pode ir para a consulta pública');

  -- 6. O caminho não muda depois do registro (nem pelo dono da tabela).
  perform pg_temp.recusa(format($q$update comunicacoes_servico set trajeto = '[[-43.07, -22.93], [-43.08, -22.93]]' where id = %L$q$, nova),
    'não pode ser alterado');

  -- 7. O mapa público traz o caminho; o serviço de hoje e o de amanhã aparecem.
  perform pg_temp.assert((select trajeto = c.trajeto from comunicacoes_publicas where id = nova),
    'o mapa público deveria trazer o caminho');
  perform pg_temp.assert((select count(*) from comunicacoes_publicas where id in (do_dia, amanha)) = 2,
    'serviço de hoje e de amanhã deveriam estar no mapa público');
end $$;

rollback;
