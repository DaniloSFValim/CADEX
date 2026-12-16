import { describe, expect, it } from 'vitest';
import { resolverDesafio, zerosIniciais } from './provaTrabalho';
import * as servidor from '../../supabase/functions/pedido-acesso/desafio';

describe('captcha do pedido de acesso (prova de trabalho)', () => {
  it('conta os zeros iniciais como o servidor', () => {
    for (const bytes of [[0, 0, 1], [0, 0x80], [0x0f], [0, 0, 0, 0], [0x01, 0xff]]) {
      const h = new Uint8Array(bytes);
      expect(zerosIniciais(h)).toBe(servidor.zerosIniciais(h));
    }
    expect(zerosIniciais(new Uint8Array([0, 0x10]))).toBe(11);
  });

  it('o servidor aceita a solução achada pelo navegador, uma vez e no prazo', async () => {
    const chave = await servidor.chaveDeDesafio('segredo-de-teste');
    const agora = 1_800_000_000;
    // Dificuldade real (18 bits) leva ~1 s; o teste usa a mesma, para provar que cabe.
    const d = await servidor.criarDesafio(chave, agora);
    expect(d.bits).toBe(servidor.BITS);
    const nonce = await resolverDesafio(d.desafio, d.bits);
    const ok = await servidor.conferirSolucao(chave, d.desafio, nonce, agora + 5);
    expect(ok).toEqual({ assinatura: d.desafio.split('.')[4], expira: agora + servidor.VALIDADE_SEGUNDOS });

    // Vencido, nonce errado, desafio adulterado ou de outra chave: recusa.
    expect(await servidor.conferirSolucao(chave, d.desafio, nonce, d.expira)).toBeNull();
    let errado = Number(nonce) + 1;
    while (await servidor.conferirSolucao(chave, d.desafio, String(errado), agora)) errado++;
    expect(await servidor.conferirSolucao(chave, d.desafio, String(errado), agora)).toBeNull();
    const facil = d.desafio.replace(`.${d.bits}.`, '.1.');
    expect(await servidor.conferirSolucao(chave, facil, nonce, agora)).toBeNull();
    const outra = await servidor.chaveDeDesafio('outro-segredo');
    expect(await servidor.conferirSolucao(outra, d.desafio, nonce, agora)).toBeNull();
    expect(await servidor.conferirSolucao(chave, d.desafio, 'abc', agora)).toBeNull();
    expect(await servidor.conferirSolucao(chave, 123, nonce, agora)).toBeNull();
  }, 60_000);

  it('para quando a página cancela', async () => {
    const c = new AbortController();
    c.abort();
    await expect(resolverDesafio('v1.x', 30, c.signal)).rejects.toThrow('cancelada');
  });
});
