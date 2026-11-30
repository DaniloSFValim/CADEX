-- =====================================================================
-- Auditoria das exclusões em comunicacoes_servico e intervencoes_sem_licenca.
--
-- Hoje gestor e licenciador podem excluir registros dessas tabelas, mas o
-- gatilho de auditoria (zz_auditoria) só cobre INSERT e UPDATE. A exclusão
-- acontecia sem trilha. Este gatilho registra o DELETE na mesma auditoria,
-- usando a função já existente registrar_auditoria(), que trata DELETE.
--
-- Não bloqueia a exclusão: a regra de quem pode excluir continua a mesma.
-- =====================================================================

drop trigger if exists zz_auditoria_exclusao on public.comunicacoes_servico;
create trigger zz_auditoria_exclusao
  after delete on public.comunicacoes_servico
  for each row execute function public.registrar_auditoria();

drop trigger if exists zz_auditoria_exclusao on public.intervencoes_sem_licenca;
create trigger zz_auditoria_exclusao
  after delete on public.intervencoes_sem_licenca
  for each row execute function public.registrar_auditoria();
