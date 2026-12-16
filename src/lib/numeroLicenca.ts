/**
 * Número da licença (000/AAAA). Até 2026 a SECONSER digita; de 01/01/2027 (Brasília) em diante
 * o banco gera ao gravar a licença deferida sem número, numa sequência por ano, e o número gerado
 * não muda (migração 20261224120000). Número de 2026 ou anterior continua aceito, digitado, para
 * registrar licenças emitidas antes do CADEX.
 */
export const NUMERACAO_AUTOMATICA_DESDE = '2027-01-01';
export const PRIMEIRO_ANO_AUTOMATICO = 2027;

/** O CADEX já numera no dia (aaaa-mm-dd, horário de Brasília)? */
export const numeracaoAutomatica = (hoje: string) => hoje >= NUMERACAO_AUTOMATICA_DESDE;

/** Ano de um número no padrão 000/AAAA; null fora do padrão. */
export function anoDoNumero(numero: string | null | undefined): number | null {
  const m = /^[0-9]{3,}\/([0-9]{4})$/.exec((numero ?? '').trim());
  return m ? Number(m[1]) : null;
}

/** Número que só o CADEX gera (ano de 2027 em diante). */
export const numeroDoCadex = (numero: string | null | undefined) => (anoDoNumero(numero) ?? 0) >= PRIMEIRO_ANO_AUTOMATICO;

export const MENSAGEM_NUMERO_DO_CADEX = 'De 2027 em diante o número da licença é gerado pelo CADEX: deixe o campo em branco.';

/** Erro do número digitado, comparado ao gravado; null se puder ir ao banco. */
export function erroNumeroDigitado(numero: string, gravado: string | null | undefined): string | null {
  const n = numero.trim();
  const g = (gravado ?? '').trim();
  if (numeroDoCadex(g) && n !== g) return 'O número gerado pelo CADEX não muda.';
  if (n && n !== g && numeroDoCadex(n)) return MENSAGEM_NUMERO_DO_CADEX;
  return null;
}
