import type { jsPDF } from 'jspdf';
import type { VistoriaIa } from './vistoriaIa';
import { COR_CINZA, COR_FIO, COR_MARCA, COR_TINTA, MARGEM } from './pdfFolha';
import { lerBrasao } from './brasao';
import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Relatório fotográfico de vistoria de campo (RVC).
// Todas as folhas são A4 retrato e, por último, sempre há uma folha de informações
// complementares. Cabeçalho igual ao modelo SECONSER
// em todas as folhas. Sem página de despacho. O rodapé de cada folha traz
// o hash de autenticação (SHA-256 do conteúdo), como nos demais documentos.
// As fotos NUNCA são recortadas: cada uma aparece inteira, sem distorção, centralizada
// no seu quadro. Fotos em pé e deitadas são reorganizadas automaticamente em linhas de
// até 2 (pares em pé, pares deitadas, linha mista ou foto sozinha) para usar o menor
// número de folhas, independentemente da ordem de envio.
// ---------------------------------------------------------------------

const M = MARGEM;
const FUSO = 'America/Sao_Paulo';
/** Fundo dos rótulos: o mesmo tom da tarja de verificação dos documentos oficiais. */
const FUNDO: [number, number, number] = [238, 246, 246];

/** Todas as folhas do relatório são A4 retrato. */
export type Orientacao = 'retrato';
/** Uma linha da folha: índices originais das fotos (na ordem de exibição) e altura em mm. */
export interface LinhaFotos { itens: number[]; altura: number }
/** `inicio`/`fotos` referem-se à numeração final ("Foto N"), já reorganizada. */
export interface FolhaFotos { orientacao: Orientacao; inicio: number; fotos: number; linhas: LinhaFotos[] }
export interface AreaFotos { largura: number; altura: number }
/** Proporção padrão quando não é possível ler as dimensões da imagem (foto deitada 4:3). */
export const PROPORCAO_PADRAO = 4 / 3;
const PAD = 2.5;
const H_LEG = 5;
/** Quanto uma linha pode encolher para caber mais fotos na mesma folha. */
const COMPRESSAO = 0.7;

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

/** Em pé: proporção (largura/altura) abaixo de 0,9. Quadradas e deitadas contam como deitadas. */
export const emPe = (r: number) => r < 0.9;

/**
 * Forma as linhas sem depender da ordem de envio: pares de fotos em pé, pares de deitadas
 * e, com as sobras, uma linha mista (em pé + deitada) ou uma foto sozinha.
 */
export function formarLinhas(proporcoes: number[]): number[][] {
  const pe: number[] = []; const deit: number[] = [];
  proporcoes.forEach((r, i) => (emPe(r) ? pe : deit).push(i));
  const linhas: number[][] = [];
  for (let i = 0; i + 1 < pe.length; i += 2) linhas.push([pe[i], pe[i + 1]]);
  for (let i = 0; i + 1 < deit.length; i += 2) linhas.push([deit[i], deit[i + 1]]);
  const sobraPe = pe.length % 2 ? pe[pe.length - 1] : undefined;
  const sobraDeit = deit.length % 2 ? deit[deit.length - 1] : undefined;
  if (sobraPe !== undefined && sobraDeit !== undefined) linhas.push([sobraPe, sobraDeit].sort((a, b) => a - b));
  else if (sobraPe !== undefined) linhas.push([sobraPe]);
  else if (sobraDeit !== undefined) linhas.push([sobraDeit]);
  return linhas;
}

/**
 * Altura natural da linha: as fotos ocupam a largura útil, limitada para caber ao menos 2 linhas
 * por folha. Uma foto sozinha fica do tamanho que teria num par, centralizada (não estoura a folha).
 */
