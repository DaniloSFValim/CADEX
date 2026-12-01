-- =====================================================================
-- Responsável técnico na ficha pública da empresa (LGPD: minimização).
-- Expõe só nome, conselho, número do registro e UF. CPF, telefone, e-mail,
-- ART/RRT e demais dados ficam de fora. Só responsáveis ativos, e só de
-- empresas habilitadas, com o mesmo critério da consulta_publica. Inclui o representante legal (só o nome).
-- Aplicada em produção (projeto cadex-niteroi) com autorização do responsável.
-- =====================================================================

create or replace function public.responsaveis_tecnicos_publicos(p_codigo_cadex text)
returns table (nome text, conselho text, registro_numero text, registro_uf char(2))
language sql stable security definer
set search_path = public as $$
  select rt.nome, rt.conselho, rt.registro_numero, rt.registro_uf
    from public.responsaveis_tecnicos rt
    join public.empresas e on e.id = rt.empresa_id
   where e.codigo_cadex = p_codigo_cadex
     and rt.ativo
     -- Mesmo critério da consulta_publica: empresa ativa, fora de teste, habilitada hoje.
     and e.ativa
     and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta')
   order by rt.nome;
$$;

revoke all on function public.responsaveis_tecnicos_publicos(text) from public;
grant execute on function public.responsaveis_tecnicos_publicos(text) to anon, authenticated;

-- Representante legal (só o nome, da coluna empresas.representante), com o mesmo
-- filtro de elegibilidade. Sem CPF, contato ou cargo: nada além do nome.
create or replace function public.representante_legal_publico(p_codigo_cadex text)
returns text
language sql stable security definer
set search_path = public as $$
  select e.representante
    from public.empresas e
   where e.codigo_cadex = p_codigo_cadex
     and e.ativa
     and not e.teste
     and public.situacao_efetiva(e.situacao, e.validade_ate) in ('deferida', 'apta')
     and nullif(btrim(e.representante), '') is not null;
$$;

revoke all on function public.representante_legal_publico(text) from public;
grant execute on function public.representante_legal_publico(text) to anon, authenticated;
