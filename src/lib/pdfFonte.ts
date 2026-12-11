import type { jsPDF } from 'jspdf';

/**
 * Public Sans nos PDFs (a fonte do CADEX), em vez da Helvetica embutida no jsPDF.
 * Os TTF (pesos 400 e 700, subconjunto latino, licença OFL em src/assets/pdf) saem da fonte
 * variável do @fontsource e só são carregados quando um PDF é gerado. Se algo falhar,
 * o documento sai em Helvetica: a fonte nunca impede a emissão.
 */
export const FONTE_PDF = 'PublicSans';
export const FONTE_RESERVA = 'helvetica';

let arquivos: Promise<{ regular: string; negrito: string }> | null = null;

const base64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

function carregar() {
  arquivos ??= Promise.all([
    import('../assets/pdf/PublicSans-Regular.ttf?inline'),
    import('../assets/pdf/PublicSans-Bold.ttf?inline'),
  ]).then(([r, b]) => ({ regular: base64(r.default), negrito: base64(b.default) }));
  return arquivos;
}

/** Registra a Public Sans no documento e devolve o nome da fonte a usar em `setFont`. */
export async function registrarFontePdf(pdf: jsPDF): Promise<string> {
  try {
    const f = await carregar();
    pdf.addFileToVFS('PublicSans-Regular.ttf', f.regular);
    pdf.addFont('PublicSans-Regular.ttf', FONTE_PDF, 'normal');
    pdf.addFileToVFS('PublicSans-Bold.ttf', f.negrito);
    pdf.addFont('PublicSans-Bold.ttf', FONTE_PDF, 'bold');
    pdf.setFont(FONTE_PDF, 'normal');
    return FONTE_PDF;
  } catch {
    arquivos = null;
    return FONTE_RESERVA;
  }
}

/** `cadex`: Public Sans; `reserva`: Helvetica (usada nos testes que leem o texto do PDF, que com fonte embutida sai codificado). */
export type OpcaoFonte = 'cadex' | 'reserva';

/** Fonte do documento conforme a opção: registra a Public Sans ou fica na reserva. */
export async function fonteDoDocumento(pdf: jsPDF, opcao: OpcaoFonte = 'cadex'): Promise<string> {
  return opcao === 'reserva' ? FONTE_RESERVA : registrarFontePdf(pdf);
}
