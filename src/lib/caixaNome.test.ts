import { describe, expect, it } from 'vitest';
import { caixaNome } from './caixaNome';

describe('caixaNome', () => {
  it('converte razão social toda em maiúsculas, mantendo siglas e conectivos', () => {
    expect(caixaNome('MUNDIVOX COMUNICAÇÕES LTDA')).toBe('Mundivox Comunicações Ltda');
    expect(caixaNome('CONSTRUTORA DA SILVA E FILHOS S/A')).toBe('Construtora da Silva e Filhos S/A');
    expect(caixaNome('AGUAS DE NITEROI')).toBe('Aguas de Niteroi');
  });

  it('não mexe em texto que já tem minúscula', () => {
    expect(caixaNome('Mundivox Comunicações Ltda')).toBe('Mundivox Comunicações Ltda');
    expect(caixaNome('CEG NaTurgy')).toBe('CEG NaTurgy');
  });

  it('trata vazio e nulo sem erro', () => {
    expect(caixaNome(null)).toBe('');
    expect(caixaNome(undefined)).toBe('');
    expect(caixaNome('')).toBe('');
  });

  it('não altera texto sem letras', () => {
    expect(caixaNome('12.345/0001-99')).toBe('12.345/0001-99');
  });
});
