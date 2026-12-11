import type { jsPDF } from 'jspdf';
import { TIPO_VISTORIA_LABEL, type VistoriaIa } from './vistoriaIa';
import { dataDoDia, diaSemanaDoDia } from './vistoriaCampos';
import { COR_CINZA, COR_FIO, COR_MARCA, COR_TINTA, MARGEM } from './pdfFolha';
import { lerBrasao } from './brasao';
import { FONTE_RESERVA, registrarFontePdf } from './pdfFonte';
import { enderecoConferencia, hashDoArquivo, registrarArquivoRvc } from './verificacaoRvc';
import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Relatório fotográfico de vistoria de campo (RVC).
// Estética do modelo em Word da SECONSER com as cores e a fonte (Public Sans) do CADEX.
// Todas as folhas são A4 retrato, com brasão e órgão no topo. A primeira traz a tabela
// completa do RVC; as seguintes, a faixa da seção. As fotos ficam numa grade com bordas
// e, por último, sempre há a folha de informações complementares (só esse campo e a
// assinatura de quem gerou o relatório). Sem página de despacho.
// O rodapé de cada folha traz o hash de autenticação (SHA-256 do conteúdo) e os
// dados da emissão registrada (data/hora, IP, emissor e código de verificação).
// As fotos NUNCA são recortadas: cada uma aparece inteira, sem distorção, centralizada
// no seu quadro. Fotos em pé e deitadas são reorganizadas automaticamente em linhas de
// até 2 (pares em pé, pares deitadas, linha mista ou foto sozinha) para usar o menor
// número de folhas, mantendo o número de cada foto no formulário.
// ---------------------------------------------------------------------

const M = MARGEM;
const FUSO = 'America/Sao_Paulo';
/** Fonte do documento: Public Sans quando registrada, Helvetica se não for possível. */
let F = FONTE_RESERVA;
/** Site onde o código do relatório é conferido (o mesmo de onde o PDF foi gerado). */
const ORIGEM_PADRAO = 'https://cadex-niteroi.vercel.app';
let ORIGEM = ORIGEM_PADRAO;
/** Bordas das tabelas e da grade de fotos: mais firmes que o fio, como no modelo em Word. */
const COR_GRADE: [number, number, number] = [128, 138, 146];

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
/** Respiro uniforme entre blocos (mm). */
const ESPACO = 3;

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
 * Enche as folhas em sequência, na ordem do formulário; em cada folha, as linhas
 * crescem até a altura natural, sem quadros vazios esticados. Sem fotos: nenhuma folha de fotos.
 */
export function paginarFotos(proporcoes: number[], area: AreaFotos, alturaPrimeira: number = area.altura): FolhaFotos[] {
  const linhas = formarLinhas(proporcoes).map((itens) => ({ itens, nat: alturaLinha(itens, proporcoes, area) }));
  // As linhas seguem a ordem do formulário (pela primeira foto de cada uma) e enchem as folhas em sequência:
  // as folhas ficam em ordem (1–8, 9–18…), e só as fotos em pé se juntam em pares.
  linhas.sort((a, b) => a.itens[0] - b.itens[0]);
  const grupos: { linhas: typeof linhas; usado: number }[] = [];
  // A primeira folha tem o cabeçalho completo, logo menos altura para fotos.
  const cap = (i: number) => (i === 0 ? alturaPrimeira : area.altura);
  for (const l of linhas) {
    const min = minimaLinha(l.nat);
    const g = grupos.at(-1);
    if (g && g.usado + min <= cap(grupos.length - 1) + 1e-6) { g.linhas.push(l); g.usado += min; } else grupos.push({ linhas: [l], usado: min });
  }
  let numero = 0;
  return grupos.map((g, gi) => {
    const altura = cap(gi);
    g.linhas.sort((a, b) => a.itens[0] - b.itens[0]);
    const mins = g.linhas.map((l) => minimaLinha(l.nat));
    const folga = altura - mins.reduce((t, h) => t + h, 0);
    const falta = g.linhas.reduce((t, l, i) => t + (l.nat - mins[i]), 0);
    const cresce = falta > 0 ? Math.min(1, folga / falta) : 0;
    const alturas = g.linhas.map((l, i) => mins[i] + (l.nat - mins[i]) * cresce);
    const fotos = g.linhas.reduce((t, l) => t + l.itens.length, 0);
    const folha: FolhaFotos = { orientacao: 'retrato', inicio: numero, fotos, linhas: g.linhas.map((l, i) => ({ itens: l.itens, altura: alturas[i] })) };
    numero += fotos;
    return folha;
  });
}

