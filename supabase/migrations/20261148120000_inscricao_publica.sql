-- =====================================================================
-- Processo de inscrição na ficha pública da empresa.
-- Expõe só o número do processo administrativo de inscrição no CADEX e a
-- data do requerimento: dados do ato administrativo, não de pessoa física.
-- Aplicada em produção (projeto cadex-niteroi) com autorização do responsável.
-- Mesmo critério de elegibilidade da consulta_publica: empresa ativa, fora
-- de teste e habilitada hoje.
-- =====================================================================

create or replace function public.inscricao_publica(p_codigo_cadex text)
returns table (processo_numero text, data_requerimento date)
language sql stable security definer
set search_path = public as $$
  select e.processo_numero, e.data_requerimento
    from public.empresas e
   where e.codigo_cadex = p_codigo_cadex
     and e.ativa
     and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta');
$$;

revoke all on function public.inscricao_publica(text) from public;
grant execute on function public.inscricao_publica(text) to anon, authenticated;
