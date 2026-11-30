/**
 * Exibição de nomes de empresas. Razão social em caixa alta é o formato dos
 * registros da Receita Federal, então o dado gravado não muda: só a tela.
 * Um texto só é convertido se não tiver nenhuma letra minúscula.
 */

const SIGLAS = new Map<string, string>([
  ['LTDA', 'Ltda'], ['LTDA.', 'Ltda.'], ['S/A', 'S/A'], ['SA', 'SA'], ['ME', 'ME'], ['EPP', 'EPP'],
  ['EIRELI', 'Eireli'], ['CNPJ', 'CNPJ'], ['SPE', 'SPE'], ['SP', 'SP'], ['RJ', 'RJ'], ['UF', 'UF'],
]);
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

const temMinuscula = (s: string) => /[a-záàâãéêíóôõúüç]/.test(s);
const temLetra = (s: string) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(s);

export function caixaNome(texto: string | null | undefined): string {
  if (!texto) return '';
  if (temMinuscula(texto) || !temLetra(texto)) return texto;
  return texto
    .split(' ')
    .map((palavra, i) => {
      const sigla = SIGLAS.get(palavra);
      if (sigla) return sigla;
      const baixa = palavra.toLowerCase();
      if (i > 0 && MINUSCULAS.has(baixa)) return baixa;
      return baixa.replace(/(^|[-'/])([a-zà-öø-ÿ])/g, (_, sep, letra) => sep + letra.toUpperCase());
    })
    .join(' ');
}
