import type { jsPDF } from 'jspdf';
import type { VistoriaIa } from './vistoriaIa';
import { CONFORMIDADE_LABEL, ordenarPrioridades, ordenarInconsistencias } from './vistoriaIa';
import { COR_TINTA, COR_CINZA } from './pdfFolha';
import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Relatório de Vistoria de Campo (RVC) no modelo Word da SECONSER:
// pág. 1 = logo, quadro de identificação e grade de fotos 2×3;
// depois DESPACHO com assinatura; a análise da IA vai como anexo.
// As fotos são recortadas para preencher a célula (nunca no tamanho original).
// ---------------------------------------------------------------------

const M = 15;
const W = 210;
const UTIL = W - 2 * M;
const LIMITE = 272; // fim do corpo, acima do rodapé
const FOTOS_POR_PAGINA = 6;
const PRETO: [number, number, number] = [0, 0, 0];
const FIO: [number, number, number] = [90, 90, 90];
const FUNDO: [number, number, number] = [238, 238, 238];
const FUSO = 'America/Sao_Paulo';
export const RODAPE_SECONSER = [
  'Avenida Visconde do Rio Branco, 11 – Ponta D’Areia – Niterói – RJ – CEP: 24020-000.',
  'E-mail: seconser@seconser.niteroi.rj.gov.br – Tel.: (21) 4040-1650',
  'http://seconser.niteroi.rj.gov.br',
];

export function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO });
}
/** "Terça-Feira", como no modelo. */
export function diaSemana(iso: string): string {
  const d = new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'long' });
  return d.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('-');
}
/** "10 de novembro de 2026". */
export function dataExtenso(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, day: 'numeric', month: 'long', year: 'numeric' });
}
/** Fotos em grupos de seis (uma folha cada). */
export function paginarFotos<T>(fotos: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < fotos.length; i += FOTOS_POR_PAGINA) out.push(fotos.slice(i, i + FOTOS_POR_PAGINA));
  return out;
}
/** Recorte centralizado da imagem (sw×sh) para a proporção da célula (cw×ch): preenche sem distorcer. */
export function recorteCobrir(sw: number, sh: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  const alvo = cw / ch;
  if (sw / sh > alvo) { const w = sh * alvo; return { x: (sw - w) / 2, y: 0, w, h: sh }; }
  const h = sw / alvo;
  return { x: 0, y: (sh - h) / 2, w: sw, h };
}