/** Faixa da folha de fotos: quantas fotos há nesta folha e quantas o relatório tem, ex.: "Fotos (06 de 10)". */
export function tituloFolhaFotos(naFolha: number, total: number): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `Fotos (${dois(naFolha)} de ${dois(total)})`;
}

/** "10 fotos em 2 folhas (6 + 4) + informações complementares (3 folhas, retrato)". */
export function resumoFolhas(folhas: FolhaFotos[]): string {
  const n = folhas.length;
  const total = folhas.reduce((t, f) => t + f.fotos, 0);
  const fotos = n
    ? `${total} foto${total > 1 ? 's' : ''} em ${n} folha${n > 1 ? 's' : ''}${n > 1 ? ` (${folhas.map((f) => f.fotos).join(' + ')})` : ''} + `
    : '';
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

const ou = (t: string | null | undefined) => (t && String(t).trim() ? String(t).trim() : '—');

/** "Demanda" do cabeçalho: a demanda informada ou, vazia, o tipo da vistoria (como no modelo em Word). */
export function demandaRvc(v: Pick<VistoriaIa, 'demanda' | 'tipo'>): string {
  return (v.demanda ?? '').trim() || TIPO_VISTORIA_LABEL[v.tipo] || '—';
}

/** Conteúdo autenticado: identificação, fatos, fotos (caminhos) e legendas, em ordem fixa. */
export function conteudoAutenticado(v: VistoriaIa): string {
  return JSON.stringify([
    v.id, v.numero, v.criado_em, v.tipo, v.licenca_id, v.local, v.descricao, v.processo_sei, v.demanda, v.demandante,
    v.empresa_nome, v.resp_nome, v.resp_cargo, v.resp_matricula, v.prazo_decorrido, v.prazo_a_vencer,
    v.latitude, v.longitude, v.fotos, v.legendas, v.data_relatorio,
    // O parecer aparece na folha de informações complementares, então também é autenticado.
    v.parecer_fiscal ?? '',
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
  o: { negrito?: boolean; fundo?: boolean; marca?: boolean; titulo?: boolean; tam?: number; alinh?: Alinh; duas?: boolean } = {}) {
  if (o.marca) pdf.setFillColor(...COR_MARCA).rect(x, y, w, h, 'F');
  pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).rect(x, y, w, h);
  pdf.setFont(F, o.negrito ? 'bold' : 'normal');
  // Como no modelo em Word: rótulos em negrito escuro sobre branco; o petróleo do CADEX fica no título e nas faixas.
  if (o.marca) pdf.setTextColor(255, 255, 255); else if (o.titulo) pdf.setTextColor(...COR_MARCA); else pdf.setTextColor(...COR_TINTA);
  if (texto === '—' && !o.fundo && !o.marca) pdf.setTextColor(...COR_CINZA);
  let tam = o.tam ?? (o.fundo ? 7.5 : 8); pdf.setFontSize(tam);
  const cabe = () => o.duas ? (pdf.splitTextToSize(texto, w - 2) as string[]).length <= 2 : pdf.getTextWidth(texto) <= w - 2;
  while (tam > 5 && !cabe()) { tam -= 0.25; pdf.setFontSize(tam); }
  const linhas = o.duas ? (pdf.splitTextToSize(texto, w - 2) as string[]).slice(0, 2) : [texto];
  const lh = tam * 0.38; const y0 = y + h / 2 - ((linhas.length - 1) * lh) / 2 + tam * 0.12;
  const tx = o.alinh === 'center' ? x + w / 2 : x + 1.8;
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
  for (const [t, tam, cor, est] of orgao) { pdf.setFont(F, est).setFontSize(tam).setTextColor(...cor); pdf.text(t, W / 2, y + 2.8, { align: 'center' }); y += 3.4; }
  pdf.setTextColor(...COR_TINTA);
  return y + 2;
}

/**
 * Cabeçalho do RVC exatamente como o modelo SECONSER: título da subsecretaria e
 * nº/data/dia (da data do relatório); título do RVC e processo; demanda, local, demandante, resp. pela vistoria,
 * prazos e coordenadas; por fim a faixa cinza da seção (ex.: "Fotos (04 de 10)").
 */
export function cabecalhoRvc(pdf: jsPDF, v: VistoriaIa, secao: string, logo?: string): number {
  const W = larg(pdf) - 2 * M; const x0 = M; const fim = M + W;
  const lr = 28, vr = 36; const xr = fim - lr - vr; const xrv = xr + lr;
  const ll = 22; const xl = x0 + ll;
  const lt = 18, vt = 22; const xt = xr - lt - vt; const xtv = xt + lt;
  const h = 7; let y = brasaoOrgao(pdf, logo);
  const coords = v.latitude !== null && v.longitude !== null ? `${v.latitude.toFixed(6)}, ${v.longitude.toFixed(6)}` : '—';
  celula(pdf, x0, y, xr - x0, 3 * h, 'Subsecretaria de Serviços Concedidos', { negrito: true, tam: 14, alinh: 'center', titulo: true });
  const dir: [string, string, boolean][] = [
    ['Relatório nº', v.numero !== null ? String(v.numero) : '-', true],
    ['Data do relatório', dataDoDia(v.data_relatorio), true],
    ['Dia da semana', diaSemanaDoDia(v.data_relatorio), false],
  ];
  dir.forEach(([r, val, neg], i) => {
    celula(pdf, xr, y + i * h, lr, h, r, { negrito: true, fundo: true, duas: true });
    celula(pdf, xrv, y + i * h, vr, h, val, { negrito: neg, alinh: 'center' });
  });
  y += 3 * h;
  celula(pdf, x0, y, xr - x0, h, 'Relatório de Vistoria de Campo (RVC)', { negrito: true, tam: 9, alinh: 'center', marca: true });
  celula(pdf, xr, y, lr, h, 'Processo', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, ou(v.processo_sei), { tam: 7.5, alinh: 'center' });
  y += h;
  celula(pdf, x0, y, ll, h, 'Demanda', { negrito: true, fundo: true });
  celula(pdf, xl, y, xr - xl, h, demandaRvc(v), { negrito: true });
  celula(pdf, xr, y, lr, h, 'Prazo decorrido', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, ou(v.prazo_decorrido), { alinh: 'center' });
  y += h;
  // Local longo (vários logradouros) ganha uma linha mais alta com duas linhas de texto, como no Word.
  pdf.setFont(F, 'normal').setFontSize(8);
  const localLongo = pdf.getTextWidth(ou(v.local)) > xr - xl - 2;
  const hl = localLongo ? 10.5 : h;
  celula(pdf, x0, y, ll, hl, 'Local', { negrito: true, fundo: true });
  celula(pdf, xl, y, xr - xl, hl, ou(v.local), { duas: localLongo });
  celula(pdf, xr, y, lr, hl, 'Prazo a vencer', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, hl, ou(v.prazo_a_vencer), { alinh: 'center' });
  y += hl;
  celula(pdf, x0, y, ll, h, 'Demandante', { negrito: true, fundo: true });
  celula(pdf, xl, y, xt - xl, h, ou(v.demandante));
  celula(pdf, xt, y, lt, h, 'Resp. Vist.', { negrito: true, fundo: true });
  celula(pdf, xtv, y, vt, h, ou(v.resp_nome), { alinh: 'center' });
  celula(pdf, xr, y, lr, h, 'Coordenadas', { negrito: true, fundo: true });
  celula(pdf, xrv, y, vr, h, coords, { tam: 7.5, alinh: 'center' });
  y += h;
  celula(pdf, x0, y, W, 5.5, secao, { negrito: true, marca: true, alinh: 'center', tam: 7.5 });
  return y + 5.5 + ESPACO;
}

/** Folhas seguintes: o mesmo topo compacto (brasão e órgão) e a faixa da seção, como no modelo em Word. */
function topoContinuacao(pdf: jsPDF, logo: string | undefined, secao: string): number {
  const y = brasaoOrgao(pdf, logo);
  celula(pdf, M, y, larg(pdf) - 2 * M, 5.5, secao, { negrito: true, marca: true, alinh: 'center', tam: 7.5 });
  return y + 5.5 + ESPACO;
}

/** Dados da emissão registrada no sistema: rodapé de autenticação e assinatura da última folha. */
export interface EmissaoRvc {
  emitido_em: string; ip: string | null; emissor_nome: string; codigo_verificacao: string;
  emissor_cargo?: string | null; emissor_matricula?: string | null;
}

/** "04/12/2026 16:15:32 (horário de Brasília)". */
export function dataHoraEmissao(iso: string): string {
  const d = new Date(iso);
  const data = d.toLocaleDateString('pt-BR', { timeZone: FUSO });
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: FUSO, hour12: false });
  return `${data} ${hora} (horário de Brasília)`;
}

