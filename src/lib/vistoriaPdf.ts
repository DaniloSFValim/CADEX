import type { jsPDF } from 'jspdf';
import type { VistoriaIa } from './vistoriaIa';
import { COR_CINZA, COR_FIO, COR_MARCA, COR_TINTA } from './pdfFolha';
import { lerBrasao } from './brasao';
import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Relatório fotográfico de vistoria de campo (RVC).
// Cada folha leva 4 fotos (retrato, grade 2×2) ou 6 fotos (paisagem, grade 3×2),
// escolhido automaticamente. Sem página de despacho. O rodapé de cada folha traz
// o hash de autenticação (SHA-256 do conteúdo), como nos demais documentos.
// As fotos são recortadas para preencher a célula (nunca no tamanho original).
// ---------------------------------------------------------------------

const M = 12;
const FUSO = 'America/Sao_Paulo';
const FUNDO: [number, number, number] = [238, 238, 238];

export type Orientacao = 'retrato' | 'paisagem';
export interface FolhaFotos { orientacao: Orientacao; inicio: number; fotos: number }
export const FOTOS_FOLHA: Record<Orientacao, { colunas: number; linhas: number }> = {
  retrato: { colunas: 2, linhas: 2 },
  paisagem: { colunas: 3, linhas: 2 },
};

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
 * Distribui as fotos em folhas de exatamente 6 (paisagem, 3×2) ou 4 (retrato, 2×2),
 * usando o máximo de folhas de 6. Ex.: 4 → [R4]; 6 → [P6]; 8 → [R4, R4]; 10 → [P6, R4]; 14 → [P6, R4, R4].
 * Devolve null quando o total não fecha em folhas completas (2 ou número ímpar).
 * Sem fotos: uma folha retrato só com a identificação.
 */
export function paginarFotos(total: number): FolhaFotos[] | null {
  if (total === 0) return [{ orientacao: 'retrato', inicio: 0, fotos: 0 }];
  for (let seis = Math.floor(total / 6); seis >= 0; seis--) {
    const resto = total - seis * 6;
    if (resto % 4 !== 0) continue;
    const folhas: FolhaFotos[] = [];
    for (let k = 0; k < seis; k++) folhas.push({ orientacao: 'paisagem', inicio: k * 6, fotos: 6 });
    for (let k = 0; k < resto / 4; k++) folhas.push({ orientacao: 'retrato', inicio: seis * 6 + k * 4, fotos: 4 });
    return folhas;
  }
  return null;
}

/** Mensagem de bloqueio quando o total de fotos não fecha folhas de 4 ou 6; null se estiver válido. */
export function validarDistribuicaoFotos(total: number): string | null {
  if (total === 0 || paginarFotos(total)) return null;
  const acima = total < 4 ? 4 : total + 1;
  const abaixo = total > 4 ? total - 1 : null;
  const add = `inclua mais ${acima - total} foto${acima - total > 1 ? 's' : ''}`;
  const sug = abaixo ? `${add} ou remova 1` : add;
  return `Com ${total} foto${total > 1 ? 's' : ''} não é possível montar folhas completas de 4 (retrato) ou 6 (paisagem): ${sug}.`;
}

