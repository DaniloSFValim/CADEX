import type { jsPDF } from 'jspdf';
import { baixarArquivo, gerarCsv } from './exportar';
import { lerBrasao } from './brasao';
import { COR_CINZA, COR_GRADE, COR_MARCA, COR_TINTA } from './pdfFolha';
import { fonteDoDocumento, type OpcaoFonte } from './pdfFonte';

/**
 * Relatório exportável: o mesmo conteúdo sai em PDF (para anexar ao SEI)
 * ou em planilha (.csv que abre no Excel).
 */
export interface Relatorio {
  titulo: string;
  /** Linhas de contexto: filtros aplicados, agrupamento. */
  filtros: string[];
  colunas: string[];
  grupos: GrupoRelatorio[];
  /** Nome do arquivo, sem extensão. */
  arquivo: string;
}

export interface GrupoRelatorio {
  /** Vazio quando não há agrupamento. */
  titulo: string;
  linhas: string[][];
}

/**
 * Agrupa itens pela chave (um item pode cair em mais de um grupo, ex.:
 * terceirizada com dois contratantes). Grupos em ordem alfabética, com os
 * de rótulo "sem ..." por último; itens mantêm a ordem recebida.
 */
export function agrupar<T>(itens: T[], chaves: (item: T) => string[]): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of itens) {
    for (const k of chaves(item)) mapa.set(k, [...(mapa.get(k) ?? []), item]);
  }
  const semGrupo = (k: string) => (/^(sem|nenhum)/i.test(k) ? 1 : 0);
  return new Map([...mapa.entries()].sort(([a], [b]) => semGrupo(a) - semGrupo(b) || a.localeCompare(b, 'pt-BR')));
}

export const totalLinhas = (r: Relatorio) => r.grupos.reduce((s, g) => s + g.linhas.length, 0);

/** Planilha: com agrupamento, o grupo vira a primeira coluna. */
export function relatorioCsv(r: Relatorio): string {
  const agrupado = r.grupos.some((g) => g.titulo);
  return gerarCsv(
    agrupado ? ['Grupo', ...r.colunas] : r.colunas,
    r.grupos.flatMap((g) => g.linhas.map((l) => (agrupado ? [g.titulo, ...l] : l))),
  );
}