/** Linha de detalhes do rodapé: data/hora, IP, emissor e código. */
export function detalhesEmissao(e: EmissaoRvc | undefined, criadoEm: string): string {
  if (!e) return `Emitido em ${dataCurta(criadoEm)} · emissão não registrada`;
  return `Emitido em ${dataHoraEmissao(e.emitido_em)} · IP ${e.ip ?? 'não identificado'} · por ${e.emissor_nome} · Código ${e.codigo_verificacao}`;
}

const RODAPE_H = 16;

/** Área disponível para as fotos abaixo do cabeçalho (igual em todas as folhas). */
function areaFotos(pdf: jsPDF, y0: number): AreaFotos {
  return { largura: larg(pdf) - 2 * M, altura: alt(pdf) - RODAPE_H - 2 - y0 };
}

/**
 * Grade de fotos com bordas, como a tabela do modelo em Word: cada foto inteira e centralizada no seu
 * quadro, com o número do formulário e a legenda no pé do quadro. Uma foto sozinha ocupa a célula da
 * esquerda e a da direita fica vazia, com borda.
 */
async function gradeFotos(pdf: jsPDF, folha: FolhaFotos, fotos: string[], proporcoes: number[], legendas: string[], y0: number) {
  const W = larg(pdf) - 2 * M; let y = y0;
  for (const linha of folha.linhas) {
    const ch = linha.altura;
    const sozinha = linha.itens.length === 1;
    const soma = linha.itens.reduce((t, i) => t + proporcoes[i], 0);
    let x = M;
    for (const i of linha.itens) {
      // O número é o da foto no formulário: a folha reagrupa por formato, mas não renumera.
      const numero = i + 1;
      const cw = sozinha ? W / 2 : W * (proporcoes[i] / soma);
      pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).rect(x, y, cw, ch);
      const iw = cw - 2 * PAD; const ih = ch - 2 * PAD - H_LEG;
      const img = await reduzirFoto(fotos[i]);
      const e = encaixeConter(proporcoes[i], 1, iw, ih);
      pdf.addImage(img, formatoImagem(img), x + PAD + e.x, y + PAD + e.y, e.w, e.h);
      pdf.setFont(F, 'normal').setFontSize(7.5).setTextColor(...COR_CINZA);
      const [txt] = pdf.splitTextToSize(textoLegenda(numero, legendas[i]), iw) as string[];
      pdf.text(txt ?? '', x + cw / 2, y + ch - PAD - 0.8, { align: 'center' });
      pdf.setTextColor(...COR_TINTA);
      x += cw;
    }
    if (sozinha) pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).rect(M + W / 2, y, W / 2, ch);
    y += ch;
  }
}

