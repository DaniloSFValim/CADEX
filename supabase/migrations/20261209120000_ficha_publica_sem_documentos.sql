-- =====================================================================
-- A situação de cada documento (entregue, não entregue, vencido) não é
-- pública. ficha_publica_empresa deixa de consultar a tabela documentos e
-- devolve "documentos" sempre vazio, para não quebrar a versão do site já
-- publicada enquanto o código novo não entra.
-- =====================================================================
-- Aplicada em produção em 08/12/2026 (projeto cadex-niteroi), para parar a exposição.

create or replace function public.ficha_publica_empresa(p_codigo_cadex text)
returns jsonb
language sql stable security definer
set search_path = public
as $function$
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
    'documentos', '[]'::jsonb
  )
    from public.empresas e
   where e.codigo_cadex = p_codigo_cadex
     and not e.teste
   limit 1;
$function$;

revoke all on function public.ficha_publica_empresa(text) from public;
grant execute on function public.ficha_publica_empresa(text) to anon, authenticated;
