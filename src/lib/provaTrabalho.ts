/**
 * Captcha próprio do pedido de acesso (prova de trabalho): acha um número tal que
 * SHA-256("<desafio>:<número>") comece com `bits` zeros. O desafio vem assinado da Edge
 * Function pedido-acesso (supabase/functions/pedido-acesso/desafio.ts), que confere a
 * resposta. Nada sai do navegador além do número achado.
 */
const enc = new TextEncoder();

/** Quantos bits zero há no começo do hash. */
export function zerosIniciais(h: Uint8Array): number {
  let n = 0;
  for (const b of h) {
    if (b === 0) { n += 8; continue; }
    return n + Math.clz32(b) - 24;
  }
  return n;
}

/** Procura em lotes (o navegador continua respondendo entre um lote e outro). */
export async function resolverDesafio(desafio: string, bits: number, sinal?: AbortSignal, lote = 1000): Promise<string> {
  if (!Number.isInteger(bits) || bits < 1 || bits > 32) throw new Error('Desafio inválido.');
  const prefixo = `${desafio}:`;
  for (let base = 0; base < 1e12; base += lote) {
    if (sinal?.aborted) throw new DOMException('Verificação cancelada.', 'AbortError');
    const hashes = await Promise.all(
      Array.from({ length: lote }, (_, i) => crypto.subtle.digest('SHA-256', enc.encode(prefixo + (base + i)))),
    );
    for (let i = 0; i < lote; i++) {
      if (zerosIniciais(new Uint8Array(hashes[i])) >= bits) return String(base + i);
    }
  }
  throw new Error('Desafio sem solução.');
}
