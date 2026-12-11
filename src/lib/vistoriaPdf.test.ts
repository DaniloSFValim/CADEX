import { describe, expect, it } from 'vitest';
import { TOPO_CONTINUACAO, blocosComplementares, resumoFolhas, tituloFolhaFotos, detalhesEmissao, dataHoraEmissao, textoLegenda, dataExtenso, diaSemana, encaixeConter, formarLinhas, gerarVistoriaPdf, hashRelatorio, nomeArquivoRvc, paginarFotos } from './vistoriaPdf';
import { CAMPOS_VAZIOS } from './vistoriaCampos';
import type { VistoriaIa } from './vistoriaIa';
const v: VistoriaIa = { ...CAMPOS_VAZIOS, id: '00000000-0000-4000-8000-000000000001', numero: 128, tipo: 'rotina', licenca_id: null, local: 'Rua da Conceição', descricao: 'Vala aberta sem proteção.', fotos: [], legendas: [], status: 'concluida', relatorio: null, modelo: null, erro: null, criado_em: '2026-11-10T15:00:00Z', atualizado_em: '2026-11-10T15:00:00Z', concluido_em: null, data_relatorio: '2026-11-10', emissoes: 0 };
/** Foto deitada 4:3. */
const px43 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAADklEQVR4nGNoQAIMODkAXzYSAY5zHKsAAAAASUVORK5CYII=';
/** Foto em pé 3:4. */
const px34 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAADklEQVR4nGNogAEGvCwAaDcSAR39xeEAAAAASUVORK5CYII=';
/** Área de fotos de uma folha A4 retrato abaixo do cabeçalho (mm). */
const AREA = { largura: 180, altura: 195 };
const PE = 3 / 4; const DEITADA = 4 / 3;
const todas = (f: ReturnType<typeof paginarFotos>) => f.flatMap((x) => x.linhas.flatMap((l) => l.itens));
describe('Relatório fotográfico (RVC)', () => {
  it('gera PDF sem fotos', async () => {
    expect((await (await gerarVistoriaPdf(v)).text()).startsWith('%PDF-')).toBe(true);
  });
  const paginas = (t: string) => (t.match(/\/Type \/Page\n/g) ?? []).length;
  it('foto inteira dentro do quadro, centralizada e sem distorção', () => {
    for (const [sw, sh] of [[3000, 4000], [4000, 3000], [1000, 1000]]) {
      const e = encaixeConter(sw, sh, 80, 60);
      expect(e.x).toBeGreaterThanOrEqual(-1e-9); expect(e.y).toBeGreaterThanOrEqual(-1e-9);
      expect(e.x + e.w).toBeLessThanOrEqual(80 + 1e-9); expect(e.y + e.h).toBeLessThanOrEqual(60 + 1e-9);
      expect(e.w / e.h).toBeCloseTo(sw / sh, 6);
    }
    expect(encaixeConter(3000, 4000, 80, 60)).toEqual({ x: 17.5, y: 0, w: 45, h: 60 });
  });
  it('agrupa em pé com em pé e deitada com deitada, independente da ordem enviada', () => {
    expect(formarLinhas([PE, DEITADA, PE, DEITADA])).toEqual([[0, 2], [1, 3]]);
    expect(formarLinhas([DEITADA, PE, DEITADA])).toEqual([[0, 2], [1]]);
    expect(formarLinhas([PE, DEITADA])).toEqual([[0, 1]]);
  });
  it('mistura fotos em pé e deitadas na mesma folha', () => {
    const f = paginarFotos([PE, PE, DEITADA, DEITADA], AREA);
    expect(f).toHaveLength(1);
    expect(f[0].linhas.map((l) => l.itens)).toEqual([[0, 1], [2, 3]]);
  });
  it('usa menos folhas: 6 deitadas cabem numa folha; 4 em pé por folha', () => {
    expect(paginarFotos(Array(6).fill(DEITADA), AREA).map((f) => f.fotos)).toEqual([6]);
    expect(paginarFotos(Array(8).fill(PE), AREA).map((f) => f.fotos)).toEqual([4, 4]);
    expect(paginarFotos([], AREA)).toEqual([]);
  });
  it('nenhuma folha passa da área útil e toda foto aparece uma única vez', () => {
    const props = [PE, DEITADA, DEITADA, PE, 1, PE, DEITADA, 16 / 9, PE, 9 / 16, DEITADA];
    const f = paginarFotos(props, AREA);
    for (const folha of f) expect(folha.linhas.reduce((t, l) => t + l.altura, 0)).toBeLessThanOrEqual(AREA.altura + 1e-6);
    expect([...todas(f)].sort((a, b) => a - b)).toEqual(props.map((_, i) => i));
    expect(f.map((x) => x.inicio)).toEqual(f.map((_, i) => f.slice(0, i).reduce((t, y) => t + y.fotos, 0)));
  });
  it('todas as folhas em retrato e a última é de informações complementares', async () => {
    const texto = await (await gerarVistoriaPdf({ ...v, fotos: Array(6).fill('x') }, Array(6).fill(px43))).text();
    expect(paginas(texto)).toBe(2);
    expect(texto).not.toMatch(/MediaBox \[0 0 841/);
    expect(texto).toContain('Informa');
    expect(texto).not.toContain('DESPACHO');
  });
  it('legenda acompanha a sua foto após a reorganização', async () => {
    const f = paginarFotos([DEITADA, PE, DEITADA], AREA);
    expect(todas(f)).toEqual([0, 2, 1]);
  });
  it('cada foto mantém no PDF o número do formulário, mesmo reagrupada por formato', async () => {
    // Formulário: 1 deitada, 2 em pé, 3 deitada. O PDF põe as deitadas juntas (1 e 3) e a em pé depois.
    const texto = await (await gerarVistoriaPdf({ ...v, fotos: ['a', 'b', 'c'], legendas: ['Fachada', 'Poste', 'Meio-fio'] },
      [px43, px34, px43])).text();
    // No PDF o travessão vira um byte só e os parênteses da faixa vêm escapados.
    const legendas = [...texto.matchAll(/\(Foto (\d+) . ([^)]*)\)/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(legendas).toEqual(['1 Fachada', '3 Meio-fio', '2 Poste']);
    expect(texto).toContain('Fotos \\(03 de 03\\)');
  });
  it('faixa da folha mostra as fotos da folha e o total do relatório', () => {
    expect(tituloFolhaFotos(6, 10)).toBe('Fotos (06 de 10)');
    expect(tituloFolhaFotos(12, 120)).toBe('Fotos (12 de 120)');
  });
  it('resumo da pré-visualização mostra o total e quantas fotos vão em cada folha', () => {
    const f = paginarFotos(Array(10).fill(PE), AREA);
    const r = resumoFolhas(f);
    expect(r).toContain('10 fotos em');
    expect(r).toContain(`(${f.map((x) => x.fotos).join(' + ')})`);
    expect(resumoFolhas([])).toBe('informações complementares (1 folha, retrato)');
    expect(resumoFolhas(paginarFotos([DEITADA], AREA))).toBe('1 foto em 1 folha + informações complementares (2 folhas, retrato)');
  });
  it('cabeçalho traz os campos do modelo', async () => {
    const texto = await (await gerarVistoriaPdf(v)).text();
    for (const c of ['Subsecretaria de Servi', 'Relat', 'Dia da semana', 'Processo', 'Demanda', 'Prazo decorrido', 'Prazo a vencer', 'Demandante', 'Resp. Vist', 'Coordenadas']) expect(texto).toContain(c);
  });
  it('hash muda quando o conteúdo muda', async () => {
    const a = await hashRelatorio(v);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashRelatorio({ ...v, descricao: 'Outro texto.' })).not.toBe(a);
    expect(await hashRelatorio({ ...v, data_relatorio: '2026-11-09' })).not.toBe(a);
  });
  it('data e dia da semana do cabeçalho vêm da data do relatório, não da criação', async () => {
    const texto = await (await gerarVistoriaPdf({ ...v, data_relatorio: '2026-11-05' })).text();
    expect(texto).toContain('05/11/2026');
    expect(texto).toContain('Quinta-Feira');
  });
  it('escreve data como no modelo', () => {
    expect(diaSemana(v.criado_em)).toBe('Terça-Feira');
    expect(dataExtenso(v.criado_em)).toBe('10 de novembro de 2026');
  });
  it('nomeia arquivo com número e processo', () => expect(nomeArquivoRvc({ ...v, processo_sei: 'NIT-050120/001158/2026' })).toBe('RVC-128-NIT-050120_001158_2026.pdf'));
  it('legenda numerada', () => expect(textoLegenda(3, ' Vista geral ')).toBe('Foto 3 – Vista geral'));
  it('primeira folha tem menos espaço (cabeçalho completo); as seguintes cabem mais fotos', () => {
    const f = paginarFotos(Array(12).fill(DEITADA), { largura: 180, altura: 240 }, 195);
    expect(f[0].linhas.reduce((t, l) => t + l.altura, 0)).toBeLessThanOrEqual(195 + 1e-6);
    expect(f.length).toBeGreaterThanOrEqual(2);
    expect(f[1].fotos).toBeGreaterThanOrEqual(f[0].fotos);
    expect(todas(f).sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  });
  it('folhas seguintes não repetem cabeçalho: o conteúdo começa no topo da área útil', () => {
    expect(TOPO_CONTINUACAO).toBeLessThan(20);
  });
  it('informações complementares omitem parecer e empresa vazios', () => {
    const b = blocosComplementares({ ...v, descricao: 'Buraco', parecer_fiscal: '', empresa_nome: '' });
    expect(b.map(([t]) => t)).toEqual(['Tipo de vistoria', 'Fatos verificados']);
    expect(b[0][1]).toBe('Fiscalização de rotina');
    expect(blocosComplementares({ ...v, descricao: ' ' })[1][1]).toBe('Não informado');
  });
  it('informações complementares trazem o responsável pela vistoria com cargo e matrícula', () => {
    const b = blocosComplementares({ ...v, tipo: 'drenagem', resp_nome: 'Ana Souza', resp_cargo: 'Fiscal de Posturas', resp_matricula: '123.456-7' });
    expect(b[0]).toEqual(['Tipo de vistoria', 'Vistoria de drenagem']);
    expect(b.at(-1)).toEqual(['Responsável pela vistoria', 'Ana Souza · Fiscal de Posturas · Matrícula 123.456-7']);
    expect(blocosComplementares({ ...v, resp_nome: 'Ana Souza' }).at(-1)).toEqual(['Responsável pela vistoria', 'Ana Souza']);
  });
  it('rodapé traz data e hora com segundos, IP, emissor e código', () => {
    const e = { emitido_em: '2026-12-04T19:15:32Z', ip: '200.1.2.3', emissor_nome: 'Bino', codigo_verificacao: 'AB12-CD34' };
    expect(dataHoraEmissao(e.emitido_em)).toBe('04/12/2026 16:15:32 (horário de Brasília)');
    const t = detalhesEmissao(e, v.criado_em);
    for (const p of ['16:15:32', 'IP 200.1.2.3', 'por Bino', 'Código AB12-CD34']) expect(t).toContain(p);
    expect(detalhesEmissao({ ...e, ip: null }, v.criado_em)).toContain('IP não identificado');
  });
});