function rodape(pdf: jsPDF, v: VistoriaIa, hash: string, pagina: number, total: number, emissao?: EmissaoRvc) {
  const W = larg(pdf); const H = alt(pdf); const y = H - RODAPE_H;
  pdf.setDrawColor(...COR_FIO).setLineWidth(0.2).line(M, y, W - M, y);
  const rotulo = 'Hash de autenticação (SHA-256):';
  pdf.setFont(F, 'bold').setFontSize(7).setTextColor(...COR_MARCA);
  pdf.text(rotulo, M, y + 4);
  const xh = M + pdf.getTextWidth(rotulo) + 2;
  pdf.setFont(F, 'normal').setFontSize(7).setTextColor(...COR_TINTA);
  pdf.text(hashLegivel(hash), xh, y + 4);
  pdf.setFontSize(6.5).setTextColor(...COR_CINZA);
  const [det] = pdf.splitTextToSize(detalhesEmissao(emissao, v.criado_em), W - 2 * M) as string[];
  pdf.text(det ?? '', M, y + 8);
  pdf.text(emissao
    ? `RVC nº ${v.numero ?? '—'} · Confira a autenticidade em ${enderecoConferencia(ORIGEM, emissao.codigo_verificacao)}`
    : `RVC nº ${v.numero ?? '—'} · Qualquer alteração no conteúdo muda o hash.`, M, y + 11.8);
  pdf.text(`Página ${pagina} de ${total}`, W - M, y + 11.8, { align: 'right' });
  pdf.setTextColor(...COR_TINTA);
}

