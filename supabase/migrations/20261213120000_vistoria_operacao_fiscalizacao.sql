-- =====================================================================
-- CADEX — Vistoria: novo tipo "Relatório de operação de fiscalização".
--
-- Acrescenta 'operacao_fiscalizacao' aos tipos aceitos. Os demais seguem
-- iguais (os quatro atuais e os anteriores, mantidos para os relatórios
-- já registrados). Só amplia a regra: nenhum registro existente muda.
--
-- Reversão (só se nenhum relatório usar o tipo): recriar a restrição sem
-- 'operacao_fiscalizacao', como em 20261210120000_vistoria_formulario.sql.
-- =====================================================================

alter table public.vistorias_ia drop constraint if exists vistorias_ia_tipo_check;
alter table public.vistorias_ia add constraint vistorias_ia_tipo_check check (tipo in (
  -- atuais
  'drenagem', 'implantacao_antenas', 'previa_licenciamento', 'pos_licenciamento', 'operacao_fiscalizacao',
  -- anteriores, mantidos para os relatórios já registrados
  'obra_licenciada', 'obra_sem_licenca', 'denuncia', 'rotina', 'pos_obra', 'outra'
));
