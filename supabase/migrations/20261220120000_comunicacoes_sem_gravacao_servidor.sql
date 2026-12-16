-- Comunicações de serviço: servidor não grava (decisão do gestor, 16/12/2026,
-- "gestor não intervém"). A comunicação é declaração da empresa; a Prefeitura
-- lê, acompanha e cobra, mas não registra, não edita e não apaga.
--
-- Antes: a política csp_gravar (FOR ALL) deixava gestor e licenciador
-- inserir, alterar e apagar qualquer comunicação, e em produção o papel
-- authenticated tinha também DELETE e TRUNCATE (permissões padrão do
-- Supabase), além do SELECT/INSERT/UPDATE da migração original. Nenhum
-- servidor usou esse caminho em produção (0 registros e 0 alterações até
-- 16/12/2026), e nenhuma tela o oferece.
--
-- Depois:
--   * sai a política csp_gravar;
--   * authenticated fica só com SELECT (servidor pela csp_ler, empresa pela
--     csp_empresa_ler) e INSERT (só a empresa, pela csp_empresa_inserir);
--   * o resto continua pelas funções security definer da programação
--     (enviar, remover rascunho, confirmar execução) e pela retenção diária.

drop policy if exists csp_gravar on public.comunicacoes_servico;

revoke all on public.comunicacoes_servico from authenticated;
grant select, insert on public.comunicacoes_servico to authenticated;
