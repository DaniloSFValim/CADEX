import type { jsPDF } from 'jspdf';
import type { VistoriaIa } from './vistoriaIa';
import { COR_CINZA, COR_FIO, COR_MARCA, COR_TINTA, MARGEM } from './pdfFolha';
import { lerBrasao } from './brasao';
import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Relatório fotográfico de vistoria de campo (RVC).
// Todas as folhas são A4 retrato: até 4 fotos por folha (grade 2×2) e, por último,
// sempre uma folha de informações complementares. Cabeçalho igual ao modelo SECONSER
// em todas as folhas. Sem página de despacho. O rodapé de cada folha traz
// o hash de autenticação (SHA-256 do conteúdo), como nos demais documentos.
// As fotos são recortadas para preencher a célula (nunca no tamanho original).
// ---------------------------------------------------------------------

const M = MARGEM;
const FUSO = 'America/Sao_Paulo';
/** Fundo dos rótulos: o mesmo tom da tarja de verificação dos documentos oficiais. */
const FUNDO: [number, number, number] = [238, 246, 246];

/** Todas as folhas do relatório são A4 retrato. */
export type Orientacao = 'retrato';
export interface FolhaFotos { orientacao: Orientacao; inicio: number; fotos: number }
export const FOTOS_POR_FOLHA = 4;
const GRADE = { colunas: 2, linhas: 2 };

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

/**
 * Distribui as fotos em folhas A4 retrato de até 4 fotos (grade 2×2). Ex.: 4 → [4]; 7 → [4, 3]; 9 → [4, 4, 1].
 * Sem fotos: nenhuma folha de fotos (o relatório tem só a folha de informações complementares).
 */
export function paginarFotos(total: number): FolhaFotos[] {
  const folhas: FolhaFotos[] = [];
  for (let i = 0; i < total; i += FOTOS_POR_FOLHA) folhas.push({ orientacao: 'retrato', inicio: i, fotos: Math.min(FOTOS_POR_FOLHA, total - i) });
  return folhas;
}

/** "2 folhas de fotos + informações complementares (3 folhas)". */
export function resumoFolhas(folhas: FolhaFotos[]): string {
  const n = folhas.length;
  const fotos = n ? `${n} folha${n > 1 ? 's' : ''} de fotos + ` : '';
  return `${fotos}informações complementares (${n + 1} folha${n + 1 > 1 ? 's' : ''}, retrato)`;
}

/** Recorte centralizado da imagem (sw×sh) para a proporção da célula (cw×ch): preenche sem distorcer. */
export function recorteCobrir(sw: number, sh: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  const alvo = cw / ch;
  if (sw / sh > alvo) { const w = sh * alvo; return { x: (sw - w) / 2, y: 0, w, h: sh }; }
  const h = sw / alvo;
  return { x: 0, y: (sh - h) / 2, w: sw, h };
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

async function gradeFotos(pdf: jsPDF, folha: FolhaFotos, fotos: string[], legendas: string[], y0: number) {
  const { colunas, linhas } = GRADE;
  const W = larg(pdf) - 2 * M; const H = alt(pdf) - RODAPE_H - 2 - y0;
  const cw = W / colunas; const ch = H / linhas; const pad = 2.5; const hLeg = 5;
  for (let i = 0; i < colunas * linhas; i++) {
    const x = M + (i % colunas) * cw; const y = y0 + Math.floor(i / colunas) * ch;
    pdf.setDrawColor(...COR_TINTA).setLineWidth(0.25).rect(x, y, cw, ch);
    const foto = i < folha.fotos ? fotos[folha.inicio + i] : undefined;
    if (!foto) continue;
    const iw = cw - 2 * pad; const ih = ch - 2 * pad - hLeg;
    const recortada = await encaixarFoto(foto, iw, ih);
    pdf.addImage(recortada, formatoImagem(recortada), x + pad, y + pad, iw, ih);
    pdf.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...COR_TINTA);
    const [linha] = pdf.splitTextToSize(textoLegenda(folha.inicio + i + 1, legendas[folha.inicio + i]), iw) as string[];
    pdf.text(linha ?? '', x + cw / 2, y + pad + ih + 3.6, { align: 'center' });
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

/** Gera o RVC: folhas retrato de até 4 fotos e, sempre por último, a folha de informações complementares. */
export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], logo?: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const folhas = paginarFotos(fotos.length);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const legendas = v.legendas ?? [];
  for (let n = 0; n < folhas.length; n++) {
    const f = folhas[n];
    if (n > 0) pdf.addPage('a4', 'portrait');
    const y = cabecalhoRvc(pdf, v, `Fotos (${String(f.fotos).padStart(2, '0')})`, logo);
    await gradeFotos(pdf, f, fotos, legendas, y);
  }
  if (folhas.length) pdf.addPage('a4', 'portrait');
  folhaComplementar(pdf, v, cabecalhoRvc(pdf, v, 'Informações complementares', logo));
  const hash = await hashRelatorio(v);
  const total = pdf.getNumberOfPages();
  for (let n = 1; n <= total; n++) { pdf.setPage(n); rodape(pdf, v, hash, n, total); }
  return pdf.output('blob');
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
  const folhas = paginarFotos(v.fotos.length);
  const fotos: string[] = [];
  for (const caminho of v.fotos) {
    const { data, error } = await supabase.storage.from('vistorias').download(caminho);
    if (error || !data) throw new Error('Não foi possível carregar todas as fotos. O PDF não foi gerado.');
    fotos.push(await lerComoDataUrl(data));
  }
  const blob = await gerarVistoriaPdf(v, fotos, await lerBrasao());
  return { blob, hash: await hashRelatorio(v), folhas, nome: nomeArquivoRvc(v) };
}

export function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
