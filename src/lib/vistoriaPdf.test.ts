import { describe, expect, it } from 'vitest';
import { textoLegenda, dataExtenso, diaSemana, gerarVistoriaPdf, hashRelatorio, nomeArquivoRvc, paginarFotos, recorteCobrir, validarDistribuicaoFotos } from './vistoriaPdf';
import { CAMPOS_VAZIOS } from './vistoriaCampos';
import type { VistoriaIa } from './vistoriaIa';
const v: VistoriaIa = { ...CAMPOS_VAZIOS, id: '00000000-0000-4000-8000-000000000001', numero: 128, tipo: 'rotina', licenca_id: null, local: 'Rua da Conceição', descricao: 'Vala aberta sem proteção.', fotos: [], legendas: [], status: 'concluida', relatorio: null, modelo: null, erro: null, criado_em: '2026-11-10T15:00:00Z', atualizado_em: '2026-11-10T15:00:00Z', concluido_em: null };
const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
describe('Relatório fotográfico (RVC)', () => {
  it('gera PDF sem fotos', async () => {
    expect((await (await gerarVistoriaPdf(v)).text()).startsWith('%PDF-')).toBe(true);
  });
  const forma = (n: number) => paginarFotos(n)?.map((f) => [f.orientacao, f.fotos]) ?? null;
  it('cada folha tem exatamente 4 (retrato) ou 6 (paisagem) fotos', () => {
    expect(forma(4)).toEqual([['retrato', 4]]);
    expect(forma(6)).toEqual([['paisagem', 6]]);
    expect(forma(8)).toEqual([['retrato', 4], ['retrato', 4]]);
    expect(forma(10)).toEqual([['paisagem', 6], ['retrato', 4]]);
    expect(forma(14)).toEqual([['paisagem', 6], ['retrato', 4], ['retrato', 4]]);
    expect(paginarFotos(10)![1].inicio).toBe(6);
  });
  it('bloqueia totais que não fecham folhas completas', () => {
    for (const n of [1, 2, 3, 5, 7, 9]) {
      expect(paginarFotos(n)).toBeNull();
      expect(validarDistribuicaoFotos(n)).toMatch(/não é possível/);
    }
    expect(validarDistribuicaoFotos(10)).toBeNull();
  });
  it('não gera PDF com distribuição inválida', async () => {
    await expect(gerarVistoriaPdf({ ...v, fotos: Array(5).fill('x') }, Array(5).fill(px))).rejects.toThrow(/folhas completas/);
  });
  it('PDF de 6 fotos sai em paisagem, sem página de despacho', async () => {
    const texto = await (await gerarVistoriaPdf({ ...v, fotos: Array(6).fill('x') }, Array(6).fill(px))).text();
    expect((texto.match(/\/Type \/Page\n/g) ?? []).length).toBe(1);
    expect(texto).toMatch(/MediaBox \[0 0 841\.8\d* 595\.2\d*\]/);
    expect(texto).not.toContain('DESPACHO');
  });
  it('PDF de 4 fotos sai em retrato', async () => {
    const texto = await (await gerarVistoriaPdf({ ...v, fotos: Array(4).fill('x') }, Array(4).fill(px))).text();
    expect(texto).toMatch(/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/);
  });
  it('hash muda quando o conteúdo muda', async () => {
    const a = await hashRelatorio(v);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashRelatorio({ ...v, descricao: 'Outro texto.' })).not.toBe(a);
  });
  it('escreve data como no modelo', () => {
    expect(diaSemana(v.criado_em)).toBe('Terça-Feira');
    expect(dataExtenso(v.criado_em)).toBe('10 de novembro de 2026');
  });
  it('recorta foto na proporção da célula', () => {
    expect(recorteCobrir(4000, 2000, 100, 100)).toEqual({ x: 1000, y: 0, w: 2000, h: 2000 });
  });
  it('nomeia arquivo com número e processo', () => expect(nomeArquivoRvc({ ...v, processo_sei: 'NIT-050120/001158/2026' })).toBe('RVC-128-NIT-050120_001158_2026.pdf'));
  it('legenda numerada', () => expect(textoLegenda(3, ' Vista geral ')).toBe('Foto 3 – Vista geral'));
});