/** Recorta a foto no navegador para a proporção da célula. Sem canvas (testes), devolve a original. */
async function encaixarFoto(src: string, cw: number, ch: number): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return src;
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src;
  });
  if (!img || !img.naturalWidth) return src;
  const r = recorteCobrir(img.naturalWidth, img.naturalHeight, cw, ch);
  const escala = Math.min(1, 1600 / r.w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(r.w * escala); canvas.height = Math.round(r.h * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function formatoImagem(src: string): string {
  const m = /^data:image\/(png|jpe?g|webp)/i.exec(src);
  return m ? (m[1].toLowerCase().startsWith('jp') ? 'JPEG' : m[1].toUpperCase()) : 'JPEG';
}

function cabecalho(pdf: jsPDF, logo?: string) {
  if (logo) pdf.addImage(logo, 'PNG', (W - 66) / 2, 8, 66, 20);
  else {
    pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...PRETO);
    pdf.text('Prefeitura de Niterói  |  SECONSER', W / 2, 20, { align: 'center' });
  }
}

function rodape(pdf: jsPDF) {
  pdf.setDrawColor(...PRETO).setLineWidth(0.3).line(M - 1, 278, W - M + 1, 278);
  pdf.setFont('times', 'normal').setFontSize(8.5).setTextColor(...COR_TINTA);
  RODAPE_SECONSER.forEach((t, i) => pdf.text(t, W / 2, 282 + i * 3.6, { align: 'center' }));
}

/** Texto numa célula: reduz a fonte até caber numa linha. */
function celula(pdf: jsPDF, x: number, y: number, w: number, h: number, texto: string, o: { negrito?: boolean; tam?: number; alinhar?: 'left' | 'center'; fundo?: boolean } = {}) {
  if (o.fundo) { pdf.setFillColor(...FUNDO); pdf.rect(x, y, w, h, 'F'); }
  pdf.setDrawColor(...FIO).setLineWidth(0.25).rect(x, y, w, h);
  if (!texto) return;
  pdf.setFont('helvetica', o.negrito ? 'bold' : 'normal').setTextColor(...PRETO);
  let tam = o.tam ?? 9.5;
  pdf.setFontSize(tam);
  while (tam > 5.5 && pdf.getTextWidth(texto) > w - 3) { tam -= 0.25; pdf.setFontSize(tam); }
  const ty = y + h / 2 + tam * 0.35 * 0.3528 * 1.0;
  if (o.alinhar === 'center') pdf.text(texto, x + w / 2, ty, { align: 'center' });
  else pdf.text(texto, x + 1.8, ty);
}

const ou = (t: string | null | undefined) => (t && t.trim() ? t.trim() : '-');

/** Quadro de identificação; devolve o y abaixo dele. */
function quadro(pdf: jsPDF, v: VistoriaIa, totalFotos: number, y0: number): number {
  const xr = 135; const lr = 27; const vr = W - M - xr - lr; // rótulo e valor à direita
  const esq = xr - M; const h = 7.4;
  const rotE = 26; // largura dos rótulos à esquerda
  const coord = v.latitude !== null && v.longitude !== null ? `${v.latitude.toFixed(6)}, ${v.longitude.toFixed(6)}` : '-';
  const dir: [string, string][] = [
    ['Relatório n°', v.numero !== null ? String(v.numero) : '-'], ['Data do relatório', dataCurta(v.criado_em)],
    ['Dia da semana', diaSemana(v.criado_em)], ['Processo', ou(v.processo_sei)],
    ['Prazo decorrido', ou(v.prazo_decorrido)], ['Prazo a vencer', ou(v.prazo_a_vencer)], ['Coordenadas', coord],
  ];
  dir.forEach(([r, val], i) => {
    celula(pdf, xr, y0 + i * h, lr, h, r, { negrito: true, tam: 9 });
    celula(pdf, xr + lr, y0 + i * h, vr, h, val, { negrito: i < 2, alinhar: 'center', tam: i === 3 || i === 6 ? 8 : 9.5 });
  });
  celula(pdf, M, y0, esq, h * 3, 'Subsecretaria de Serviços Concedidos', { negrito: true, tam: 15, alinhar: 'center' });
  celula(pdf, M, y0 + h * 3, esq, h, 'Relatório de Vistoria de Campo (RVC)', { negrito: true, tam: 11, alinhar: 'center' });
  let y = y0 + h * 4;
  celula(pdf, M, y, rotE, h, 'Demanda', { negrito: true }); celula(pdf, M + rotE, y, esq - rotE, h, ou(v.demanda), { negrito: true });
  y += h;
  celula(pdf, M, y, rotE, h, 'Local', { negrito: true }); celula(pdf, M + rotE, y, esq - rotE, h, ou(v.local), {});
  y += h;
  const wd = 44; const wr = 19;
  celula(pdf, M, y, rotE, h, 'Demandante', { negrito: true });
  celula(pdf, M + rotE, y, wd, h, ou(v.demandante));
  celula(pdf, M + rotE + wd, y, wr, h, 'Resp. Téc.', { negrito: true });
  celula(pdf, M + rotE + wd + wr, y, esq - rotE - wd - wr, h, ou(v.resp_nome), { alinhar: 'center' });
  y += h;
  celula(pdf, M, y, UTIL, h, `Fotos (${String(totalFotos).padStart(2, '0')})`, { negrito: true, alinhar: 'center', fundo: true });
  return y + h;
}

/** Grade 2×3: cada foto preenche sua célula, com margem interna. */
/** Legenda numerada da foto ("Foto 3 – Vista geral"), cortada para caber em uma linha da célula. */
export function textoLegenda(n: number, legenda: string | undefined): string {
  const l = (legenda ?? '').trim();
  return l ? `Foto ${n} – ${l}` : `Foto ${n}`;
}

/** Grade 2×3: cada foto preenche sua célula, com margem interna e legenda abaixo. */
async function gradeFotos(pdf: jsPDF, fotos: string[], legendas: string[], primeira: number, y0: number) {
  const linhas = 3; const cw = UTIL / 2; const ch = (LIMITE - y0) / linhas; const pad = 4; const hLeg = 6;
  for (let i = 0; i < linhas * 2; i++) {
    const x = M + (i % 2) * cw; const y = y0 + Math.floor(i / 2) * ch;
    pdf.setDrawColor(...PRETO).setLineWidth(0.25).rect(x, y, cw, ch);
    const foto = fotos[i];
    if (!foto) continue;
    const iw = cw - 2 * pad; const ih = ch - 2 * pad - hLeg;
    const recortada = await encaixarFoto(foto, iw, ih);
    pdf.addImage(recortada, formatoImagem(recortada), x + pad, y + pad, iw, ih);
    pdf.setDrawColor(...COR_CINZA).setLineWidth(0.2).rect(x + pad, y + pad, iw, ih);
    pdf.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...PRETO);
    const [linha] = pdf.splitTextToSize(textoLegenda(primeira + i + 1, legendas[i]), iw) as string[];
    pdf.text(linha ?? '', x + cw / 2, y + pad + ih + 4.2, { align: 'center' });
  }
}