export function alturaLinha(itens: number[], proporcoes: number[], area: AreaFotos): number {
  const soma = itens.length === 1 ? 2 * proporcoes[itens[0]] : itens.reduce((t, i) => t + proporcoes[i], 0);
  const max = area.altura / 2 - 2 * PAD - H_LEG;
  return Math.min(max, (area.largura - 4 * PAD) / soma) + 2 * PAD + H_LEG;
}
const minimaLinha = (h: number) => 2 * PAD + H_LEG + (h - 2 * PAD - H_LEG) * COMPRESSAO;

/**
 * Distribui as fotos em folhas A4 retrato, misturando fotos em pé e deitadas.
 * Empacota as linhas (maiores primeiro) no menor número de folhas; em cada folha, as linhas
 * crescem até a altura natural, sem quadros vazios esticados. Sem fotos: nenhuma folha de fotos.
 */
export function paginarFotos(proporcoes: number[], area: AreaFotos): FolhaFotos[] {
  const linhas = formarLinhas(proporcoes).map((itens) => ({ itens, nat: alturaLinha(itens, proporcoes, area) }));
  linhas.sort((a, b) => b.nat - a.nat || a.itens[0] - b.itens[0]);
  const grupos: { linhas: typeof linhas; usado: number }[] = [];
  for (const l of linhas) {
    const min = minimaLinha(l.nat);
    const g = grupos.find((x) => x.usado + min <= area.altura + 1e-6);
    if (g) { g.linhas.push(l); g.usado += min; } else grupos.push({ linhas: [l], usado: min });
  }
  let numero = 0;
  return grupos.map((g) => {
    g.linhas.sort((a, b) => a.itens[0] - b.itens[0]);
    const mins = g.linhas.map((l) => minimaLinha(l.nat));
    const folga = area.altura - mins.reduce((t, h) => t + h, 0);
    const falta = g.linhas.reduce((t, l, i) => t + (l.nat - mins[i]), 0);
    const cresce = falta > 0 ? Math.min(1, folga / falta) : 0;
    const alturas = g.linhas.map((l, i) => mins[i] + (l.nat - mins[i]) * cresce);
    const fotos = g.linhas.reduce((t, l) => t + l.itens.length, 0);
    const folha: FolhaFotos = { orientacao: 'retrato', inicio: numero, fotos, linhas: g.linhas.map((l, i) => ({ itens: l.itens, altura: alturas[i] })) };
    numero += fotos;
    return folha;
  });
}

/** "2 folhas de fotos + informações complementares (3 folhas)". */
export function resumoFolhas(folhas: FolhaFotos[]): string {
  const n = folhas.length;
  const fotos = n ? `${n} folha${n > 1 ? 's' : ''} de fotos + ` : '';
  return `${fotos}informações complementares (${n + 1} folha${n + 1 > 1 ? 's' : ''}, retrato)`;
}

/** Encaixe "contain": a imagem (sw×sh) inteira dentro da célula (cw×ch), centralizada, sem recorte nem distorção. */
export function encaixeConter(sw: number, sh: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  const e = Math.min(cw / sw, ch / sh);
  const w = sw * e; const h = sh * e;
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
}

/** Legenda numerada da foto ("Foto 3 – Vista geral"). */
export function textoLegenda(n: number, legenda: string | undefined): string {
  const l = (legenda ?? '').trim();
  return l ? `Foto ${n} – ${l}` : `Foto ${n}`;
}

const ou = (t: string | null | undefined) => (t && String(t).trim() ? String(t).trim() : '-');

/** Conteúdo autenticado: identificação, fatos, fotos (caminhos) e legendas, em ordem fixa. */
export function conteudoAutenticado(v: VistoriaIa): string {
  return JSON.stringify([
    v.id, v.numero, v.criado_em, v.tipo, v.licenca_id, v.local, v.descricao, v.processo_sei, v.demanda, v.demandante,
    v.empresa_nome, v.resp_nome, v.resp_cargo, v.resp_matricula, v.prazo_decorrido, v.prazo_a_vencer,
    v.latitude, v.longitude, v.fotos, v.legendas,
  ]);
}

