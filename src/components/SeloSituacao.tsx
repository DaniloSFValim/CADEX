import { SELO_LABEL, type SeloPublico } from '../lib/empresas';

/**
 * Selo suave da situação, igual nos cartões de empresas e na ficha pública. Recebe o
 * selo público (`seloPublico`): cadastro desativado aparece como impedimento, em vermelho.
 */
export const SELO_SITUACAO: Record<SeloPublico, string> = {
  apta: 'bg-alta-suave text-alta ring-alta/25',
  em_analise: 'bg-atencao-suave text-atencao ring-atencao/25', pendente_documentos: 'bg-baixa-suave text-baixa ring-baixa/25',
  desativada: 'bg-baixa-suave text-baixa ring-baixa/25',
};
export const PONTO_SITUACAO: Record<SeloPublico, string> = {
  apta: 'bg-alta', em_analise: 'bg-atencao', pendente_documentos: 'bg-baixa', desativada: 'bg-baixa',
};

export function SeloSituacao({ situacao, grande = false }: { situacao: SeloPublico; grande?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ${grande ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'} ${SELO_SITUACAO[situacao]}`}>
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${PONTO_SITUACAO[situacao]}`} />
      {SELO_LABEL[situacao]}
    </span>
  );
}