function despacho(pdf: jsPDF, v: VistoriaIa, logo?: string) {
  pdf.addPage(); cabecalho(pdf, logo);
  pdf.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...PRETO);
  const titulo = 'DESPACHO'; const tw = pdf.getTextWidth(titulo);
  pdf.text(titulo, W / 2, 44, { align: 'center' });
  pdf.setLineWidth(0.4).line(W / 2 - tw / 2, 45.2, W / 2 + tw / 2, 45.2);
  pdf.setFont('helvetica', 'normal').setFontSize(11.5);
  let y = 56;
  const passo = 6;
  const corpo = ou(v.parecer_fiscal) === '-' ? v.descricao : v.parecer_fiscal;
  const garantir = (h: number) => { if (y + h > LIMITE) { pdf.addPage(); cabecalho(pdf, logo); pdf.setFont('helvetica', 'normal').setFontSize(11.5).setTextColor(...PRETO); y = 40; } };
  for (const par of corpo.trim().split(/\n+/)) {
    for (const l of pdf.splitTextToSize(par, UTIL) as string[]) { garantir(passo); pdf.text(l, M, y); y += passo; }
    y += 2;
  }
  y += 6; garantir(passo); pdf.text('Atenciosamente,', M, y);
  y += 14; garantir(passo); pdf.text(`Niterói, ${dataExtenso(v.criado_em)}`, W - M, y, { align: 'right' });
  y += 16; garantir(18);
  pdf.setFont('helvetica', 'bold').text(ou(v.resp_nome), W / 2, y, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  if (v.resp_cargo.trim()) { y += 5.5; pdf.text(v.resp_cargo.trim(), W / 2, y, { align: 'center' }); }
  if (v.resp_matricula.trim()) { y += 5.5; pdf.text(`Mat.: ${v.resp_matricula.trim()}`, W / 2, y, { align: 'center' }); }
}