/** SHA-256 hexadecimal do conteúdo do relatório. */
export async function hashRelatorio(v: VistoriaIa): Promise<string> {
  const bytes = new TextEncoder().encode(conteudoAutenticado(v));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "A1B2 C3D4 …" para leitura humana. */
export function hashLegivel(hex: string): string {
  return hex.toUpperCase().match(/.{1,4}/g)?.join(' ') ?? hex;
}

/** Reduz a foto (no máximo 1600 px no lado maior) para o PDF não ficar pesado. Nunca recorta. */
async function reduzirFoto(src: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return src;
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src;
  });
  if (!img || !img.naturalWidth) return src;
  const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  if (escala === 1 && /^data:image\/jpe?g/i.test(src)) return src;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * escala); canvas.height = Math.round(img.naturalHeight * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Largura/altura de cada foto, lidas do próprio arquivo. */
function lerProporcoes(pdf: jsPDF, fotos: string[]): number[] {
  return fotos.map((f) => {
    try { const { width, height } = pdf.getImageProperties(f); return width > 0 && height > 0 ? width / height : PROPORCAO_PADRAO; }
    catch { return PROPORCAO_PADRAO; }
  });
}

function formatoImagem(src: string): string {
  const m = /^data:image\/(png|jpe?g|webp)/i.exec(src);
  return m ? (m[1].toLowerCase().startsWith('jp') ? 'JPEG' : m[1].toUpperCase()) : 'JPEG';
}

const larg = (pdf: jsPDF) => pdf.internal.pageSize.getWidth();
const alt = (pdf: jsPDF) => pdf.internal.pageSize.getHeight();

type Alinh = 'left' | 'center';
/** Célula com borda e texto encolhido para caber em uma linha (ou duas, se `duas`). */
function celula(pdf: jsPDF, x: number, y: number, w: number, h: number, texto: string,
  o: { negrito?: boolean; fundo?: boolean; marca?: boolean; tam?: number; alinh?: Alinh; duas?: boolean } = {}) {
  if (o.marca) pdf.setFillColor(...COR_MARCA).rect(x, y, w, h, 'F');
  else if (o.fundo) pdf.setFillColor(...FUNDO).rect(x, y, w, h, 'F');
  pdf.setDrawColor(...COR_FIO).setLineWidth(0.3).rect(x, y, w, h);
  pdf.setFont('helvetica', o.negrito ? 'bold' : 'normal');
  if (o.marca) pdf.setTextColor(255, 255, 255); else if (o.fundo) pdf.setTextColor(...COR_MARCA); else pdf.setTextColor(...COR_TINTA);
  let tam = o.tam ?? 8; pdf.setFontSize(tam);
  const cabe = () => o.duas ? (pdf.splitTextToSize(texto, w - 2) as string[]).length <= 2 : pdf.getTextWidth(texto) <= w - 2;
  while (tam > 5 && !cabe()) { tam -= 0.25; pdf.setFontSize(tam); }
  const linhas = o.duas ? (pdf.splitTextToSize(texto, w - 2) as string[]).slice(0, 2) : [texto];
  const lh = tam * 0.38; const y0 = y + h / 2 - ((linhas.length - 1) * lh) / 2 + tam * 0.13;
  const tx = o.alinh === 'center' ? x + w / 2 : x + 1.2;
  linhas.forEach((l, i) => pdf.text(l, tx, y0 + i * lh, { align: o.alinh ?? 'left' }));
  pdf.setTextColor(...COR_TINTA);
}

/** Brasão e órgão, como no cabeçalho oficial dos demais documentos (versão compacta). */
function brasaoOrgao(pdf: jsPDF, logo: string | undefined): number {
  const W = larg(pdf); let y = M - 4; const h = 14;
  if (logo) { const { width, height } = pdf.getImageProperties(logo); pdf.addImage(logo, 'PNG', (W - h * (width / height)) / 2, y, h * (width / height), h); }
  y += h + 1;
  const orgao: [string, number, [number, number, number], 'normal' | 'bold'][] = [
    ['PREFEITURA MUNICIPAL DE NITERÓI', 8.5, COR_TINTA, 'bold'],
    ['SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS', 6.8, COR_CINZA, 'normal'],
  ];
  for (const [t, tam, cor, est] of orgao) { pdf.setFont('helvetica', est).setFontSize(tam).setTextColor(...cor); pdf.text(t, W / 2, y + 2.8, { align: 'center' }); y += 3.4; }
  pdf.setTextColor(...COR_TINTA);
  return y + 2;
}

/**
 * Cabeçalho do RVC exatamente como o modelo SECONSER: título da subsecretaria e
 * nº/data/dia; título do RVC e processo; demanda, local, demandante, resp. técnico,
 * prazos e coordenadas; por fim a faixa cinza da seção (ex.: "Fotos (04)").
 */
export function cabecalhoRvc(pdf: jsPDF, v: VistoriaIa, secao: string, logo?: string): number {
  const W = larg(pdf) - 2 * M; const x0 = M; const fim = M + W;
  const lr = 28, vr = 36; const xr = fim - lr - vr; const xrv = xr + lr;
  const ll = 22; const xl = x0 + ll;
  const lt = 18, vt = 22; const xt = xr - lt - vt; const xtv = xt + lt;
  const h = 7; let y = brasaoOrgao(pdf, logo);
  const coords = v.latitude !== null && v.longitude !== null ? `${v.latitude.toFixed(6)}, ${v.longitude.toFixed(6)}` : '-';
  celula(pdf, x0, y, xr - x0, 3 * h, 'Subsecretaria de Serviços Concedidos', { negrito: true, tam: 15, alinh: 'center', fundo: true });
  const dir: [string, string, boolean][] = [
    ['Relatório nº', v.numero !== null ? String(v.numero) : '-', true],
    ['Data do relatório', dataCurta(v.criado_em), true],
    ['Dia da semana', diaSemana(v.criado_em), false],
  ];
  dir.forEach(([r, val, neg], i) => {
    celula(pdf, xr, y + i * h, lr, h, r, { negrito: true, fundo: true, duas: true });
    celula(pdf, xrv, y + i * h, vr, h, val, { negrito: neg, alinh: 'center' });
  });
  y += 3 * h;
  celula(pdf, x0, y, xr - x0, h, 'Relatório de Vistoria de Campo (RVC)', { negrito: true, tam: 9, alinh: 'center', marca: true });
  celula(pdf, xr, y, lr, h, 'Processo', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, ou(v.processo_sei), { tam: 6.5, alinh: 'center' });
  y += h;
  celula(pdf, x0, y, ll, h, 'Demanda', { negrito: true, fundo: true });
  celula(pdf, xl, y, xr - xl, h, ou(v.demanda), { negrito: true });
  celula(pdf, xr, y, lr, h, 'Prazo decorrido', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, ou(v.prazo_decorrido), { alinh: 'center' });
  y += h;
  celula(pdf, x0, y, ll, h, 'Local', { negrito: true, fundo: true });
  celula(pdf, xl, y, xr - xl, h, ou(v.local));
  celula(pdf, xr, y, lr, h, 'Prazo a vencer', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, ou(v.prazo_a_vencer), { alinh: 'center' });
  y += h;
  celula(pdf, x0, y, ll, h, 'Demandante', { negrito: true, fundo: true });
  celula(pdf, xl, y, xt - xl, h, ou(v.demandante));
  celula(pdf, xt, y, lt, h, 'Resp. Téc.', { negrito: true, fundo: true });
  celula(pdf, xtv, y, vt, h, ou(v.resp_nome), { alinh: 'center' });
  celula(pdf, xr, y, lr, h, 'Coordenadas', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, coords, { tam: 6.5, alinh: 'center' });
  y += h;
  celula(pdf, x0, y, W, h, secao, { negrito: true, marca: true, alinh: 'center' });
  return y + h;
}

const RODAPE_H = 13;

/** Área disponível para as fotos abaixo do cabeçalho (igual em todas as folhas). */
function areaFotos(pdf: jsPDF, y0: number): AreaFotos {
  return { largura: larg(pdf) - 2 * M, altura: alt(pdf) - RODAPE_H - 2 - y0 };
}

/** Desenha as linhas da folha: larguras proporcionais às fotos, cada foto inteira no seu quadro. */
async function gradeFotos(pdf: jsPDF, folha: FolhaFotos, fotos: string[], proporcoes: number[], legendas: string[], y0: number) {
  const W = larg(pdf) - 2 * M; let y = y0; let numero = folha.inicio;
  for (const linha of folha.linhas) {
    const soma = linha.itens.reduce((t, i) => t + proporcoes[i], 0);
    let x = M;
    for (const i of linha.itens) {
      numero += 1;
      const cw = W * (proporcoes[i] / soma); const ch = linha.altura;
      pdf.setDrawColor(...COR_TINTA).setLineWidth(0.25).rect(x, y, cw, ch);
      const iw = cw - 2 * PAD; const ih = ch - 2 * PAD - H_LEG;
      pdf.setFillColor(...FUNDO).rect(x + PAD, y + PAD, iw, ih, 'F');
      const img = await reduzirFoto(fotos[i]);
      const e = encaixeConter(proporcoes[i], 1, iw, ih);
      pdf.addImage(img, formatoImagem(img), x + PAD + e.x, y + PAD + e.y, e.w, e.h);
      pdf.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...COR_TINTA);
      const [txt] = pdf.splitTextToSize(textoLegenda(numero, legendas[i]), iw) as string[];
      pdf.text(txt ?? '', x + cw / 2, y + PAD + ih + 3.6, { align: 'center' });
      x += cw;
    }
    y += linha.altura;
  }
}