/** Texto da folha de informações complementares: os fatos verificados e, em parágrafo seguinte, o parecer. */
export function textoComplementar(v: Pick<VistoriaIa, 'descricao' | 'parecer_fiscal'>): string {
  const fatos = (v.descricao ?? '').trim() || 'Não informado';
  const parecer = (v.parecer_fiscal ?? '').trim();
  return parecer ? `${fatos}\n\n${parecer}` : fatos;
}

/** Assinatura de quem gerou o relatório, com os dados gravados na emissão. */
export function assinaturaRvc(e: EmissaoRvc | undefined): { nome: string; funcao: string; autenticacao: string } {
  if (!e) return { nome: 'Servidor responsável pela emissão', funcao: '', autenticacao: 'Emissão não registrada' };
  const cargo = (e.emissor_cargo ?? '').trim(); const matricula = (e.emissor_matricula ?? '').trim();
  return {
    nome: e.emissor_nome,
    funcao: [cargo, matricula && `Matrícula ${matricula}`].filter(Boolean).join(' · '),
    // O RVC é assinado no SEI; aqui só se registra a emissão, sem prometer assinatura que o CADEX não faz.
    autenticacao: `Emitido e registrado no CADEX em ${dataHoraEmissao(e.emitido_em)} · Código ${e.codigo_verificacao}`,
  };
}

/** Altura reservada ao bloco de assinatura (espaço para assinar, linha, nome, função e autenticação). */
const ASSINATURA_H = 64;

/**
 * Última folha: só o campo de informações complementares, num quadro com borda, e a assinatura de quem
 * gerou o relatório. A fonte encolhe para o texto caber sem empurrar a assinatura para fora da folha.
 */
