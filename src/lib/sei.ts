import { CONSULTA_SEI } from './servicosExternos';

/** Preserva a numeração original: não converte processos antigos para um formato SEI fictício. */
export function numeroProcesso(numero: string | null | undefined): string | null {
  const texto = numero?.trim().replace(/\s+/g, ' ');
  return texto && texto.length <= 120 && /\d/.test(texto) && /^[A-Za-z0-9./ -]+$/.test(texto) ? texto : null;
}

export function urlProcessoSei(numero: string | null | undefined): string | null {
  return numeroProcesso(numero) ? CONSULTA_SEI : null;
}
