import type { jsPDF } from 'jspdf';
import { FONTE_RESERVA } from './pdfFonte';

/**
 * Primitivas de layout dos documentos oficiais do CADEX: autos, termo, certidão e
 * licença de obra. Todos usam as mesmas medidas, cores, cabeçalho, seções, assinatura
 * e verificação, para que qualquer um reconheça que são da mesma secretaria.
 *
 * Cada documento é uma única folha A4. A escala (k) reduz fontes e espaços quando
 * o conteúdo é longo; se nem na menor escala couber, lança ErroNaoCabe.
 *
 * Mesma família visual do RVC: Public Sans (registrada por `registrarFontePdf`, Helvetica
 * se falhar), células brancas com bordas firmes (COR_GRADE) e rótulos em negrito escuro;
 * o petróleo do CADEX fica nas faixas e nos títulos de seção.
 */

export const MARGEM = 15;
export const LARGURA = 210;
export const LARG_UTIL = LARGURA - 2 * MARGEM;
/** Último ponto do corpo: acima da tarja de verificação (BLOCO_Y) e do rodapé. */
export const LIMITE_CORPO = 264;
export const BLOCO_Y = 269;
const RODAPE_Y = 293;

export type Cor = [number, number, number];
// Cores da identidade, as mesmas da ficha e dos relatórios (tailwind.config.js).
export const COR_MARCA: Cor = [11, 91, 104];
export const COR_TINTA: Cor = [20, 29, 38];
export const COR_CINZA: Cor = [86, 98, 110];
export const COR_FIO: Cor = [205, 212, 216];
/** Bordas de tabelas e quadros: mais firmes que o fio, como no modelo em Word do RVC. */
export const COR_GRADE: Cor = [128, 138, 146];

/** Conteúdo que não cabe na escala atual. Quem chama tenta a escala seguinte. */
export class ErroNaoCabe extends Error {}

/** Folha A4 em desenho: guarda a posição vertical e a escala de todos os blocos. */
export class Folha {
  y = MARGEM;
  private secoes = 0;
  readonly tamanhoCampo: number;
  readonly passo: number;

  /** `fonte`: o nome devolvido por `registrarFontePdf` (Public Sans) ou a reserva (Helvetica). */
  constructor(readonly pdf: jsPDF, readonly k: number, readonly fonte: string = FONTE_RESERVA) {
    this.tamanhoCampo = 9 * k;
    this.passo = 4 * k;
  }

  quebrar(t: string, largura: number): string[] {
    return this.pdf.splitTextToSize(t, largura) as string[];
  }

  garantir(altura: number) {
    if (this.y + altura > LIMITE_CORPO) throw new ErroNaoCabe();
  }