async function anexoIa(pdf: jsPDF, v: VistoriaIa, logo?: string) {
  const r = v.relatorio;
  if (v.status !== 'concluida' || !r) return;
  const { autoTable } = await import('jspdf-autotable');
  pdf.addPage(); cabecalho(pdf, logo);
  pdf.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...PRETO);
  pdf.text('ANEXO – ANÁLISE ASSISTIDA POR IA', W / 2, 40, { align: 'center' });
  pdf.setFont('helvetica', 'italic').setFontSize(8.5).setTextColor(...COR_CINZA);
  pdf.text('Apoio técnico à fiscalização. Não é ato oficial e depende de verificação e decisão humana.', W / 2, 45, { align: 'center' });
  const linhas: string[][] = [['Conformidade', CONFORMIDADE_LABEL[r.conformidade]], ['Resumo', r.resumo]];
  for (const i of ordenarInconsistencias(r.inconsistencias)) linhas.push([`Inconsistência (${i.gravidade})`, `${i.titulo}\nEvidência: ${i.evidencia}\nReferência sugerida (conferir): ${i.referencia}`]);
  for (const p of ordenarPrioridades(r.prioridades)) linhas.push([`Prioridade ${p.prioridade}`, `${p.acao}\nPrazo sugerido: ${p.prazo_sugerido}\n${p.justificativa}`]);
  linhas.push(['Limitações', r.limitacoes]);
  if (v.modelo) linhas.push(['Modelo', v.modelo]);
  autoTable(pdf, {
    startY: 50, margin: { top: 36, bottom: 30, left: M, right: M }, body: linhas, theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.4, overflow: 'linebreak', textColor: PRETO, lineColor: FIO, lineWidth: 0.25 },
    columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold', fillColor: FUNDO } },
    didDrawPage: (d) => { if (d.pageNumber > 1) cabecalho(pdf, logo); },
  });
}

export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], logo?: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  cabecalho(pdf, logo);
  const paginas = paginarFotos(fotos);
  const yFotos = quadro(pdf, v, fotos.length, 36) + 4;
  const legendas = v.legendas ?? [];
  const grupoLeg = (n: number) => legendas.slice(n * FOTOS_POR_PAGINA, (n + 1) * FOTOS_POR_PAGINA);
  await gradeFotos(pdf, paginas[0] ?? [], grupoLeg(0), 0, yFotos);
  for (let n = 1; n < paginas.length; n++) {
    pdf.addPage(); cabecalho(pdf, logo);
    celula(pdf, M, 36, UTIL, 7.4, 'Fotos (continuação)', { negrito: true, alinhar: 'center', fundo: true });
    await gradeFotos(pdf, paginas[n], grupoLeg(n), n * FOTOS_POR_PAGINA, 47.4);
  }
  despacho(pdf, v, logo);
  await anexoIa(pdf, v, logo);
  const total = pdf.getNumberOfPages();
  for (let n = 1; n <= total; n++) { pdf.setPage(n); rodape(pdf); }
  return pdf.output('blob');
}

async function lerComoDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('Falha ao ler imagem.')); r.readAsDataURL(blob);
  });
}

/** Logo horizontal "Prefeitura de Niterói | SECONSER" usado no cabeçalho do RVC. */
async function lerLogo(): Promise<string | undefined> {
  try {
    const r = await fetch('/logo-prefeitura-seconser.png');
    return r.ok ? await lerComoDataUrl(await r.blob()) : undefined;
  } catch { return undefined; }
}

export function nomeArquivoRvc(v: VistoriaIa): string {
  const proc = v.processo_sei.trim().replace(/[^A-Za-z0-9-]+/g, '_');
  return `RVC-${v.numero ?? v.id.slice(0, 8)}${proc ? `-${proc}` : ''}.pdf`;
}

export async function baixarVistoriaPdf(v: VistoriaIa): Promise<void> {
  const fotos: string[] = [];
  for (const caminho of v.fotos) {
    const { data, error } = await supabase.storage.from('vistorias').download(caminho);
    if (error || !data) throw new Error('Não foi possível carregar todas as fotos. O PDF não foi gerado.');
    fotos.push(await lerComoDataUrl(data));
  }
  const blob = await gerarVistoriaPdf(v, fotos, await lerLogo());
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = nomeArquivoRvc(v); a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
