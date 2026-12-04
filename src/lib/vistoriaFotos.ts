import { MAX_FOTO_BYTES, TIPOS_FOTO } from './vistoriaIa';

// ---------------------------------------------------------------------
// Fotos da vistoria antes do envio: ordem (= ordem no PDF) e legenda.
// Fotos novas são convertidas para JPEG no navegador: aceita HEIC do
// iPhone (quando o navegador decodifica) e reduz arquivos grandes.
// ---------------------------------------------------------------------

export const LEGENDA_MAX = 120;
const LADO_MAX = 2048;

export interface ItemFoto {
  id: string;
  /** Foto já salva no bucket. */
  caminho?: string;
  /** Foto nova, ainda não enviada. */
  arquivo?: File;
  legenda: string;
  /** Endereço para a miniatura (blob: ou link assinado). */
  previa: string | null;
}

/** Move o item `i` uma posição (delta -1 sobe, +1 desce); fora dos limites não muda nada. */
export function moverItem<T>(itens: T[], i: number, delta: -1 | 1): T[] {
  const j = i + delta;
  if (i < 0 || i >= itens.length || j < 0 || j >= itens.length) return itens;
  const novo = [...itens];
  [novo[i], novo[j]] = [novo[j], novo[i]];
  return novo;
}

export function problemaLegendas(legendas: string[]): string | null {
  return legendas.some((l) => l.length > LEGENDA_MAX) ? `Cada legenda pode ter até ${LEGENDA_MAX} caracteres.` : null;
}

/** Legendas na ordem das fotos, sem espaços sobrando. */
export function legendasDe(itens: Pick<ItemFoto, 'legenda'>[]): string[] {
  return itens.map((i) => i.legenda.trim());
}

/** Dimensões finais mantendo a proporção, com o maior lado limitado. */
export function dimensoesReduzidas(w: number, h: number, max = LADO_MAX): { w: number; h: number } {
  const escala = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * escala), h: Math.round(h * escala) };
}

/**
 * Converte a foto para JPEG (máx. 2048 px). Se o navegador não conseguir abrir a imagem,
 * devolve o original quando o tipo já é aceito; caso contrário, explica o problema.
 */
export async function prepararFoto(f: File): Promise<File> {
  const aceito = (TIPOS_FOTO as readonly string[]).includes(f.type);
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return f;
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(f); } catch {
    if (aceito && f.size <= MAX_FOTO_BYTES) return f;
    throw new Error(`Não foi possível abrir "${f.name}". Use uma foto JPG, PNG ou WebP.`);
  }
  const { w, h } = dimensoesReduzidas(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) { bmp.close(); return f; }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) return f;
  return new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}