/** "1 paisagem + 1 retrato (2 folhas)". */
export function resumoFolhas(folhas: FolhaFotos[]): string {
  const p = folhas.filter((x) => x.orientacao === 'paisagem').length, r = folhas.length - p;
  return [p && `${p} paisagem`, r && `${r} retrato`].filter(Boolean).join(' + ') + ` (${folhas.length} folha${folhas.length > 1 ? 's' : ''})`;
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

/** Cabeçalho oficial (brasão e órgão), compacto, centralizado na largura da folha. */
function cabecalho(pdf: jsPDF, logo: string | undefined, compacto: boolean): number {
  const W = larg(pdf);
  let y = M - 2;
  const h = compacto ? 13 : 17;
  if (logo) {
    const { width, height } = pdf.getImageProperties(logo);
    pdf.addImage(logo, 'PNG', (W - h * (width / height)) / 2, y, h * (width / height), h);
  }
  y += h + 1.5;
  const orgao: [string, number, [number, number, number], 'normal' | 'bold'][] = [
    ['PREFEITURA MUNICIPAL DE NITERÓI', 8.5, COR_TINTA, 'bold'],
    ['SECRETARIA DE CONSERVAÇÃO E SERVIÇOS PÚBLICOS', 6.8, COR_CINZA, 'normal'],
    ['FISCALIZAÇÃO DE SERVIÇOS CONCEDIDOS', 6.8, COR_MARCA, 'bold'],
  ];
  for (const [t, tam, cor, estilo] of orgao) {
    pdf.setFont('helvetica', estilo).setFontSize(tam).setTextColor(...cor);
    pdf.text(t, W / 2, y + 2.8, { align: 'center' });
    y += 3.5;
  }
  return y + 2;
}

/** Faixa de título azul. */
function faixa(pdf: jsPDF, texto: string, y: number): number {
  const W = larg(pdf);
  pdf.setFillColor(...COR_MARCA).rect(M, y, W - 2 * M, 6.5, 'F');
  pdf.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(255, 255, 255);
  pdf.text(texto, W / 2, y + 4.5, { align: 'center' });
  pdf.setTextColor(...COR_TINTA);
  return y + 6.5;
}

/** Linha de células "rótulo / valor" ocupando a largura útil. */
function linhaCampos(pdf: jsPDF, itens: [string, string][], y: number): number {
  const W = larg(pdf) - 2 * M; const w = W / itens.length; const h = 9;
  itens.forEach(([rotulo, valor], i) => {
    const x = M + i * w;
    pdf.setDrawColor(...COR_FIO).setLineWidth(0.25).rect(x, y, w, h);
    pdf.setFont('helvetica', 'bold').setFontSize(5.8).setTextColor(...COR_CINZA);
    pdf.text(rotulo.toUpperCase(), x + 1.5, y + 3);
    pdf.setFont('helvetica', 'normal').setTextColor(...COR_TINTA);
    let tam = 8.5; pdf.setFontSize(tam);
    while (tam > 6 && pdf.getTextWidth(valor) > w - 3) { tam -= 0.25; pdf.setFontSize(tam); }
    const [l] = pdf.splitTextToSize(valor, w - 3) as string[];
    pdf.text(l ?? '', x + 1.5, y + 7.2);
  });
  return y + h;
}

function quadro(pdf: jsPDF, v: VistoriaIa, totalFotos: number, y0: number, orientacao: Orientacao): number {
  let y = faixa(pdf, 'RELATÓRIO FOTOGRÁFICO DE VISTORIA DE CAMPO (RVC)', y0);
  const coords = v.latitude !== null && v.longitude !== null ? `${v.latitude.toFixed(6)}, ${v.longitude.toFixed(6)}` : '-';
  const campos: [string, string][] = [
    ['Relatório nº', v.numero !== null ? String(v.numero) : '-'], ['Data', dataCurta(v.criado_em)],
    ['Dia da semana', diaSemana(v.criado_em)], ['Processo', ou(v.processo_sei)],
    ['Demanda', ou(v.demanda)], ['Local', ou(v.local)], ['Demandante', ou(v.demandante)], ['Empresa envolvida', ou(v.empresa_nome)],
    ['Responsável técnico', ou(v.resp_nome)], ['Prazo decorrido', ou(v.prazo_decorrido)], ['Prazo a vencer', ou(v.prazo_a_vencer)], ['Coordenadas', coords],
  ];
  const porLinha = orientacao === 'paisagem' ? 6 : 4;
  for (let i = 0; i < campos.length; i += porLinha) y = linhaCampos(pdf, campos.slice(i, i + porLinha), y);
  const W = larg(pdf);
  pdf.setFillColor(...FUNDO).rect(M, y, W - 2 * M, 6, 'F');
  pdf.setDrawColor(...COR_FIO).rect(M, y, W - 2 * M, 6);
  pdf.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...COR_TINTA);
  pdf.text(`Registros fotográficos (${String(totalFotos).padStart(2, '0')})`, W / 2, y + 4.1, { align: 'center' });
  return y + 6;
}

const RODAPE_H = 13;

async function gradeFotos(pdf: jsPDF, folha: FolhaFotos, fotos: string[], legendas: string[], y0: number) {
  const { colunas, linhas } = FOTOS_FOLHA[folha.orientacao];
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

export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], logo?: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const folhas = paginarFotos(fotos.length);
  if (!folhas) throw new Error(validarDistribuicaoFotos(fotos.length) ?? 'Distribuição de fotos inválida.');
  const formato = (o: Orientacao) => (o === 'paisagem' ? 'landscape' : 'portrait');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: formato(folhas[0].orientacao) });
  const legendas = v.legendas ?? [];
  for (let n = 0; n < folhas.length; n++) {
    const f = folhas[n];
    if (n > 0) pdf.addPage('a4', formato(f.orientacao));
    const compacto = f.orientacao === 'paisagem';
    let y = cabecalho(pdf, logo, compacto);
    y = n === 0 ? quadro(pdf, v, fotos.length, y, f.orientacao) : faixa(pdf, `RVC nº ${v.numero ?? '-'} · Registros fotográficos (continuação)`, y);
    await gradeFotos(pdf, f, fotos, legendas, y + 2);
  }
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
  if (!folhas) throw new Error(validarDistribuicaoFotos(v.fotos.length) ?? 'Distribuição de fotos inválida.');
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
