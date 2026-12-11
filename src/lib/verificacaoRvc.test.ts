import { describe, expect, it } from 'vitest';
import { ehCodigoRvc, enderecoConferencia, hashDoArquivo } from './verificacaoRvc';

describe('verificação pública do RVC', () => {
  it('reconhece o código do relatório e não confunde com os documentos de empresa', () => {
    expect(ehCodigoRvc('DAF9-E93E')).toBe(true);
    expect(ehCodigoRvc(' daf9-e93e ')).toBe(true);
    expect(ehCodigoRvc('A1B2C3D4E1')).toBe(false);
    expect(ehCodigoRvc('DAF9E93E')).toBe(false);
  });
  it('endereço de conferência sem protocolo, como vai impresso', () => {
    expect(enderecoConferencia('https://cadex-niteroi.vercel.app/', 'DAF9-E93E')).toBe('cadex-niteroi.vercel.app/documento/DAF9-E93E');
  });
  it('hash do arquivo é o SHA-256 dos bytes', async () => {
    expect(await hashDoArquivo(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