async function folhaComplementar(pdf: jsPDF, v: VistoriaIa, y0: number, emissao: EmissaoRvc | undefined) {
  const W = larg(pdf) - 2 * M; const fimY = alt(pdf) - RODAPE_H - 4; const pad = 4;
  const texto = textoComplementar(v);
  let tam = 10; let linhas: string[] = [];
  const montar = () => { pdf.setFont(F, 'normal').setFontSize(tam); linhas = pdf.splitTextToSize(texto, W - 2 * pad) as string[]; };
  const lh = () => tam * 0.46;
  const disponivel = fimY - y0 - ASSINATURA_H;
  montar();
  while (tam > 6 && linhas.length * lh() + 2 * pad > disponivel) { tam -= 0.5; montar(); }
  const caixa = Math.min(disponivel, Math.max(40, linhas.length * lh() + 2 * pad));
  pdf.setDrawColor(...COR_GRADE).setLineWidth(0.25).rect(M, y0, W, caixa);
  pdf.setTextColor(...COR_TINTA);
  let y = y0 + pad + tam * 0.36;
  for (const l of linhas) { if (y > y0 + caixa - 1) break; pdf.text(l, M + pad, y); y += lh(); }

  const a = assinaturaRvc(emissao);
  const cx = larg(pdf) / 2; const ya = y0 + caixa + 22;
  pdf.setDrawColor(...COR_TINTA).setLineWidth(0.3).line(cx - 42, ya, cx + 42, ya);
  pdf.setFont(F, 'bold').setFontSize(9.5).setTextColor(...COR_TINTA).text(a.nome, cx, ya + 4.6, { align: 'center' });
  let yl = ya + 4.6;
  if (a.funcao) { yl += 4.2; pdf.setFont(F, 'normal').setFontSize(8.5).text(a.funcao, cx, yl, { align: 'center' }); }
  pdf.setFont(F, 'normal').setFontSize(7).setTextColor(...COR_CINZA).text(a.autenticacao, cx, yl + 4.2, { align: 'center' });
  if (emissao) {
    // QR e endereço de conferência: abre a verificação pública e permite comparar o arquivo.
    const endereco = enderecoConferencia(ORIGEM, emissao.codigo_verificacao);
    const QRCode = (await import('qrcode')).default;
    const qr = await QRCode.toDataURL(`${ORIGEM.replace(/\/$/, '')}/documento/${emissao.codigo_verificacao}`, { margin: 0, errorCorrectionLevel: 'M', width: 240 });
    const lado = 18; const yq = yl + 8;
    pdf.addImage(qr, 'PNG', cx - lado / 2, yq, lado, lado);
    pdf.setFontSize(6.8).text(`Confira a autenticidade e o arquivo em ${endereco}`, cx, yq + lado + 3.6, { align: 'center' });
  }
  pdf.setTextColor(...COR_TINTA);
}

/** Fonte do PDF: a do CADEX ou, para testes que leem o texto do arquivo, a Helvetica embutida. */
export type FontePdf = 'cadex' | 'reserva';

