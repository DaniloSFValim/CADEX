-- =====================================================================
-- Transparência das empresas registradas e extrato público da inscrição.
--
-- A consulta passa a listar toda empresa não usada em testes, em
-- qualquer situação: em análise, deferida, apta, em saneamento, inapta ou
-- vencida. O extrato expõe apenas dados já públicos da inscrição, nomes e
-- registros profissionais, e a situação dos documentos exigidos. Nunca
-- devolve CPF, contatos, endereço, nomes de arquivos ou caminhos do Storage.
-- =====================================================================

create or replace function public.consulta_publica()
returns table (codigo_cadex text, razao_social text, nome_fantasia text, cnpj text, tipo text, setores text[], situacao text, validade_ate date, portaria_numero text, portaria_data date, contratantes text[], logo_arquivo text)
language sql
stable security definer
set search_path = public
as $function$
  select e.codigo_cadex, e.razao_social, e.nome_fantasia, e.cnpj, e.tipo, e.setores,
         public.situacao_efetiva(e.situacao, e.validade_ate),
         e.validade_ate, e.portaria_numero, e.portaria_data,
         coalesce((
           select array_agg(nome order by nome) from (
             select coalesce(nullif(btrim(c.nome_fantasia), ''), c.razao_social) as nome
               from public.vinculos v join public.empresas c on c.id = v.contratante_id and not c.teste
              where v.contratada_id = e.id and v.fim is null
             union all
             select coalesce(o.sigla, o.nome) as nome
               from public.vinculos v join public.orgaos_publicos o on o.id = v.orgao_contratante_id
              where v.contratada_id = e.id and v.fim is null
           ) nomes
         ), '{}'),
         e.logo_arquivo
    from public.empresas e
   where not e.teste
   order by e.razao_social;
$function$;

revoke execute on function public.consulta_publica() from public;
grant execute on function public.consulta_publica() to anon, authenticated;

-- Os indicadores públicos contam exatamente o universo da consulta.
create or replace function public.estatisticas_publicas()
returns jsonb language sql stable security definer
set search_path = public, extensions as $$
  with obras as (
    select o from jsonb_array_elements(public.obras_publicas()) as o
  ),
  hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select jsonb_build_object(
    'autorizadas_12m', (select count(*) from public.licencas l, hoje
                         where l.situacao = 'deferida' and l.excluida_em is null
                           and public.licenca_do_publico(l)
                           and l.protocolo_data >= hoje.d - 365 and l.protocolo_data <= hoje.d),
    'concluidas_5a', (select count(*) from public.licencas l, hoje
                       where l.situacao = 'deferida' and l.excluida_em is null
                           and public.licenca_do_publico(l)
                           and l.concluida_em >= hoje.d - interval '5 years' and l.concluida_em <= hoje.d),
    'executoras', (select count(distinct o->>'executora') from obras where coalesce(o->>'executora', '') <> ''),
    'empresas_ativas', (select count(*) from public.empresas e where not e.teste)
  );
$$;

revoke execute on function public.estatisticas_publicas() from public;
grant execute on function public.estatisticas_publicas() to anon, authenticated;

-- As funções antigas continuam disponíveis e seguem o mesmo universo da
-- consulta: empresa real, inclusive desativada, em qualquer situação.
create or replace function public.responsaveis_tecnicos_publicos(p_codigo_cadex text)
returns table (nome text, conselho text, registro_numero text, registro_uf char(2))
language sql stable security definer
set search_path = public as $$
  select rt.nome, rt.conselho, rt.registro_numero, rt.registro_uf
    from public.responsaveis_tecnicos rt
    join public.empresas e on e.id = rt.empresa_id
   where e.codigo_cadex = p_codigo_cadex
     and rt.ativo and not e.teste
   order by rt.nome;
$$;

revoke all on function public.responsaveis_tecnicos_publicos(text) from public;
grant execute on function public.responsaveis_tecnicos_publicos(text) to anon, authenticated;

create or replace function public.representante_legal_publico(p_codigo_cadex text)
returns text
language sql stable security definer
set search_path = public as $$
  select e.representante
    from public.empresas e
   where e.codigo_cadex = p_codigo_cadex
     and not e.teste
     and nullif(btrim(e.representante), '') is not null;
$$;

revoke all on function public.representante_legal_publico(text) from public;
grant execute on function public.representante_legal_publico(text) to anon, authenticated;

create or replace function public.inscricao_publica(p_codigo_cadex text)
returns table (processo_numero text, data_requerimento date)
language sql stable security definer
set search_path = public as $$
  select e.processo_numero, e.data_requerimento
    from public.empresas e
   where e.codigo_cadex = p_codigo_cadex
     and not e.teste;
$$;

revoke all on function public.inscricao_publica(text) from public;
grant execute on function public.inscricao_publica(text) to anon, authenticated;

-- Dados complementares usados na ficha e no PDF. Cada documento aparece uma
-- única vez, pelo registro mais recente. O visitante recebe somente o nome do
-- tipo documental, sua exigência, a situação e a validade: nenhum identificador
-- interno, arquivo, nome de arquivo ou usuário que fez o envio.
create or replace function public.ficha_publica_empresa(p_codigo_cadex text)
returns jsonb
language sql stable security definer
set search_path = public
as $function$
  with alvo as (
    select e.*
      from public.empresas e
     where e.codigo_cadex = p_codigo_cadex
       and not e.teste
     limit 1
  ),
  ultimos as (
    select distinct on (d.tipo) d.tipo, d.status, d.validade
      from public.documentos d
      join alvo e on e.id = d.empresa_id
     order by d.tipo, d.enviado_em desc, d.id desc
  ),
  documentos as (
    select t.codigo, t.nome, t.obrigatorio, t.tem_validade, t.ordem,
           u.status, u.validade
      from alvo e
      cross join public.tipos_documento t
      left join ultimos u on u.tipo = t.codigo
     where public.perfil_documental(e.tipo, e.setores) = any(t.perfis)
  )
  select jsonb_build_object(
    'processo_numero', e.processo_numero,
    'data_requerimento', e.data_requerimento,
    'representante', e.representante,
    'responsaveis', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nome', rt.nome,
        'conselho', rt.conselho,
        'registro_numero', rt.registro_numero,
        'registro_uf', rt.registro_uf
      ) order by rt.nome)
        from public.responsaveis_tecnicos rt
       where rt.empresa_id = e.id and rt.ativo
    ), '[]'::jsonb),
    'documentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'codigo', d.codigo,
        'nome', d.nome,
        'obrigatorio', d.obrigatorio,
        'situacao', case
          when d.status is null or d.status = 'pendente' then 'nao_entregue'
          when d.tem_validade and d.validade is null then 'sem_validade'
          when d.validade < public.hoje_niteroi() then 'vencido'
          else 'entregue'
        end,
        'validade', case when d.status = 'entregue' then d.validade else null end
      ) order by d.ordem, d.codigo)
        from documentos d
    ), '[]'::jsonb)
  )
    from alvo e;
$function$;

revoke all on function public.ficha_publica_empresa(text) from public;
grant execute on function public.ficha_publica_empresa(text) to anon, authenticated;

-- Mantém a assinatura antiga e acrescenta a informação de cadastro ativo.
create or replace function public.consulta_empresas_publicas()
returns jsonb language sql stable security definer
set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('cadastro_ativo', e.ativa)
    order by c.razao_social), '[]'::jsonb)
  from public.consulta_publica() c join public.empresas e using (codigo_cadex);
$$;
revoke all on function public.consulta_empresas_publicas() from public;
grant execute on function public.consulta_empresas_publicas() to anon, authenticated;
