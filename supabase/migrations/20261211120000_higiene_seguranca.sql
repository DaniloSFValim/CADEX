-- =====================================================================
-- CADEX — Higiene de segurança após a revisão do linter do Supabase (2026-12-08).
--
-- 1. As visões públicas comunicacoes_publicas e intervencoes_publicas tinham,
--    pelo privilégio padrão do Supabase, INSERT/UPDATE/DELETE/TRUNCATE para
--    `authenticated`. Como juntam duas tabelas, o Postgres já não deixava gravar
--    por elas, mas a permissão não tinha razão de existir: fica só SELECT.
-- 2. Comentários registram, no próprio banco, por que os alertas restantes do
--    linter são aceitos (docs/SEGURANCA.md tem a revisão completa).
--
-- Reversão: grant insert, update, delete, truncate, references, trigger nas
-- duas visões para authenticated (não recomendado).
-- =====================================================================

revoke all on public.comunicacoes_publicas from public, anon, authenticated;
revoke all on public.intervencoes_publicas from public, anon, authenticated;
grant select on public.comunicacoes_publicas to anon, authenticated;
grant select on public.intervencoes_publicas to anon, authenticated;

comment on view public.comunicacoes_publicas is
  'Pública por desenho: roda com os direitos do dono (alerta security_definer_view aceito) para expor só comunicações programadas e de emergência dentro da janela, de empresas ativas e não-teste. Somente leitura.';
comment on view public.intervencoes_publicas is
  'Pública por desenho: roda com os direitos do dono (alerta security_definer_view aceito) para expor só obras públicas e sem licença em execução, na janela. Contratante pessoa física não aparece (LGPD). Somente leitura.';
comment on view public.empresa_licencas is
  'Portal da empresa: roda com os direitos do dono (alerta security_definer_view aceito) e filtra pelas licenças da empresa do usuário (empresa_do_usuario()). Só authenticated lê.';
comment on function public.tipos_intervencao_validar(text, text[], text[], text) is
  'Validador puro do catálogo de tipos. authenticated precisa de EXECUTE: os gatilhos licencas_valida_tipos e intervencoes_sem_licenca_valida_tipos rodam com os direitos de quem grava. Revogar quebra o cadastro de licenças.';
