-- =====================================================================
-- Toda empresa real aparece na consulta; o extrato informa documentos sem
-- entregar arquivos nem dados pessoais desnecessários ao visitante.
-- =====================================================================
begin;

create or replace function pg_temp.assert(p_cond boolean, p_msg text)
returns void language plpgsql as $$
begin
  if not coalesce(p_cond, false) then raise exception 'ASSERT FALHOU: %', p_msg; end if;
end;
$$;
grant execute on function pg_temp.assert(boolean, text) to anon;

do $$
declare
  empresa uuid;
  codigo text;
  ficha jsonb;
  esperados int;
begin
  insert into public.empresas (
    cnpj, razao_social, nome_fantasia, tipo, email, situacao,
    processo_numero, data_requerimento, representante
  ) values (
    '33444555000181', 'Empresa Pública em Análise Ltda.', 'Pública', 'operadora', 'privado@empresa.test',
    'em_analise', 'NIT-050120/000067/2026', '2026-12-01', 'Representante Público'
  ) returning id, codigo_cadex into empresa, codigo;

  insert into public.responsaveis_tecnicos (
    empresa_id, nome, cpf, conselho, registro_numero, registro_uf, telefone, email
  ) values (
    empresa, 'Técnico Público', '52998224725', 'CREA', 'RJ123456', 'RJ', '21999999999', 'tecnico@privado.test'
  );

  insert into public.documentos (empresa_id, tipo, status, validade, enviado_em) values
    (empresa, 'CND_FEDERAL', 'entregue', public.hoje_niteroi() - 1, '2026-12-01T12:00:00Z'),
    (empresa, 'CND_MUNICIPAL', 'pendente', null, '2026-12-01T12:00:00Z'),
    (empresa, 'CNPJ_CARD', 'entregue', null, '2026-12-01T12:00:00Z');

  perform pg_temp.assert(exists (
    select 1 from public.consulta_publica() c
     where c.codigo_cadex = codigo and c.situacao = 'em_analise'
  ), 'empresa real em análise não apareceu na consulta pública');

  select public.ficha_publica_empresa(codigo) into ficha;
  perform pg_temp.assert(ficha is not null, 'a ficha pública da empresa em análise não foi retornada');
  perform pg_temp.assert(ficha->>'processo_numero' = 'NIT-050120/000067/2026', 'processo público incorreto');
  perform pg_temp.assert(ficha->>'representante' = 'Representante Público', 'representante público incorreto');
  perform pg_temp.assert(ficha->'responsaveis'->0->>'nome' = 'Técnico Público', 'responsável técnico público ausente');
  perform pg_temp.assert(ficha->'responsaveis'->0->>'cpf' is null, 'VAZAMENTO: CPF no extrato público');
  perform pg_temp.assert(ficha->'responsaveis'->0->>'email' is null, 'VAZAMENTO: e-mail no extrato público');

  select count(*) into esperados from public.tipos_documento t where 'telecom' = any(t.perfis);
  perform pg_temp.assert(jsonb_array_length(ficha->'documentos') = esperados,
    'o extrato não trouxe todos os documentos do perfil da empresa');

  perform pg_temp.assert(exists (
    select 1 from jsonb_array_elements(ficha->'documentos') d
     where d->>'codigo' = 'CND_FEDERAL' and d->>'situacao' = 'vencido'
  ), 'documento vencido não foi identificado');
  perform pg_temp.assert(exists (
    select 1 from jsonb_array_elements(ficha->'documentos') d
     where d->>'codigo' = 'CND_MUNICIPAL' and d->>'situacao' = 'nao_entregue'
  ), 'documento pendente não foi identificado como não entregue');
  perform pg_temp.assert(exists (
    select 1 from jsonb_array_elements(ficha->'documentos') d
     where d->>'codigo' = 'CNPJ_CARD' and d->>'situacao' = 'entregue'
  ), 'documento entregue não foi identificado');

  perform pg_temp.assert(not exists (
    select 1 from jsonb_array_elements(ficha->'documentos') d
     where (select count(*) from jsonb_object_keys(d)) <> 5
  ), 'o extrato documental trouxe coluna interna ou arquivo');
  perform pg_temp.assert(ficha->>'email' is null and ficha->>'telefone' is null,
    'VAZAMENTO: contato da empresa no extrato público');
end $$;

-- Empresa de teste nunca ganha ficha pública.
do $$
declare codigo text;
begin
  insert into public.empresas (cnpj, razao_social, tipo, email, teste)
  values ('44555666000181', 'Empresa de Teste Privada', 'operadora', 'teste@interno.test', true)
  returning codigo_cadex into codigo;
  perform pg_temp.assert(public.ficha_publica_empresa(codigo) is null,
    'empresa de teste ganhou ficha pública');
end $$;

-- O visitante executa o extrato, mas não recebe dados internos.
set local role anon;
do $$
declare f jsonb;
begin
  select public.ficha_publica_empresa(c.codigo_cadex) into f
  from public.consulta_publica() c where c.cnpj = '33444555000181';
  perform pg_temp.assert(f->>'processo_numero' = 'NIT-050120/000067/2026', 'anon não leu o extrato');
  perform pg_temp.assert(f::text not like '%privado@%', 'anon recebeu e-mail privado');
end $$;
reset role;

-- Todas as situações, inclusive cadastro desativado, permanecem públicas.
-- Desliga apenas os gatilhos da fixture nesta transação; não altera produção.
alter table public.empresas disable trigger user;
do $$
declare s text; c text;
begin
  select codigo_cadex into c from public.empresas where cnpj = '33444555000181';
  foreach s in array array['em_analise', 'pendente_documentos', 'apta'] loop
    update public.empresas set situacao = s, validade_ate = public.hoje_niteroi() + 1 where codigo_cadex = c;
    perform pg_temp.assert(exists (select 1 from public.consulta_publica() where codigo_cadex = c and situacao = s), 'situação ausente: ' || s);
  end loop;
  update public.empresas set situacao = 'apta', validade_ate = public.hoje_niteroi() - 1, ativa = false where codigo_cadex = c;
  perform pg_temp.assert(exists (select 1 from public.consulta_publica() where codigo_cadex = c and situacao = 'pendente_documentos'), 'validade expirada/desativada ausente');
  perform pg_temp.assert(public.ficha_publica_empresa(c) is not null, 'ficha desativada ausente');
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(public.consulta_empresas_publicas()) e where e->>'codigo_cadex' = c and (e->>'cadastro_ativo')::boolean = false), 'desativada sem identificação pública');
end $$;
alter table public.empresas enable trigger user;

-- O último registro determina a entrega, e a data exigida ausente é explícita.
do $$
declare e uuid; c text; f jsonb;
begin
  select id, codigo_cadex into e, c from public.empresas where cnpj = '33444555000181';
  insert into public.documentos (empresa_id,tipo,status,validade,enviado_em) values
    (e,'CND_FEDERAL','pendente',null,'2027-01-01T12:00:00Z'),
    (e,'CND_ESTADUAL','entregue',null,'2027-01-01T12:00:00Z');
  update public.tipos_documento set tem_validade = true where codigo = 'CND_ESTADUAL';
  f := public.ficha_publica_empresa(c);
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(f->'documentos') d where d->>'codigo'='CND_FEDERAL' and d->>'situacao'='nao_entregue'), 'não usou o registro mais recente');
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(f->'documentos') d where d->>'codigo'='CND_ESTADUAL' and d->>'situacao'='sem_validade'), 'validade ausente não informada');
end $$;
rollback;
