import { describe, expect, it } from 'vitest';
import { assinaturaRvc, demandaRvc, textoComplementar, resumoFolhas, tituloFolhaFotos, detalhesEmissao, dataHoraEmissao, textoLegenda, dataExtenso, diaSemana, encaixeConter, formarLinhas, gerarVistoriaPdf, hashRelatorio, nomeArquivoRvc, paginarFotos } from './vistoriaPdf';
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
    const texto = await (await gerarVistoriaPdf({ ...v, fotos: Array(6).fill('x') }, Array(6).fill(px43), undefined, undefined, 'reserva')).text();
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
      [px43, px34, px43], undefined, undefined, 'reserva')).text();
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
    const texto = await (await gerarVistoriaPdf(v, [], undefined, undefined, 'reserva')).text();
    for (const c of ['Subsecretaria de Servi', 'Relat', 'Dia da semana', 'Processo', 'Demanda', 'Prazo decorrido', 'Prazo a vencer', 'Demandante', 'Resp. Vist', 'Coordenadas']) expect(texto).toContain(c);
  });
  it('hash muda quando o conteúdo muda', async () => {
    const a = await hashRelatorio(v);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashRelatorio({ ...v, descricao: 'Outro texto.' })).not.toBe(a);
    expect(await hashRelatorio({ ...v, data_relatorio: '2026-11-09' })).not.toBe(a);
  });
  it('data e dia da semana do cabeçalho vêm da data do relatório, não da criação', async () => {
    const texto = await (await gerarVistoriaPdf({ ...v, data_relatorio: '2026-11-05' }, [], undefined, undefined, 'reserva')).text();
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
  it('demanda do cabeçalho cai no tipo da vistoria quando vazia', () => {
    expect(demandaRvc({ demanda: '  ', tipo: 'operacao_fiscalizacao' })).toBe('Operação de Fiscalização');
    expect(demandaRvc({ demanda: 'Ofício 12/2026', tipo: 'drenagem' })).toBe('Ofício 12/2026');
  });
  it('informações complementares: só os fatos e, em parágrafo seguinte, o parecer', () => {
    expect(textoComplementar({ descricao: ' Buraco na calçada. ', parecer_fiscal: '' })).toBe('Buraco na calçada.');
    expect(textoComplementar({ descricao: 'Buraco.', parecer_fiscal: ' Notificar a empresa. ' })).toBe('Buraco.\n\nNotificar a empresa.');
    expect(textoComplementar({ descricao: ' ', parecer_fiscal: '' })).toBe('Não informado');
  });
  it('assinatura de quem gerou o relatório, com cargo e matrícula da emissão', () => {
    const e = { emitido_em: '2026-12-10T19:37:00Z', ip: null, emissor_nome: 'Leandro Faria', codigo_verificacao: 'DAF9-E93E', emissor_cargo: 'Assistente A', emissor_matricula: '1245910-0' };
    expect(assinaturaRvc(e)).toEqual({
      nome: 'Leandro Faria', funcao: 'Assistente A · Matrícula 1245910-0',
      autenticacao: 'Emitido e registrado no CADEX em 10/12/2026 16:37:00 (horário de Brasília) · Código DAF9-E93E',
    });
    expect(assinaturaRvc({ ...e, emissor_cargo: null, emissor_matricula: ' ' }).funcao).toBe('');
    expect(assinaturaRvc(undefined).autenticacao).toBe('Emissão não registrada');
  });
  it('o parecer impresso entra no hash de autenticação', async () => {
    expect(await hashRelatorio({ ...v, parecer_fiscal: 'Notificar.' })).not.toBe(await hashRelatorio({ ...v, parecer_fiscal: '' }));
  });
  it('folhas em ordem do formulário: 30 fotos deitadas saem 1, 2, 3… sem embaralhar', () => {
    const props = Array.from({ length: 30 }, (_, i) => DEITADA + (i % 5) * 0.03);
    expect(todas(paginarFotos(props, { largura: 180, altura: 240 }, 195))).toEqual([...Array(30).keys()]);
  });
  it('última folha leva só o campo complementar e a assinatura; topo com brasão e órgão em todas as folhas', async () => {
    const e = { emitido_em: '2026-12-10T19:37:00Z', ip: '1.2.3.4', emissor_nome: 'Leandro Faria', codigo_verificacao: 'DAF9-E93E', emissor_cargo: 'Assistente A', emissor_matricula: '1245910-0' };
    const texto = await (await gerarVistoriaPdf({ ...v, empresa_nome: 'Empresa X', resp_nome: 'Ana', parecer_fiscal: 'Notificar.', fotos: Array(12).fill('x') },
      Array(12).fill(px43), undefined, e, 'reserva')).text();
    const n = paginas(texto);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(texto.match(/PREFEITURA MUNICIPAL DE NITER/g)?.length).toBe(n);
    for (const t of ['(Leandro Faria)', 'Assistente A', 'Notificar.']) expect(texto).toContain(t);
    for (const t of ['TIPO DE VISTORIA', 'Empresa X', 'RESPONS']) expect(texto).not.toContain(t);
    // O CADEX registra a emissão; a assinatura é no SEI. O rodapé aponta para a conferência pública.
    expect(texto).not.toContain('Assinado eletronicamente');
    expect(texto).toContain('Emitido e registrado no CADEX');
    expect(texto).toContain('Confira a autenticidade em cadex-niteroi.vercel.app/documento/DAF9-E93E');
  });
  it('PDF usa a Public Sans do CADEX', async () => {
    const texto = await (await gerarVistoriaPdf(v)).text();
    expect(texto).toContain('/BaseFont /PublicSans');
  });
  it('rodapé traz data e hora com segundos, IP, emissor e código', () => {
    const e = { emitido_em: '2026-12-04T19:15:32Z', ip: '200.1.2.3', emissor_nome: 'Bino', codigo_verificacao: 'AB12-CD34' };
    expect(dataHoraEmissao(e.emitido_em)).toBe('04/12/2026 16:15:32 (horário de Brasília)');
    const t = detalhesEmissao(e, v.criado_em);
    for (const p of ['16:15:32', 'IP 200.1.2.3', 'por Bino', 'Código AB12-CD34']) expect(t).toContain(p);
    expect(detalhesEmissao({ ...e, ip: null }, v.criado_em)).toContain('IP não identificado');
  });
});