function rodape(pdf: jsPDF, v: VistoriaIa, hash: string, pagina: number, total: number) {
  const W = larg(pdf); const H = alt(pdf); const y = H - RODAPE_H;
  pdf.setFillColor(238, 246, 246).rect(M, y, W - 2 * M, RODAPE_H - 4, 'F');
  pdf.setFont('helvetica', 'bold').setFontSize(6.8).setTextColor(...COR_MARCA);
  pdf.text('Hash de autenticação (SHA-256):', M + 2, y + 3.6);
  pdf.setFont('courier', 'bold').setFontSize(6.6).setTextColor(...COR_TINTA);
  pdf.text(hashLegivel(hash), M + 42, y + 3.6);
  pdf.setFont('helvetica', 'normal').setFontSize(6.5).setTextColor(...COR_CINZA);
  pdf.text(`RVC nº ${v.numero ?? '-'} · Emitido em ${dataCurta(v.criado_em)} · Qualquer alteração no conteúdo muda o hash.`, M + 2, y + 7.2);
  pdf.text(`Página ${pagina} de ${total}`, W - M - 2, y + 7.2, { align: 'right' });
}

/** Última folha: informações complementares (fatos, parecer e dados da vistoria), encolhendo a fonte para caber. */
function folhaComplementar(pdf: jsPDF, v: VistoriaIa, y0: number) {
  const W = larg(pdf) - 2 * M; const fimY = alt(pdf) - RODAPE_H - 2;
  const blocos: [string, string][] = [
    ['Fatos verificados', ou(v.descricao)],
    ['Parecer do fiscal', ou(v.parecer_fiscal)],
    ['Empresa envolvida', ou(v.empresa_nome)],
  ];
  pdf.setDrawColor(...COR_FIO).setLineWidth(0.3).rect(M, y0, W, fimY - y0);
  let tam = 9.5; let linhas: [boolean, string][] = [];
  const montar = () => {
    pdf.setFontSize(tam); linhas = [];
    for (const [t, txt] of blocos) {
      linhas.push([true, t]);
      for (const l of pdf.splitTextToSize(txt, W - 6) as string[]) linhas.push([false, l]);
      linhas.push([false, '']);
    }
  };
  montar();
  while (tam > 6 && 4 + linhas.length * tam * 0.42 > fimY - y0) { tam -= 0.5; montar(); }
  let y = y0 + 3 + tam * 0.35;
  for (const [neg, l] of linhas) {
    if (y > fimY - 2) break;
    pdf.setFont('helvetica', neg ? 'bold' : 'normal').setFontSize(tam).setTextColor(...(neg ? COR_MARCA : COR_TINTA));
    pdf.text(l, M + 3, y);
    y += tam * 0.42;
  }
}

