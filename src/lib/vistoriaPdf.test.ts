import { describe, expect, it } from 'vitest';
import { textoLegenda, dataExtenso, diaSemana, gerarVistoriaPdf, nomeArquivoRvc, paginarFotos, recorteCobrir } from './vistoriaPdf';
import { CAMPOS_VAZIOS } from './vistoriaCampos';
import type { VistoriaIa } from './vistoriaIa';
const v: VistoriaIa = { ...CAMPOS_VAZIOS, id: '00000000-0000-4000-8000-000000000001', numero: 128, tipo: 'rotina', licenca_id: null, local: 'Rua da Conceição', descricao: 'Vala aberta sem proteção.', fotos: [], legendas: [], status: 'falhou', relatorio: null, modelo: null, erro: 'Sem cota', criado_em: '2026-11-10T15:00:00Z', atualizado_em: '2026-11-10T15:00:00Z', concluido_em: null };
describe('RVC', () => {
  it('exporta PDF mesmo quando a IA falha', async () => {
    const blob = await gerarVistoriaPdf(v);
    expect((await blob.text()).startsWith('%PDF-')).toBe(true);
  });
  it('escreve data como no modelo', () => {
    expect(diaSemana(v.criado_em)).toBe('Terça-Feira');
    expect(dataExtenso(v.criado_em)).toBe('10 de novembro de 2026');
  });
  it('seis fotos por folha', () => expect(paginarFotos([1, 2, 3, 4, 5, 6, 7]).map((p) => p.length)).toEqual([6, 1]));
  it('recorta foto larga pelas laterais e alta por cima/baixo, na proporção da célula', () => {
    expect(recorteCobrir(4000, 2000, 100, 100)).toEqual({ x: 1000, y: 0, w: 2000, h: 2000 });
    expect(recorteCobrir(1000, 3000, 200, 100)).toEqual({ x: 0, y: 1250, w: 1000, h: 500 });
  });
  it('nomeia arquivo com número e processo', () => expect(nomeArquivoRvc({ ...v, processo_sei: 'NIT-050120/001158/2026' })).toBe('RVC-128-NIT-050120_001158_2026.pdf'));
  it('legenda numerada abaixo da foto', () => {
    expect(textoLegenda(3, ' Vista geral ')).toBe('Foto 3 – Vista geral');
    expect(textoLegenda(1, '')).toBe('Foto 1');
  });
});