/** Monta o RVC: folhas retrato com fotos inteiras reorganizadas e, sempre por último, a folha de informações complementares. */
async function montarVistoriaPdf(v: VistoriaIa, fotos: string[], logo?: string, emissao?: EmissaoRvc, fonte: FontePdf = 'cadex', origem: string = ORIGEM_PADRAO): Promise<{ blob: Blob; folhas: FolhaFotos[] }> {
  ORIGEM = origem || ORIGEM_PADRAO;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  F = fonte === 'cadex' ? await registrarFontePdf(pdf) : FONTE_RESERVA;
  const legendas = v.legendas ?? [];
  let folhas: FolhaFotos[] = [];
  let proporcoes: number[] = [];
  if (fotos.length) {
    // Os topos têm altura fixa: mede-se num rascunho para calcular a área das fotos.
    const rascunho = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    if (F !== FONTE_RESERVA) await registrarFontePdf(rascunho);
    proporcoes = lerProporcoes(rascunho, fotos);
    const primeira = areaFotos(rascunho, cabecalhoRvc(rascunho, v, 'Fotos', logo));
    rascunho.addPage('a4', 'portrait');
    const demais = areaFotos(rascunho, topoContinuacao(rascunho, logo, 'Fotos'));
    folhas = paginarFotos(proporcoes, demais, primeira.altura);
  }
  // Tabela completa na primeira folha; nas demais, o topo compacto com a faixa da seção.
  for (let n = 0; n < folhas.length; n++) {
    const f = folhas[n];
    if (n > 0) pdf.addPage('a4', 'portrait');
    const titulo = tituloFolhaFotos(f.fotos, fotos.length);
    const y = n === 0 ? cabecalhoRvc(pdf, v, titulo, logo) : topoContinuacao(pdf, logo, titulo);
    await gradeFotos(pdf, f, fotos, proporcoes, legendas, y);
  }
  // Sem fotos, a folha complementar é a primeira e leva a tabela completa com a faixa da seção.
  if (folhas.length) pdf.addPage('a4', 'portrait');
  const yc = folhas.length ? topoContinuacao(pdf, logo, 'Informações complementares') : cabecalhoRvc(pdf, v, 'Informações complementares', logo);
  await folhaComplementar(pdf, v, yc, emissao);
  const hash = await hashRelatorio(v);
  const total = pdf.getNumberOfPages();
  for (let n = 1; n <= total; n++) { pdf.setPage(n); rodape(pdf, v, hash, n, total, emissao); }
  return { blob: pdf.output('blob'), folhas };
}

export async function gerarVistoriaPdf(v: VistoriaIa, fotos: string[] = [], logo?: string, emissao?: EmissaoRvc, fonte: FontePdf = 'cadex', origem?: string): Promise<Blob> {
  return (await montarVistoriaPdf(v, fotos, logo, emissao, fonte, origem)).blob;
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

export interface PdfPreparado { blob: Blob; hash: string; hashArquivo: string; folhas: FolhaFotos[]; nome: string; emissao: EmissaoRvc }

/** Registra a emissão no servidor (data/hora, IP, emissor) e devolve os dados para o rodapé. */
async function registrarEmissao(v: VistoriaIa, hash: string): Promise<EmissaoRvc> {
  const { data, error } = await supabase.rpc('registrar_emissao_vistoria', {
    _vistoria: v.id, _hash: hash, _user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
  });
  const linha = Array.isArray(data) ? data[0] : data;
  if (error || !linha) throw new Error('Não foi possível registrar a emissão do relatório. O PDF não foi gerado.');
  return linha as EmissaoRvc;
}

/** Gera o PDF uma única vez: o mesmo arquivo serve para a pré-visualização e para o download. */
export async function prepararVistoriaPdf(v: VistoriaIa): Promise<PdfPreparado> {
  const fotos: string[] = [];
  for (const caminho of v.fotos) {
    const { data, error } = await supabase.storage.from('vistorias').download(caminho);
    if (error || !data) throw new Error('Não foi possível carregar todas as fotos. O PDF não foi gerado.');
    fotos.push(await lerComoDataUrl(data));
  }
  const hash = await hashRelatorio(v);
  const emissao = await registrarEmissao(v, hash);
  const origem = typeof window !== 'undefined' ? window.location.origin : ORIGEM_PADRAO;
  const { blob, folhas } = await montarVistoriaPdf(v, fotos, await lerBrasao(), emissao, 'cadex', origem);
  // O hash do próprio arquivo fica na emissão: quem receber o PDF confere se é idêntico ao emitido.
  const hashArquivo = await hashDoArquivo(blob);
  await registrarArquivoRvc(emissao.codigo_verificacao, hashArquivo);
  return { blob, hash, hashArquivo, folhas, nome: nomeArquivoRvc(v), emissao };
}

export function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
