// CADEX — captcha próprio do pedido de acesso: prova de trabalho, sem terceiros.
//
// O servidor entrega um desafio assinado (HMAC-SHA-256) que expira em 10 minutos.
// O navegador procura um número (nonce) tal que SHA-256("<desafio>:<nonce>") comece
// com `bits` zeros; o servidor confere a assinatura, a validade e o hash. Cada desafio
// vale uma vez: quem chama grava a assinatura em consumir_desafio_captcha.
//
// Módulo sem APIs do Deno (só Web Crypto): o teste unitário do front o importa para
// conferir que o resolvedor do navegador e este conferidor concordam.

const enc = new TextEncoder();
const VERSAO = 'v1';
export const VALIDADE_SEGUNDOS = 600;
/** Custo: em média 2^18 hashes, ~1 s num computador e alguns segundos num celular. */
export const BITS = 18;

export interface Desafio { desafio: string; bits: number; expira: number }

const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

function deHex(s: string) {
  const out = new Uint8Array(new ArrayBuffer(s.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Quantos bits zero há no começo do hash. */
export function zerosIniciais(h: Uint8Array): number {
  let n = 0;
  for (const b of h) {
    if (b === 0) { n += 8; continue; }
    return n + Math.clz32(b) - 24;
  }
  return n;
}

/** Chave própria do captcha, derivada do segredo do servidor (separação de domínio). */
export async function chaveDeDesafio(segredo: string): Promise<CryptoKey> {
  const mestre = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derivada = await crypto.subtle.sign('HMAC', mestre, enc.encode('cadex:pedido-acesso:captcha:v1'));
  return crypto.subtle.importKey('raw', derivada, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function criarDesafio(chave: CryptoKey, agora = Math.floor(Date.now() / 1000), bits = BITS): Promise<Desafio> {
  const expira = agora + VALIDADE_SEGUNDOS;
  const corpo = `${VERSAO}.${expira}.${hex(crypto.getRandomValues(new Uint8Array(16)))}.${bits}`;
  const assinatura = hex(await crypto.subtle.sign('HMAC', chave, enc.encode(corpo)));
  return { desafio: `${corpo}.${assinatura}`, bits, expira };
}

const FORMATO = /^v1\.(\d{10})\.([0-9a-f]{32})\.(\d{1,2})\.([0-9a-f]{64})$/;

/**
 * Confere a solução. Devolve a assinatura (identidade do desafio, para o uso único) e a
 * validade, ou null se qualquer coisa não conferir.
 */
export async function conferirSolucao(
  chave: CryptoKey, desafio: unknown, nonce: unknown, agora = Math.floor(Date.now() / 1000),
): Promise<{ assinatura: string; expira: number } | null> {
  if (typeof desafio !== 'string' || typeof nonce !== 'string' || !/^\d{1,12}$/.test(nonce)) return null;
  const m = FORMATO.exec(desafio);
  if (!m) return null;
  const expira = Number(m[1]);
  const bits = Number(m[3]);
  if (expira <= agora || expira > agora + VALIDADE_SEGUNDOS + 60) return null;
  if (bits < BITS || bits > 32) return null;
  const corpo = `${VERSAO}.${m[1]}.${m[2]}.${m[3]}`;
  const assinada = await crypto.subtle.verify('HMAC', chave, deHex(m[4]), enc.encode(corpo));
  if (!assinada) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${desafio}:${nonce}`)));
  if (zerosIniciais(h) < bits) return null;
  return { assinatura: m[4], expira };
}