/** Monta o RVC: folhas retrato com fotos inteiras reorganizadas e, sempre por último, a folha de informações complementares. */
async function montarVistoriaPdf(v: VistoriaIa, fotos: string[], logo?: string): Promise<{ blob: Blob; folhas: FolhaFotos[] }> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const legendas = v.legendas ?? [];
  let folhas: FolhaFotos[] = [];
  let proporcoes: number[] = [];
  if (fotos.length) {
    // O cabeçalho tem altura fixa: mede-se num rascunho para calcular a área das fotos.
    const rascunho = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    proporcoes = lerProporcoes(rascunho, fotos);
    folhas = paginarFotos(proporcoes, areaFotos(rascunho, cabecalhoRvc(rascunho, v, 'Fotos', logo)));
  }
  for (let n = 0; n < folhas.length; n++) {
    const f = folhas[n];
    if (n > 0) pdf.addPage('a4', 'portrait');
    const y = cabecalhoRvc(pdf, v, `Fotos (${String(f.fotos).padStart(2, '0')})`, logo);
    await gradeFotos(pdf, f, fotos, proporcoes, legendas, y);
  }
  if (folhas.length) pdf.addPage('a4', 'portrait');
  folhaComplementar(pdf, v, cabecalhoRvc(pdf, v, 'Informações complementares', logo));
  const hash = await hashRelatorio(v);
  const total = pdf.getNumberOfPages();
  for (let n = 1; n <= total; n++) { pdf.setPage(n); rodape(pdf, v, hash, n, total); }
  return { blob: pdf.output('blob'), folhas };
}