  /** Borda firme e fina, como nas tabelas do RVC e dos formulários impressos. */
  caixa(x: number, y: number, w: number, h: number) {
    this.pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).rect(x, y, w, h);
  }

  /** Rótulo de campo: caixa-alta pequena em negrito escuro, como no RVC. */
  private rotulo(texto: string, x: number, y: number) {
    const { pdf, k } = this;
    pdf.setFont(this.fonte, 'bold');
    pdf.setFontSize(6.6 * k);
    pdf.setTextColor(...COR_TINTA);
    pdf.text(texto.toUpperCase(), x, y);
    pdf.setFont(this.fonte, 'normal');
  }

  /** Faixa de título: fundo azul-marca e texto em branco, como nas certidões on-line. */
  faixa(titulo: string) {
    const { pdf, k } = this;
    this.garantir(12 * k);
    pdf.setFillColor(...COR_MARCA);
    pdf.rect(MARGEM, this.y, LARG_UTIL, 9 * k, 'F');
    pdf.setFont(this.fonte, 'bold');
    pdf.setFontSize(11 * k);
    pdf.setTextColor(255, 255, 255);
    pdf.text(titulo, LARGURA / 2, this.y + 6 * k, { align: 'center' });
    pdf.setTextColor(...COR_TINTA);
    this.y += 11 * k;
  }

  /** Seção numerada, como nos atos da fiscalização. */
  secao(titulo: string) {
    const { pdf, k } = this;
    this.secoes += 1;
    this.garantir(12 * k);
    pdf.setFont(this.fonte, 'bold');
    pdf.setFontSize(8.5 * k);
    pdf.setTextColor(...COR_MARCA);
    pdf.text(`${this.secoes}. ${titulo.toUpperCase()}`, MARGEM, this.y + 4 * k);
    pdf.setTextColor(...COR_TINTA);
    this.y += 6 * k;
  }

  /** Campos em células com borda: rótulo pequeno em caixa-alta e valor embaixo. */
  tabela(itens: [string, string][], colunas: 2 | 4 = 2) {
    const { pdf, k, passo } = this;
    const w = LARG_UTIL / colunas;
    for (let i = 0; i < itens.length; i += colunas) {
      const linha = itens.slice(i, i + colunas);
      pdf.setFont(this.fonte, 'normal');
      pdf.setFontSize(this.tamanhoCampo);
      const partes = linha.map(([, valor]) => this.quebrar(valor || '—', w - 4));
      const h = 4.6 * k + Math.max(...partes.map((p) => p.length)) * passo + 1.2 * k;
      this.garantir(h);
      linha.forEach(([rotulo], c) => {
        const x = MARGEM + c * w;
        this.caixa(x, this.y, w, h);
        this.rotulo(rotulo, x + 2, this.y + 3.4 * k);
        pdf.setFontSize(this.tamanhoCampo);
        pdf.setTextColor(...COR_TINTA);
        pdf.text(partes[c], x + 2, this.y + 4.6 * k + passo);
      });
      this.y += h;
    }
    this.y += 2 * k;
  }

  /** Grade com cabeçalho e linhas, para listas como os trechos da obra. */
  grade(cabecalho: string[], linhas: string[][], proporcoes: number[]) {
    const { pdf, k } = this;
    const larguras = proporcoes.map((p) => (p / proporcoes.reduce((a, b) => a + b, 0)) * LARG_UTIL);
    const passoGrade = 3.6 * k;
    const xs = larguras.map((_, i) => MARGEM + larguras.slice(0, i).reduce((a, b) => a + b, 0));
    const medir = (celulas: string[], rotulo: boolean) => {
      pdf.setFont(this.fonte, rotulo ? 'bold' : 'normal');
      pdf.setFontSize(rotulo ? 6.8 * k : this.tamanhoCampo - 0.5 * k);
      const partes = celulas.map((t, i) => this.quebrar(t || '—', larguras[i] - 3));
      return { partes, h: Math.max(...partes.map((p) => p.length)) * passoGrade + 2.6 * k };
    };
    const desenhar = (celulas: string[], rotulo: boolean) => {
      const { partes, h } = medir(celulas, rotulo);
      const pagina = pdf.getNumberOfPages();
      this.garantir(h);
      // Numa folha que continua, a grade retoma com o cabeçalho das colunas.
      if (!rotulo && pdf.getNumberOfPages() !== pagina) {
        desenhar(cabecalho, true);
        medir(celulas, false);
      }
      celulas.forEach((_, i) => {
        this.caixa(xs[i], this.y, larguras[i], h);
        pdf.setTextColor(...COR_TINTA);
        pdf.text(partes[i], xs[i] + 1.5, this.y + 3 * k);
      });
      this.y += h;
    };
    // O cabeçalho nunca fica sozinho no pé da folha: precisa caber com a primeira linha.
    if (linhas.length) this.garantir(medir(cabecalho, true).h + medir(linhas[0], false).h);
    desenhar(cabecalho, true);
    linhas.forEach((linha) => desenhar(linha, false));
    this.y += 2 * k;
  }

  /** Texto longo dentro de uma caixa, com o rótulo no alto. `escala` reduz a fonte e as linhas. */
  bloco(rotulo: string, conteudo: string, escala = 1) {
    const { pdf, k } = this;
    const tamanho = this.tamanhoCampo * escala;
    const passo = 4 * k * escala;
    pdf.setFont(this.fonte, 'normal');
    pdf.setFontSize(tamanho);
    const partes = this.quebrar(conteudo, LARG_UTIL - 6);
    const h = 4.6 * k + partes.length * passo + 1.6 * k;
    this.garantir(h);
    this.caixa(MARGEM, this.y, LARG_UTIL, h);
    this.rotulo(rotulo, MARGEM + 2, this.y + 3.4 * k);
    pdf.setFontSize(tamanho);
    pdf.setTextColor(...COR_TINTA);
    pdf.text(partes, MARGEM + 3, this.y + 4.6 * k + passo);
    this.y += h + 2 * k;
  }

  /** Opções marcáveis com quadradinho: as escolhidas levam um X, como nos formulários. */
  marcaveis(titulo: string, opcoes: readonly string[], escolhidas: readonly string[], colunas: 1 | 2 | 3) {
    const { pdf, k } = this;
    const tamanho = colunas === 3 ? this.tamanhoCampo * 0.9 : this.tamanhoCampo;
    const linhas = Math.ceil(opcoes.length / colunas);
    const passoOpcao = 4.8 * k;
    const quadro = 3 * k;
    const h = 4.6 * k + linhas * passoOpcao + 1.6 * k;
    this.garantir(h);
    this.caixa(MARGEM, this.y, LARG_UTIL, h);
    this.rotulo(titulo, MARGEM + 2, this.y + 3.4 * k);
    const larg = LARG_UTIL / colunas;
    opcoes.forEach((opcao, i) => {
      const x = MARGEM + 3 + (i % colunas) * larg;
      const yo = this.y + 4.6 * k + Math.floor(i / colunas) * passoOpcao;
      const marcada = escolhidas.includes(opcao);
      pdf.setDrawColor(...COR_TINTA).setLineWidth(0.25).rect(x, yo, quadro, quadro);
      if (marcada) {
        pdf.setLineWidth(0.4);
        pdf.line(x + 0.5, yo + 0.5, x + quadro - 0.5, yo + quadro - 0.5);
        pdf.line(x + quadro - 0.5, yo + 0.5, x + 0.5, yo + quadro - 0.5);
      }
      pdf.setFont(this.fonte, marcada ? 'bold' : 'normal');
      pdf.setFontSize(tamanho);
      pdf.setTextColor(...COR_TINTA);
      pdf.text(opcao, x + quadro + 2, yo + quadro - 0.4 * k);
    });
    this.y += h + 2 * k;
  }

  /**
   * Área de assinatura digital: os documentos são baixados em PDF e assinados digitalmente,
   * então a caixa fica vazia para o certificado, com nome e descrição do signatário abaixo.
   */
  assinaturas(blocos: { nome: string; descricao: string }[]) {
    const { pdf, k } = this;
    const altura = 26 * k;
    this.garantir(altura + 6 * k);
    this.y += 4 * k;
    const w = LARG_UTIL / blocos.length;
    blocos.forEach((b, i) => {
      const x = MARGEM + i * w;
      this.caixa(x, this.y, w, altura);
      this.rotulo('Assinatura digital', x + 2, this.y + 3.4 * k);
      pdf.setFont(this.fonte, 'bold');
      pdf.setFontSize(8 * k);
      pdf.setTextColor(...COR_TINTA);
      pdf.text(b.nome, x + w / 2, this.y + altura - 5.5 * k, { align: 'center' });
      pdf.setFont(this.fonte, 'normal');
      pdf.setFontSize(6.8 * k);
      pdf.setTextColor(...COR_CINZA);
      pdf.text(this.quebrar(b.descricao, w - 6)[0] ?? '', x + w / 2, this.y + altura - 2 * k, { align: 'center' });
    });
    this.y += altura + 4 * k;
  }
}

