import { describe, expect, it } from 'vitest';
import { dimensoesReduzidas, legendasDe, moverItem, problemaLegendas } from './vistoriaFotos';

describe('fotos da vistoria', () => {
  it('reordena subindo e descendo, sem sair dos limites', () => {
    expect(moverItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moverItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moverItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moverItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
  it('legenda até 120 caracteres, na ordem das fotos', () => {
    expect(problemaLegendas(['x'.repeat(120)])).toBeNull();
    expect(problemaLegendas(['x'.repeat(121)])).toMatch(/120/);
    expect(legendasDe([{ legenda: ' Vista geral ' }, { legenda: '' }])).toEqual(['Vista geral', '']);
  });
  it('reduz fotos grandes mantendo a proporção', () => {
    expect(dimensoesReduzidas(4032, 3024)).toEqual({ w: 2048, h: 1536 });
    expect(dimensoesReduzidas(800, 600)).toEqual({ w: 800, h: 600 });
  });
});