const dataHora = (d: Date) =>
  `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

const sufixoData = (d: Date) => d.toISOString().slice(0, 10);

export function baixarCsv(r: Relatorio, agora = new Date()) {
  baixarArquivo(`${r.arquivo}-${sufixoData(agora)}.csv`, relatorioCsv(r));
}

// Cores da identidade (tailwind.config.js), as mesmas dos documentos oficiais (pdfFolha).
const COR = {
  marca: COR_MARCA,                                    // marca-700
  tinta: COR_TINTA,                                    // tinta-900
  cinza: COR_CINZA,                                    // tinta-500
  grade: COR_GRADE,                                    // bordas firmes, como no RVC
  grupo: [238, 246, 246] as [number, number, number],   // marca-50
};

/** Brasão e órgão no topo de cada folha, como no RVC. Devolve onde o conteúdo pode começar. */
function topoOficial(doc: jsPDF, fonte: string, logo: string | undefined, margem: number): number {
  const largura = doc.internal.pageSize.getWidth();
  let y = 8;
  const h = 12;
  if (logo) {
    try {
      const { width, height } = doc.getImageProperties(logo);
      doc.addImage(logo, 'PNG', (largura - h * (width / height)) / 2, y, h * (width / height), h);
    } catch { /* sem brasão legível, segue sem ele */ }
  }
  y += h + 1;
  const orgao: [string, number, [number, number, number], 'normal' | 'bold'][] = [
    ['PREFEITURA MUNICIPAL DE NITERÓI', 8.5, COR.tinta, 'bold'],
    ['SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS', 6.8, COR.cinza, 'normal'],
  ];
  for (const [t, tam, cor, est] of orgao) {
    doc.setFont(fonte, est).setFontSize(tam).setTextColor(...cor);
    doc.text(t, largura / 2, y + 2.8, { align: 'center' });
    y += 3.4;
  }
  doc.setDrawColor(...COR.grade).setLineWidth(0.25).line(margem, y + 1.5, largura - margem, y + 1.5);
  return y + 4;
}

/**
 * PDF em A4 (paisagem a partir de 7 colunas), na família visual dos documentos oficiais:
 * brasão e órgão no topo de todas as folhas, título na faixa petróleo, filtros, tabela com
 * bordas e os grupos, total e "Página X de Y", em Public Sans (Helvetica se a fonte falhar).
 * As bibliotecas só são carregadas aqui, na hora de exportar.
 */
export async function gerarPdf(
  r: Relatorio, emitidoPor: string, agora = new Date(), logo?: string, opcaoFonte: OpcaoFonte = 'cadex',
): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const paisagem = r.colunas.length >= 7;
  const doc = new jsPDF({ orientation: paisagem ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const fonte = await fonteDoDocumento(doc, opcaoFonte);
  const largura = doc.internal.pageSize.getWidth();
  const margem = 14;

  doc.setProperties({ title: r.titulo, subject: 'CADEX', creator: 'CADEX - SECONSER Niterói' });

  // Cabeçalho da primeira folha: brasão e órgão, sistema e o título na faixa petróleo.
  let y = topoOficial(doc, fonte, logo, margem);
  doc.setFont(fonte, 'bold').setFontSize(8).setTextColor(...COR.marca);
  doc.text('CADEX · Cadastro de Executores', margem, y + 3);
  y += 5;
  doc.setFont(fonte, 'bold').setFontSize(11);
  const titulo = doc.splitTextToSize(r.titulo, largura - 2 * margem - 4) as string[];
  const hTitulo = 4 + titulo.length * 4.8;
  doc.setFillColor(...COR.marca).rect(margem, y, largura - 2 * margem, hTitulo, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(titulo, largura / 2, y + 5.6, { align: 'center' });
  y += hTitulo + 4;

  doc.setFont(fonte, 'normal').setFontSize(8.5).setTextColor(...COR.cinza);
  const total = totalLinhas(r);
  const linhasContexto = [
    ...r.filtros,
    `${total} ${total === 1 ? 'registro' : 'registros'}. Emitido em ${dataHora(agora)} por ${emitidoPor}.`,
  ];
  for (const linha of linhasContexto) {
    const partes = doc.splitTextToSize(linha, largura - 2 * margem) as string[];
    doc.text(partes, margem, y);
    y += partes.length * 4;
  }

  // Corpo: um bloco por grupo, com a linha do grupo em destaque.
  const agrupado = r.grupos.some((g) => g.titulo);
  const corpo = r.grupos.flatMap((g) => [
    ...(agrupado ? [[{
      content: `${g.titulo} (${g.linhas.length})`,
      colSpan: r.colunas.length,
      styles: { fillColor: COR.grupo, textColor: COR.marca, fontStyle: 'bold' as const },
    }]] : []),
    ...g.linhas,
  ]);

  // Nas folhas seguintes, o mesmo topo (brasão e órgão) e o título em uma linha.
  const topoSeguintes = 38;
  autoTable(doc, {
    head: [r.colunas],
    body: corpo.length ? corpo : [[{ content: 'Nenhum registro com esses filtros.', colSpan: r.colunas.length }]],
    startY: y + 1,
    margin: { left: margem, right: margem, top: topoSeguintes, bottom: 16 },
    theme: 'grid',
    styles: {
      font: fonte, fontSize: paisagem ? 7.5 : 8.5, cellPadding: 1.6, textColor: COR.tinta, overflow: 'linebreak', valign: 'top',
      lineColor: COR.grade, lineWidth: 0.2,
    },
    headStyles: { fillColor: COR.marca, textColor: [255, 255, 255], fontStyle: 'bold' },
    bodyStyles: { fillColor: [255, 255, 255] },
    rowPageBreak: 'avoid',
    didDrawPage: () => {
      if (doc.getNumberOfPages() > 1) {
        const yt = topoOficial(doc, fonte, logo, margem);
        doc.setFont(fonte, 'bold').setFontSize(8).setTextColor(...COR.marca);
        doc.text(`${r.titulo} (continuação)`, margem, yt + 3, { maxWidth: largura - 2 * margem });
      }
    },
  });

  // Rodapé com numeração (depois de saber o total de páginas).
  const paginas = doc.getNumberOfPages();
  const altura = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setFont(fonte, 'normal').setFontSize(7.5).setTextColor(...COR.cinza);
    doc.text('Dados do cadastro no momento da emissão.', margem, altura - 8);
    doc.text(`Página ${p} de ${paginas}`, largura - margem, altura - 8, { align: 'right' });
  }
  return doc.output('blob');
}

export async function baixarPdf(r: Relatorio, emitidoPor: string, agora = new Date()) {
  const blob = await gerarPdf(r, emitidoPor, agora, await lerBrasao());
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${r.arquivo}-${sufixoData(agora)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Célula de tabela Markdown: sem quebra de linha e com barras escapadas. */
const celulaMd = (v: string) => v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** O mesmo relatório em Markdown: título, linhas de contexto, uma tabela por grupo e o total. */
export function relatorioMarkdown(r: Relatorio, emitidoPor: string, agora = new Date()): string {
  const partes: string[] = [`# ${r.titulo}`, '', `Emitido em ${dataHora(agora)} por ${emitidoPor}.`, ''];
  for (const f of r.filtros) partes.push(`- ${f}`);
  if (r.filtros.length) partes.push('');
  const total = totalLinhas(r);
  for (const g of r.grupos) {
    if (g.titulo) partes.push(`## ${g.titulo}`, '');
    if (g.linhas.length === 0) continue;
    partes.push(`| ${r.colunas.map(celulaMd).join(' | ')} |`);
    partes.push(`| ${r.colunas.map(() => '---').join(' | ')} |`);
    for (const l of g.linhas) partes.push(`| ${l.map(celulaMd).join(' | ')} |`);
    partes.push('');
  }
  partes.push(`${total} ${total === 1 ? 'registro' : 'registros'}.`, '');
  return partes.join('\n');
}

export function baixarMarkdown(r: Relatorio, emitidoPor: string, agora = new Date()) {
  baixarArquivo(`${r.arquivo}-${sufixoData(agora)}.md`, relatorioMarkdown(r, emitidoPor, agora), 'text/markdown;charset=utf-8');
}