/**
 * Folha que continua em outras: quando o bloco não cabe, abre outra A4 com brasão, órgão e o
 * título em continuação, em vez de falhar. Para relatórios de várias folhas (ficha da empresa).
 */
export class FolhaContinua extends Folha {
  constructor(pdf: jsPDF, k: number, fonte: string, private readonly logo: string | undefined, private readonly titulo: string) {
    super(pdf, k, fonte);
  }

  override garantir(altura: number) {
    if (this.y + altura <= LIMITE_CORPO) return;
    // Quem chamou já escolheu fonte, tamanho e cor (e mediu o texto com eles): a troca de folha os devolve.
    const { fontName, fontStyle } = this.pdf.getFont();
    const tamanho = this.pdf.getFontSize();
    const cor = this.pdf.getTextColor();
    this.pdf.addPage();
    this.y = MARGEM;
    topoCompacto(this, this.logo);
    this.pdf.setFont(this.fonte, 'bold');
    this.pdf.setFontSize(8 * this.k);
    this.pdf.setTextColor(...COR_MARCA);
    this.pdf.text(`${this.titulo} (continuação)`, MARGEM, this.y + 3);
    this.y += 6;
    this.pdf.setFont(fontName, fontStyle);
    this.pdf.setFontSize(tamanho);
    this.pdf.setTextColor(cor);
  }
}

/** Brasão pequeno e órgão no topo das folhas seguintes, como nos relatórios em tabela. */
export function topoCompacto(f: Folha, logo?: string) {
  const { pdf } = f;
  const h = 12;
  if (logo) {
    try {
      const { width, height } = pdf.getImageProperties(logo);
      pdf.addImage(logo, 'PNG', (LARGURA - h * (width / height)) / 2, f.y - 7, h * (width / height), h);
    } catch { /* sem brasão legível, segue sem ele */ }
  }
  f.y += h - 6;
  const orgao: [string, number, Cor, 'normal' | 'bold'][] = [
    ['PREFEITURA MUNICIPAL DE NITERÓI', 8.5, COR_TINTA, 'bold'],
    ['SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS', 6.8, COR_CINZA, 'normal'],
  ];
  for (const [t, tamanho, cor, estilo] of orgao) {
    pdf.setFont(f.fonte, estilo).setFontSize(tamanho).setTextColor(...cor);
    pdf.text(t, LARGURA / 2, f.y + 2.8, { align: 'center' });
    f.y += 3.4;
  }
  pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).line(MARGEM, f.y + 1.5, LARGURA - MARGEM, f.y + 1.5);
  f.y += 4;
  pdf.setTextColor(...COR_TINTA);
}

