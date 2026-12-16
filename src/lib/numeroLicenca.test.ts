import { describe, expect, it } from 'vitest';
import { anoDoNumero, erroNumeroDigitado, MENSAGEM_NUMERO_DO_CADEX, numeracaoAutomatica, numeroDoCadex } from './numeroLicenca';

describe('número da licença', () => {
  it('o CADEX numera a partir de 01/01/2027', () => {
    expect(numeracaoAutomatica('2026-12-31')).toBe(false);
    expect(numeracaoAutomatica('2027-01-01')).toBe(true);
  });

  it('lê o ano só de número no padrão', () => {
    expect(anoDoNumero(' 084/2026 ')).toBe(2026);
    expect(anoDoNumero('1000/2027')).toBe(2027);
    expect(anoDoNumero('84/2026')).toBeNull();
    expect(anoDoNumero(null)).toBeNull();
    expect(numeroDoCadex('001/2027')).toBe(true);
    expect(numeroDoCadex('237/2026')).toBe(false);
  });

  it('número de 2027 em diante não se digita; de 2026 para trás, sim', () => {
    expect(erroNumeroDigitado('001/2027', null)).toBe(MENSAGEM_NUMERO_DO_CADEX);
    expect(erroNumeroDigitado('238/2026', null)).toBeNull();
    expect(erroNumeroDigitado('', null)).toBeNull();
  });

  it('o número gerado não muda nem some, mas regravar o mesmo passa', () => {
    expect(erroNumeroDigitado('006/2027', '006/2027')).toBeNull();
    expect(erroNumeroDigitado('007/2027', '006/2027')).toBe('O número gerado pelo CADEX não muda.');
    expect(erroNumeroDigitado('', '006/2027')).toBe('O número gerado pelo CADEX não muda.');
    expect(erroNumeroDigitado('100/2026', '006/2027')).toBe('O número gerado pelo CADEX não muda.');
  });
});
