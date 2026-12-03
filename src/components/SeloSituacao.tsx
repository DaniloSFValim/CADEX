import { SITUACAO_LABEL, type SituacaoEfetiva } from '../lib/empresas';

/** Selo suave da situação da inscrição, igual nos cartões de empresas e na ficha pública. */
export const SELO_SITUACAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta/10 text-alta ring-alta/25', apta: 'bg-alta/10 text-alta ring-alta/25', em_saneamento: 'bg-alta/10 text-alta ring-alta/25',
  em_analise: 'bg-atencao/10 text-atencao ring-atencao/25', inapta: 'bg-baixa/10 text-baixa ring-baixa/25', vencida: 'bg-baixa/10 text-baixa ring-baixa/25',
};
export const PONTO_SITUACAO: Record<SituacaoEfetiva, string> = {
  deferida: 'bg-alta', apta: 'bg-alta', em_saneamento: 'bg-alta',
  em_analise: 'bg-atencao', inapta: 'bg-baixa', vencida: 'bg-baixa',
};

export function SeloSituacao({ situacao, grande = false }: { situacao: SituacaoEfetiva; grande?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ${grande ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'} ${SELO_SITUACAO[situacao]}`}>
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${PONTO_SITUACAO[situacao]}`} />
      {SITUACAO_LABEL[situacao]}
    </span>
  );
}