/** Cabeçalho oficial: brasão centralizado e o órgão em caixa-alta. */
export function cabecalhoOficial(f: Folha, logo?: string) {
  const { pdf, k } = f;
  const altura = 22 * k;
  if (logo) {
    const { width, height } = pdf.getImageProperties(logo);
    const largura = altura * (width / height);
    pdf.addImage(logo, 'PNG', (LARGURA - largura) / 2, f.y, largura, altura);
  }
  f.y += altura + 2 * k;
  const orgao: [string, number, Cor, 'normal' | 'bold'][] = [
    ['PREFEITURA MUNICIPAL DE NITERÓI', 9.5, COR_TINTA, 'bold'],
    ['SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS', 7.5, COR_CINZA, 'normal'],
    ['FISCALIZAÇÃO DE SERVIÇOS CONCEDIDOS', 7.5, COR_MARCA, 'bold'],
  ];
  for (const [t, tamanho, cor, estilo] of orgao) {
    pdf.setFont(f.fonte, estilo);
    pdf.setFontSize(tamanho * k);
    pdf.setTextColor(...cor);
    pdf.text(t, LARGURA / 2, f.y + 3.5 * k, { align: 'center' });
    f.y += 4.2 * k;
  }
  f.y += 3 * k;
  pdf.setTextColor(...COR_TINTA);
}

/**
 * Tarja e QR Code de verificação, sempre no fim da folha, acima do rodapé. `chamada` troca o texto
 * acima do endereço (ex.: documentos cujo arquivo também é conferido na página).
 */
export function verificacao(f: Folha, opcoes: { tarja: string; qr: string; endereco: string; informativo?: boolean; chamada?: string }) {
  const { pdf } = f;
  pdf.setFillColor(238, 246, 246);
  pdf.rect(MARGEM, BLOCO_Y, LARG_UTIL, 5, 'F');
  pdf.setFont(f.fonte, 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...COR_MARCA);
  pdf.text(f.quebrar(opcoes.tarja, LARG_UTIL - 4)[0], MARGEM + 2, BLOCO_Y + 3.4);
  f.caixa(MARGEM, BLOCO_Y + 6, 19, 19);
  pdf.addImage(opcoes.qr, 'PNG', MARGEM + 2, BLOCO_Y + 8, 15, 15);
  pdf.setFont(f.fonte, 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...COR_CINZA);
  const chamada = opcoes.chamada
    ?? (opcoes.informativo ? 'Consulte a situação atual da empresa em:' : 'Verifique a autenticidade e a situação atual em:');
  pdf.text(chamada, MARGEM + 22, BLOCO_Y + 9.5);
  pdf.setFont(f.fonte, 'bold');
  pdf.setTextColor(...COR_TINTA);
  pdf.text(opcoes.endereco, MARGEM + 22, BLOCO_Y + 13.5);
  pdf.setFont(f.fonte, 'normal');
  pdf.setTextColor(...COR_CINZA);
  pdf.text('Ou aponte a câmera para o QR Code.', MARGEM + 22, BLOCO_Y + 17.5);
}

/** Linhas de rodapé, centralizadas: uma por item, de cima para baixo, acima da margem. */
export function rodape(pdf: jsPDF, linhas: string | string[], fonte: string = FONTE_RESERVA) {
  const lista = typeof linhas === 'string' ? [linhas] : linhas;
  pdf.setFont(fonte, 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(...COR_CINZA);
  lista.forEach((texto, i) => {
    pdf.text(texto, LARGURA / 2, RODAPE_Y - 3.5 * (lista.length - 1 - i), { align: 'center' });
  });
}

/**
 * Roda a montagem em escalas decrescentes até caber numa folha. Se nenhuma escala couber,
 * falha em vez de emitir um documento com mais de uma folha.
 */
export async function emFolhaUnica<T>(
  escalas: readonly number[],
  montar: (k: number) => Promise<T>,
  mensagemFalha: string,
): Promise<T> {
  for (const k of escalas) {
    try {
      return await montar(k);
    } catch (erro) {
      if (!(erro instanceof ErroNaoCabe)) throw erro;
    }
  }
  throw new Error(mensagemFalha);
}

/** Escalas tentadas em ordem: a primeira em que tudo cabe numa folha vence. */
export const ESCALAS_FOLHA = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7] as const;
