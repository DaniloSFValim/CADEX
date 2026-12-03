-- =====================================================================
-- Alertas por e-mail: marcos 30/15/5 dias, obra vencida, sem repetição
-- e cálculo acessível só pela chave de serviço.
-- =====================================================================
begin;

do $$
declare
  v_emp uuid;
  v_lic uuid;
  n int;
  m text;
begin
  if public.alerta_marco_cadastro(31) is not null then raise exception 'ASSERT FALHOU: 31 dias não avisa'; end if;
  if public.alerta_marco_cadastro(30) <> '30' then raise exception 'ASSERT FALHOU: marco 30'; end if;
  if public.alerta_marco_cadastro(16) <> '30' then raise exception 'ASSERT FALHOU: 16 dias ainda é marco 30'; end if;
  if public.alerta_marco_cadastro(15) <> '15' then raise exception 'ASSERT FALHOU: marco 15'; end if;
  if public.alerta_marco_cadastro(5)  <> '5'  then raise exception 'ASSERT FALHOU: marco 5'; end if;
  if public.alerta_marco_cadastro(0)  <> '5'  then raise exception 'ASSERT FALHOU: dia do vencimento'; end if;
  if public.alerta_marco_cadastro(-1) is not null then raise exception 'ASSERT FALHOU: vencida não recebe aviso'; end if;

  if has_function_privilege('authenticated', 'public.alertas_pendentes(date)', 'execute')
     or has_function_privilege('anon', 'public.alertas_pendentes(date)', 'execute') then
    raise exception 'ASSERT FALHOU: alertas_pendentes exposta ao navegador';
  end if;
  if has_table_privilege('authenticated', 'public.alertas_email_envios', 'insert') then
    raise exception 'ASSERT FALHOU: navegador não grava envios';
  end if;

  insert into public.empresas (cnpj, razao_social, tipo, email)
  values ('11222333000181', 'Alerta Teste S/A', 'operadora', 'Contato@Alerta.test')
  returning id into v_emp;

  -- Gatilhos de situação e licença exigem portaria/decisão; aqui só importa a regra de alerta.
  set local session_replication_role = replica;
  update public.empresas set situacao = 'apta', validade_ate = date '2027-01-11' where id = v_emp;

  select count(*), min(a.marco) into n, m from public.alertas_pendentes(date '2027-01-01') a
   where a.referencia_id = v_emp;
  if n <> 1 or m <> '15' then raise exception 'ASSERT FALHOU: esperado 1 aviso marco 15, veio % %', n, m; end if;

  insert into public.alertas_email_envios (tipo, referencia_id, marco, destinatario, status)
  values ('cadastro_vencendo', v_emp, '15', 'contato@alerta.test', 'enviado');
  select count(*) into n from public.alertas_pendentes(date '2027-01-02') a where a.referencia_id = v_emp;
  if n <> 0 then raise exception 'ASSERT FALHOU: aviso repetido'; end if;
  select count(*), min(a.marco) into n, m from public.alertas_pendentes(date '2027-01-08') a where a.referencia_id = v_emp;
  if n <> 1 or m <> '5' then raise exception 'ASSERT FALHOU: marco 5 após marco 15'; end if;
  select count(*) into n from public.alertas_pendentes(date '2027-01-12') a where a.referencia_id = v_emp;
  if n <> 0 then raise exception 'ASSERT FALHOU: depois de vencida não há aviso de vencimento'; end if;

  insert into public.licencas (processo_sei, tipos_obra, escopo, executora_id, protocolo_data,
                               situacao, inicio_previsto, fim_previsto, setor)
  values ('NIT-000001/000001/2026', array['vala'], 'Teste', v_emp, date '2026-11-01',
          'deferida', date '2026-11-10', date '2026-12-01', 'telecom')
  returning id into v_lic;

  select count(*) into n from public.alertas_pendentes(date '2026-12-01') a where a.referencia_id = v_lic;
  if n <> 0 then raise exception 'ASSERT FALHOU: no último dia a obra ainda está no prazo'; end if;
  select count(*) into n from public.alertas_pendentes(date '2026-12-02') a
   where a.referencia_id = v_lic and a.tipo = 'obra_prazo_vencido' and a.destinatario = 'contato@alerta.test';
  if n <> 1 then raise exception 'ASSERT FALHOU: executora não avisada da obra vencida'; end if;

  update public.licencas set concluida_em = date '2026-12-01' where id = v_lic;
  select count(*) into n from public.alertas_pendentes(date '2026-12-02') a where a.referencia_id = v_lic;
  if n <> 0 then raise exception 'ASSERT FALHOU: obra concluída não deve avisar'; end if;
end $$;

rollback;
