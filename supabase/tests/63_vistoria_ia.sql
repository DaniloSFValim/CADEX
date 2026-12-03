-- =====================================================================
-- Vistoria por IA: pedido nasce "processando", só fotos da própria
-- licença, navegador não altera o relatório e só gestor acessa.
-- =====================================================================
begin;

do $$
declare
  v_emp uuid;
  v_lic uuid;
  v_vis uuid;
  r public.vistorias_ia;
begin
  if has_table_privilege('authenticated', 'public.vistorias_ia', 'update')
     or has_table_privilege('authenticated', 'public.vistorias_ia', 'delete') then
    raise exception 'ASSERT FALHOU: navegador não altera nem apaga vistorias';
  end if;
  if has_table_privilege('anon', 'public.vistorias_ia', 'select') then
    raise exception 'ASSERT FALHOU: público não lê vistorias';
  end if;
  if not exists (select 1 from pg_policies where tablename = 'vistorias_ia'
                  and policyname = 'vistorias_ia_gestor_le' and qual like '%is_gestor%') then
    raise exception 'ASSERT FALHOU: leitura deve exigir gestor';
  end if;

  insert into public.empresas (cnpj, razao_social, tipo, email)
  values ('11222333000181', 'Vistoria Teste S/A', 'operadora', 'v@t.test') returning id into v_emp;
  set local session_replication_role = replica;
  insert into public.licencas (processo_sei, tipos_obra, escopo, executora_id, protocolo_data, situacao, setor)
  values ('NIT-000002/000002/2026', array['vala'], 'Teste', v_emp, date '2026-11-01', 'deferida', 'telecom')
  returning id into v_lic;
  set local session_replication_role = origin;

  perform set_config('cadex.test_user_id', '00000000-0000-4000-8000-0000000000aa', true);
  -- Tentativa de já mandar relatório pronto é ignorada.
  insert into public.vistorias_ia (licenca_id, descricao, fotos, status, relatorio)
  values (v_lic, 'Vala aberta sem sinalização na calçada.', array[v_lic::text || '/a1.jpg'],
          'concluida', '{"resumo":"forjado"}')
  returning * into r;
  if r.status <> 'processando' or r.relatorio is not null then
    raise exception 'ASSERT FALHOU: pedido deve nascer processando e sem relatório';
  end if;

  begin
    insert into public.vistorias_ia (licenca_id, descricao, fotos)
    values (v_lic, 'Foto de outra licença qualquer.', array['00000000-0000-0000-0000-000000000000/x.jpg']);
    raise exception 'ASSERT FALHOU: aceitou foto de outra licença';
  exception when raise_exception then
    if sqlerrm like 'ASSERT%' then raise; end if;
  end;

  begin
    insert into public.vistorias_ia (licenca_id, descricao) values (v_lic, 'curta');
    raise exception 'ASSERT FALHOU: aceitou descrição curta';
  exception when check_violation then null;
  end;
end $$;

rollback;
