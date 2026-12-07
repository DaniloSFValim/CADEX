-- Documentos atuais, 30/15/5 dias, responsáveis isolados, renovação e acesso privado.
begin;
do $$
declare
  empresa uuid;
  outra uuid;
  representante uuid := extensions.gen_random_uuid();
  inativo uuid := extensions.gen_random_uuid();
  operador uuid := extensions.gen_random_uuid();
  doc uuid;
  substituto uuid;
  n int;
begin
  insert into public.tipos_documento (codigo, nome, fundamento, obrigatorio, tem_validade, ordem)
  values ('teste_alerta_validade', 'Certidão de teste', 'Teste', true, true, 999),
         ('teste_alerta_permanente', 'Documento permanente', 'Teste', true, false, 998);
  insert into public.empresas (cnpj, razao_social, tipo, email)
  values ('11222333000181', 'Empresa A', 'operadora', ' RESPONSAVEL@A.TEST ') returning id into empresa;
  insert into public.empresas (cnpj, razao_social, tipo, email)
  values ('11444777000161', 'Empresa B', 'operadora', 'contato@b.test') returning id into outra;
  -- Somente fixtures: vínculos não dependem de ator autenticado/portaria para este teste.
  set local session_replication_role = replica;
  insert into auth.users(id, email) values
    (representante, 'representante@a.test'), (inativo, 'inativo@a.test'), (operador, 'operador@a.test');
  insert into public.empresa_usuarios (user_id, empresa_id, papel, ativo, nome, email, desativado_em)
  values (representante, empresa, 'representante', true, 'Representante', 'representante@a.test', null),
         (inativo, empresa, 'representante', false, 'Inativo', 'inativo@a.test', now()),
         (operador, empresa, 'operador', true, 'Operador', 'operador@a.test', null);
  insert into public.responsaveis_tecnicos(empresa_id, nome, cpf, conselho, registro_numero, email, ativo)
  values (empresa, 'Técnico ativo', '52998224725', 'CREA', '123', 'tecnico@a.test', true),
         (empresa, 'Técnico inativo', '11144477735', 'CREA', '456', 'tecnico-inativo@a.test', false);
  insert into public.documentos (empresa_id, tipo, status, validade, enviado_em)
  values (empresa, 'teste_alerta_validade', 'entregue', '2027-02-01', '2027-01-01') returning id into doc;
  insert into public.documentos (empresa_id, tipo, status, validade)
  values (outra, 'teste_alerta_validade', 'entregue', '2027-02-01');

  select count(*) into n from public.alertas_pendentes('2027-01-01') where referencia_id = doc;
  if n <> 0 then raise exception '31 dias não pode avisar'; end if;
  select count(*) into n from public.alertas_pendentes('2027-01-02')
    where referencia_id = doc and marco = '30:2027-02-01';
  if n <> 3 then raise exception '30 dias: contato, representante e técnico devem receber, veio %', n; end if;
  select count(*) into n from public.alertas_pendentes('2027-01-17')
    where referencia_id = doc and marco = '15:2027-02-01';
  if n <> 3 then raise exception '15 dias deve avisar os três responsáveis'; end if;
  select count(*) into n from public.alertas_pendentes('2027-01-27')
    where referencia_id = doc and marco = '5:2027-02-01';
  if n <> 3 then raise exception '5 dias deve avisar os três responsáveis'; end if;
  select count(*) into n from public.alertas_pendentes('2027-01-18')
    where referencia_id = doc and destinatario not in ('responsavel@a.test', 'representante@a.test', 'tecnico@a.test');
  if n <> 0 then raise exception 'Não avisar outra empresa, operador ou representante desativado'; end if;

  insert into public.alertas_email_envios(tipo, referencia_id, marco, destinatario, status)
  values ('documento_vencendo', doc, '15:2027-02-01', 'responsavel@a.test', 'enviado'),
         ('documento_vencendo', doc, '15:2027-02-01', 'representante@a.test', 'falhou');
  select count(*) into n from public.alertas_pendentes('2027-01-18') where referencia_id = doc;
  if n <> 2 then raise exception 'Não repetir envio, mas permitir retentar falha e avisar técnico'; end if;
  select count(*) into n from public.alertas_pendentes('2027-02-02') where referencia_id = doc;
  if n <> 0 then raise exception 'Não emitir aviso antecipado após vencimento'; end if;

  update public.documentos set validade = '2027-03-01' where id = doc;
  select count(*) into n from public.alertas_pendentes('2027-02-14')
    where referencia_id = doc and marco = '15:2027-03-01';
  if n <> 3 then raise exception 'Renovação no mesmo registro deve rearmar avisos'; end if;

  insert into public.documentos(empresa_id, tipo, status, validade, enviado_em)
  values (empresa, 'teste_alerta_validade', 'pendente', null, '2027-01-02') returning id into substituto;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id in (doc, substituto);
  if n <> 0 then raise exception 'Pendência atual deve substituir documento histórico entregue'; end if;
  update public.documentos set status = 'entregue', validade = '2027-03-01' where id = substituto;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = substituto;
  if n <> 3 then raise exception 'Documento atual renovado deve avisar'; end if;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = doc;
  if n <> 0 then raise exception 'Documento substituído não deve avisar'; end if;

  update public.documentos set validade = null where id = substituto;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = substituto;
  if n <> 0 then raise exception 'Sem validade não há prazo inventado'; end if;
  update public.documentos set validade = '2027-03-01' where id = substituto;
  update public.empresas set ativa = false where id = empresa;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = substituto;
  if n <> 0 then raise exception 'Empresa desativada não recebe alertas de documentos'; end if;
  update public.empresas set ativa = true, teste = true where id = empresa;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = substituto;
  if n <> 0 then raise exception 'Empresa de teste não recebe alertas reais'; end if;
  update public.empresas set teste = false where id = empresa;
  insert into public.documentos(empresa_id, tipo, status, validade)
  values (empresa, 'teste_alerta_permanente', 'entregue', '2027-03-01') returning id into doc;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = doc;
  if n <> 0 then raise exception 'Documento sem exigência de validade não deve avisar'; end if;

  update auth.users set email = ' RESPONSAVEL@A.TEST ' where id = representante;
  update public.responsaveis_tecnicos set email = ' RESPONSAVEL@A.TEST ' where empresa_id = empresa and ativo;
  select count(*) into n from public.alertas_pendentes('2027-02-14') where referencia_id = substituto;
  if n <> 1 then raise exception 'Mesmo e-mail em cadastro e representante deve receber uma vez'; end if;

  if has_function_privilege('anon', 'public.alertas_pendentes(date)', 'execute')
    or has_function_privilege('authenticated', 'public.alertas_pendentes(date)', 'execute') then
    raise exception 'Cálculo de destinatários deve ser privado';
  end if;
  if has_table_privilege('authenticated', 'public.alertas_email_envios', 'insert') then
    raise exception 'Navegador não pode registrar envios';
  end if;
  if not has_function_privilege('service_role', 'public.alertas_pendentes(date)', 'execute')
    or not has_table_privilege('service_role', 'public.alertas_email_envios', 'insert') then
    raise exception 'Serviço deve calcular e registrar avisos';
  end if;
end $$;
rollback;
