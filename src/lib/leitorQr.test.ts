import { describe, expect, it } from 'vitest';
import { destinoQr } from './leitorQr';
const origem = 'https://cadex-niteroi.vercel.app';

describe('destinos públicos de QR Code', () => {
  it.each(['/licenca/abc-123', '/documento/ABC123', '/consulta/empresa/CADEX-OPE-2026-0001'])('abre %s sem alterar o caminho', (path) => {
    expect(destinoQr(`${origem}${path}`, origem)).toBe(path);
  });
  it('aceita o domínio oficial quando a leitura ocorre em outro endereço do CADEX', () => {
    expect(destinoQr(`${origem}/licenca/abc`, 'https://cadex.exemplo.gov.br')).toBe('/licenca/abc');
  });
  it.each(['https://invasor.test/licenca/abc', 'javascript:alert(1)', 'https://cadex-niteroi.vercel.app.invasor.test/licenca/abc', 'https://invasor@cadex-niteroi.vercel.app/licenca/abc', '//invasor.test/licenca/abc', '/admin', '/licenca/abc?redirect=https://invasor.test', '/licenca/abc#script', '/licenca/%2fadmin', '/licenca/../../admin', '/licenca/abc\\admin', 'otpauth://totp/CADEX?secret=privado'])('recusa conteúdo não reconhecido: %s', (qr) => {
    expect(destinoQr(qr, origem)).toBeNull();
  });
});