export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], logo?: string): Promise<Blob> {
  return (await montarVistoriaPdf(v, fotos, logo)).blob;
}

async function lerComoDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('Falha ao ler imagem.')); r.readAsDataURL(blob);
  });
}

export function nomeArquivoRvc(v: VistoriaIa): string {
  const proc = v.processo_sei.trim().replace(/[^A-Za-z0-9-]+/g, '_');
  return `RVC-${v.numero ?? v.id.slice(0, 8)}${proc ? `-${proc}` : ''}.pdf`;
}

export interface PdfPreparado { blob: Blob; hash: string; folhas: FolhaFotos[]; nome: string }

/** Gera o PDF uma única vez: o mesmo arquivo serve para a pré-visualização e para o download. */
export async function prepararVistoriaPdf(v: VistoriaIa): Promise<PdfPreparado> {
  const fotos: string[] = [];
  for (const caminho of v.fotos) {
    const { data, error } = await supabase.storage.from('vistorias').download(caminho);
    if (error || !data) throw new Error('Não foi possível carregar todas as fotos. O PDF não foi gerado.');
    fotos.push(await lerComoDataUrl(data));
  }
  const { blob, folhas } = await montarVistoriaPdf(v, fotos, await lerBrasao());
  return { blob, hash: await hashRelatorio(v), folhas, nome: nomeArquivoRvc(v) };
}

export function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
