import { describe, expect, it } from 'vitest';
import { anosDasObras, chaveNome, papelNasObras, participacaoEmObras, nomeNoMapa, barraNoAno, filtrarObras, filtrarPainel, fracaoDoAno, obraNoAno, obraNoMes, obrasNoMes, obrasParaGeoJSON, obrasParaMapa, obrasSemLocalizacao, pontosDeCalor, temLocalizacao, type ObraPublica } from './obras';

const obra = (o: Partial<ObraPublica>): ObraPublica => ({
  codigo: 'c1', setor: 'telecom', numero: '001/2026', tipos_obra: ['vala'], tipo_intervencao: 'obra', origem: 'concessionaria', escopo: 'Rede', inicio_previsto: '2026-10-01',
  fim_previsto: '2026-10-30', situacao: 'vigente', executora: 'Rede Fibra',
  contratante: 'Oi', trechos: [{ logradouro: 'Rua Mem de Sá', bairro: 'Icaraí', inicio: [-43.11, -22.905], fim: null }],
  ...o,
});

const obras = [
  obra({}),
  obra({ codigo: 'c2', numero: '045/2022', inicio_previsto: '2022-03-20', fim_previsto: '2022-04-20', situacao: 'encerrada', executora: 'Antiga Ltda.',
         trechos: [{ logradouro: 'Rua da Conceição', bairro: 'Centro', inicio: [-43.12, -22.89], fim: [-43.121, -22.891] }] }),
  obra({ codigo: 'c3', numero: '050/2026', situacao: 'aguardando_inicio' }),
  obra({ codigo: 'c4', numero: '060/2025', inicio_previsto: '2025-05-01', fim_previsto: '2025-06-01', situacao: 'cancelada' }),
];

describe('filtro do mapa', () => {
  it('abre nas vigentes e a começar', () => {
    expect(filtrarObras(obras, { situacao: 'vigentes', ano: '', busca: '' }).map((o) => o.codigo)).toEqual(['c1', 'c3']);
  });
  it('mostra todas, por ano e por busca', () => {
    expect(filtrarObras(obras, { situacao: 'todas', ano: '', busca: '' })).toHaveLength(4);
    expect(filtrarObras(obras, { situacao: 'todas', ano: '2022', busca: '' }).map((o) => o.codigo)).toEqual(['c2']);
    expect(filtrarObras(obras, { situacao: 'todas', ano: '', busca: 'conceição' }).map((o) => o.codigo)).toEqual(['c2']);
    expect(filtrarObras(obras, { situacao: 'todas', ano: '', busca: 'antiga' }).map((o) => o.codigo)).toEqual(['c2']);
  });
  it('lista os anos de início previsto, do mais recente', () => {
    expect(anosDasObras(obras)).toEqual(['2026', '2025', '2022']);
  });
});

describe('GeoJSON do mapa', () => {
  it('trecho com fim vira linha; sem fim, ponto; em [lng, lat]', () => {
    const fc = obrasParaGeoJSON(obras.slice(0, 2));
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].geometry).toEqual({ type: 'Point', coordinates: [-43.11, -22.905] });
    expect(fc.features[1].geometry).toEqual({ type: 'LineString', coordinates: [[-43.12, -22.89], [-43.121, -22.891]] });
    expect(fc.features[1].properties).toMatchObject({ codigo: 'c2', situacao: 'encerrada', logradouro: 'Rua da Conceição' });
  });
});

describe('registros incompletos não derrubam o mapa', () => {
  // Reproduz o defeito: licença cancelada pode não ter período, e o filtro de ano
  // fazia `null.startsWith(...)`, o que quebrava a página inteira para todos os visitantes.
  const incompleta = obra({ codigo: 'c9', situacao: 'cancelada', inicio_previsto: null, fim_previsto: null });

  it('lista de anos e filtros toleram datas ausentes', () => {
    const todas = [...obras, incompleta];
    expect(() => anosDasObras(todas)).not.toThrow();
    expect(anosDasObras(todas)).toEqual(['2026', '2025', '2022']);
    expect(filtrarObras(todas, { situacao: 'todas', ano: '', busca: '' })).toHaveLength(5);
    expect(filtrarObras(todas, { situacao: 'todas', ano: '2026', busca: '' }).map((o) => o.codigo)).not.toContain('c9');
  });

  it('trecho sem coordenada utilizável não é desenhado nem inventado, e a obra é marcada sem localização', () => {
    const sem = obra({ codigo: 'c8', trechos: [{ logradouro: 'Rua X', bairro: null, inicio: [NaN, NaN], fim: null }] });
    const vazia = obra({ codigo: 'c7', trechos: [] });
    expect(obrasParaGeoJSON([sem, vazia]).features).toHaveLength(0);
    expect(temLocalizacao(sem)).toBe(false);
    expect(temLocalizacao(vazia)).toBe(false);
    expect(temLocalizacao(obra({}))).toBe(true);
  });
});

describe('tipo e origem da intervenção', () => {
  const lista = [
    obra({ codigo: 'o1' }),
    obra({ codigo: 'o2', tipo_intervencao: 'servico' }),
    obra({ codigo: 'o3', origem: 'municipio', contratante: 'SMO' }),
    obra({ codigo: 'o4', origem: 'autarquia', tipo_intervencao: 'servico' }),
  ];
  const f = (extra: object) => filtrarObras(lista, { situacao: 'todas', ano: '', busca: '', ...extra }).map((o) => o.codigo);
  it('filtra por obra ou serviço e por origem, e os dois se combinam', () => {
    expect(f({ intervencao: 'servico' })).toEqual(['o2', 'o4']);
    expect(f({ origem: 'municipio' })).toEqual(['o3']);
    expect(f({ origem: 'autarquia', intervencao: 'servico' })).toEqual(['o4']);
    expect(f({ origem: 'autarquia', intervencao: 'obra' })).toEqual([]);
  });
  it('o balão do mapa recebe tipo, origem, descrição, contratante e período', () => {
    const p = obrasParaGeoJSON([lista[2]]).features[0].properties!;
    expect(p).toMatchObject({ tipo_intervencao: 'obra', origem: 'municipio', contratante: 'SMO', escopo: 'Rede',
      inicio_previsto: '2026-10-01', fim_previsto: '2026-10-30' });
  });
});

describe('fim igual ao início', () => {
  it('vira ponto, porque a linha de comprimento zero não aparece no mapa', () => {
    const fc = obrasParaGeoJSON([obra({ trechos: [{ logradouro: 'Av. X', bairro: null, inicio: [-43.11156, -22.907928], fim: [-43.11156, -22.907928] }] })]);
    expect(fc.features[0].geometry).toEqual({ type: 'Point', coordinates: [-43.11156, -22.907928] });
  });
});

describe('faixa do tempo', () => {
  it('fração do ano: 1º de janeiro é 0, e o meio do ano fica perto de 0,5', () => {
    expect(fracaoDoAno('2026-01-01', 2026)).toBe(0);
    expect(fracaoDoAno('2026-07-02', 2026)).toBeCloseTo(0.5, 1);
  });
  it('barra de uma obra dentro do ano', () => {
    const b = barraNoAno({ inicio_previsto: '2026-04-01', fim_previsto: '2026-06-30' }, 2026)!;
    expect(b.esquerda).toBeCloseTo(fracaoDoAno('2026-04-01', 2026));
    expect(b.largura).toBeGreaterThan(0.2);
    expect(b.largura).toBeLessThan(0.3);
  });
  it('obra que começa antes e termina depois do ano é cortada nas bordas', () => {
    expect(barraNoAno({ inicio_previsto: '2025-06-01', fim_previsto: '2027-02-01' }, 2026)).toEqual({ esquerda: 0, largura: 1 });
  });
  it('fora do ano, sem período ou só com uma data: sem barra', () => {
    expect(barraNoAno({ inicio_previsto: '2024-01-01', fim_previsto: '2024-02-01' }, 2026)).toBeNull();
    expect(barraNoAno({ inicio_previsto: null, fim_previsto: '2026-02-01' }, 2026)).toBeNull();
    expect(barraNoAno({ inicio_previsto: '2026-02-01', fim_previsto: null }, 2026)).toBeNull();
  });
  it('obra de um dia só ainda aparece', () => {
    const b = barraNoAno({ inicio_previsto: '2026-03-10', fim_previsto: '2026-03-10' }, 2026)!;
    expect(b.largura).toBeGreaterThan(0);
  });
});

describe('obras por mês', () => {
  it('uma obra conta em todos os meses que cobre', () => {
    const meses = obrasNoMes([obra({ inicio_previsto: '2026-03-15', fim_previsto: '2026-05-02' })], 2026);
    expect(meses.map((m) => m.obras.length)).toEqual([0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('separa a contagem por situação', () => {
    const meses = obrasNoMes([
      obra({ codigo: 'a', inicio_previsto: '2026-01-01', fim_previsto: '2026-01-31', situacao: 'vigente' }),
      obra({ codigo: 'b', inicio_previsto: '2026-01-10', fim_previsto: '2026-02-10', situacao: 'encerrada' }),
    ], 2026);
    expect(meses[0].porSituacao).toEqual({ vigente: 1, encerrada: 1 });
    expect(meses[1].porSituacao).toEqual({ encerrada: 1 });
  });
  it('obra sem período, ou de outro ano, não entra em nenhum mês', () => {
    const meses = obrasNoMes([
      obra({ inicio_previsto: null, fim_previsto: '2026-02-01' }),
      obra({ inicio_previsto: '2024-01-01', fim_previsto: '2024-02-01' }),
    ], 2026);
    expect(meses.every((m) => m.obras.length === 0)).toBe(true);
  });
});

describe('área da intervenção no mapa', () => {
  const anel: [number, number][][] = [[[-43.105, -22.905], [-43.1, -22.905], [-43.1, -22.9], [-43.105, -22.905]]];

  it('trecho com área gera o polígono, além do ponto do trecho', () => {
    const com = obra({ trechos: [{ logradouro: 'Rua Área', bairro: null, inicio: [-43.105, -22.905], fim: null,
                                   area: { type: 'Polygon', coordinates: anel } }] });
    const tipos = obrasParaGeoJSON([com]).features.map((f) => f.geometry.type);
    expect(tipos).toEqual(['Polygon', 'Point']);
    expect(obrasParaGeoJSON([com]).features[0].properties?.situacao).toBe('vigente');
  });

  it('trecho sem área continua só com o ponto ou a linha', () => {
    expect(obrasParaGeoJSON([obra({})]).features.map((f) => f.geometry.type)).toEqual(['Point']);
  });
});

describe('filtro do painel', () => {
  const lista = [
    obra({ codigo: 'a', situacao: 'vigente', executora: 'Rede Fibra' }),
    obra({ codigo: 'b', situacao: 'aguardando_inicio', executora: 'Rede Fibra' }),
    obra({ codigo: 'c', situacao: 'encerrada', executora: 'Outra Ltda.' }),
  ];
  it('sem filtro devolve todas', () => {
    expect(filtrarPainel(lista, { situacao: null, executora: null })).toHaveLength(3);
  });
  it('vigentes inclui as que aguardam início e exclui as concluídas', () => {
    expect(filtrarPainel(lista, { situacao: 'vigentes', executora: null }).map((o) => o.codigo)).toEqual(['a', 'b']);
  });
  it('executora compara sem diferenciar maiúsculas e ignora espaços', () => {
    expect(filtrarPainel(lista, { situacao: null, executora: '  rede fibra ' }).map((o) => o.codigo)).toEqual(['a', 'b']);
  });
  it('os dois filtros se combinam', () => {
    expect(filtrarPainel(lista, { situacao: 'vigentes', executora: 'Outra Ltda.' })).toEqual([]);
  });
});

describe('mapa de calor', () => {
  const soma = (fc: ReturnType<typeof pontosDeCalor>) => fc.features.reduce((s, f) => s + (f.properties?.peso as number), 0);

  it('uma obra soma um peso, não um por trecho', () => {
    const cinco = obra({ trechos: Array.from({ length: 5 }, (_, i) => ({
      logradouro: `R${i}`, bairro: null, inicio: [-43.1 - i * 0.001, -22.9] as [number, number], fim: null,
    })) });
    expect(soma(pontosDeCalor([cinco]))).toBeCloseTo(1);
  });

  it('trecho com fim vira pontos ao longo da linha, então entra na mancha', () => {
    const linha = obra({ trechos: [{ logradouro: 'Av. Longa', bairro: null, inicio: [-43.1, -22.9], fim: [-43.1, -22.91], area: null }] });
    const fc = pontosDeCalor([linha]);
    expect(fc.features.length).toBeGreaterThan(10);
    expect(soma(fc)).toBeCloseTo(1);
  });

  it('vigente pesa mais que concluída', () => {
    const v = pontosDeCalor([obra({ situacao: 'vigente' })]);
    const c = pontosDeCalor([obra({ situacao: 'encerrada' })]);
    expect(soma(v)).toBeGreaterThan(soma(c));
  });

  it('filtra pelo ano do início previsto', () => {
    const lista = [obra({ inicio_previsto: '2025-03-01' }), obra({ codigo: 'x', inicio_previsto: '2026-01-10' })];
    expect(pontosDeCalor(lista, '2026').features).toHaveLength(1);
    expect(pontosDeCalor(lista).features).toHaveLength(2);
  });
});

describe('linha do tempo: obra no ano', () => {
  it('entra no ano quando o período toca qualquer dia dele', () => {
    const cruza = { inicio_previsto: '2025-12-20', fim_previsto: '2026-01-15' };
    expect(obraNoAno(cruza, 2025)).toBe(true);
    expect(obraNoAno(cruza, 2026)).toBe(true);
    expect(obraNoAno(cruza, 2024)).toBe(false);
    expect(obraNoAno(cruza, 2027)).toBe(false);
  });
  it('obra sem as duas datas não entra em nenhum ano', () => {
    expect(obraNoAno({ inicio_previsto: null, fim_previsto: '2026-05-01' }, 2026)).toBe(false);
  });
});

describe('linha do tempo: obra ativa no mês', () => {
  const base = { inicio_previsto: '2026-10-10', fim_previsto: '2026-11-20' };
  it('entra nos meses em que o período toca', () => {
    expect(obraNoMes(base, 2026, 9)).toBe(true);   // outubro
    expect(obraNoMes(base, 2026, 10)).toBe(true);  // novembro
    expect(obraNoMes(base, 2026, 8)).toBe(false);  // setembro
    expect(obraNoMes(base, 2026, 11)).toBe(false); // dezembro
  });
  it('obra que começa no último dia do mês entra nesse mês', () => {
    expect(obraNoMes({ inicio_previsto: '2026-10-31', fim_previsto: '2026-12-01' }, 2026, 9)).toBe(true);
  });
  it('sem período informado não entra no filtro', () => {
    expect(obraNoMes({ inicio_previsto: null, fim_previsto: '2026-11-20' }, 2026, 10)).toBe(false);
  });
});

describe('participacaoEmObras', () => {
  it('conta cada obra uma vez, mesmo quando a empresa executa e contrata a mesma', () => {
    const lista = [
      obra({ codigo: 'a1', executora: 'Águas', contratante: 'AGUAS ', situacao: 'encerrada' }),
      obra({ codigo: 'a2', executora: 'aguas', contratante: 'Águas', situacao: 'vigente' }),
      obra({ codigo: 'a3', executora: 'Outra', contratante: 'Águas', situacao: 'encerrada' }),
      obra({ codigo: 'a4', executora: 'Outra', contratante: 'Terceira', situacao: 'encerrada' }),
    ];
    expect(participacaoEmObras(lista, chaveNome('Águas'))).toEqual({ total: 3, vigentes: 1, executou: 2, contratou: 3, ambas: 2 });
    expect(participacaoEmObras(lista, '')).toMatchObject({ total: 0 });
  });

  it('usa o nome fantasia e, sem ele, a razão social, como no mapa', () => {
    expect(nomeNoMapa({ nome_fantasia: '  ', razao_social: 'X LTDA' })).toBe('X LTDA');
    expect(nomeNoMapa({ nome_fantasia: 'Fantasia', razao_social: 'X LTDA' })).toBe('Fantasia');
  });
});

describe('papelNasObras', () => {
  const p = (total: number, executou: number, contratou: number, ambas: number) => ({ total, vigentes: 0, executou, contratou, ambas });
  it('descreve o papel sem somar as funções', () => {
    expect(papelNasObras(p(75, 75, 75, 75))).toBe('contratou e executou todas');
    expect(papelNasObras(p(1, 1, 1, 1))).toBe('contratou e executou a obra');
    expect(papelNasObras(p(8, 4, 8, 4))).toBe('contratou 8 e executou 4 delas');
    expect(papelNasObras(p(6, 6, 2, 2))).toBe('executou 6 e contratou 2 delas');
    expect(papelNasObras(p(7, 5, 3, 1))).toBe('contratou 3 e executou 5 (1 nas duas funções)');
    expect(papelNasObras(p(7, 5, 2, 0))).toBe('contratou 2 e executou 5');
    expect(papelNasObras(p(12, 12, 0, 0))).toBe('como executora');
    expect(papelNasObras(p(3, 0, 3, 0))).toBe('como contratante');
    expect(papelNasObras(p(0, 0, 0, 0))).toBe('');
  });
});

describe('obrasParaMapa: agrupamentos contam licenças', () => {
  const base = { codigo: 'x', setor: 'agua', numero: '1', tipos_obra: [], tipo_intervencao: 'obra', origem: 'concessionaria', escopo: '', inicio_previsto: null, fim_previsto: null, situacao: 'vigente', executora: 'E', contratante: null } as unknown as ObraPublica;
  const pt = (lng: number) => ({ logradouro: 'R', bairro: null, inicio: [lng, -22.9] as [number, number], fim: null });
  const linha = { logradouro: 'R', bairro: null, inicio: [-43.1, -22.9] as [number, number], fim: [-43.09, -22.9] as [number, number] };
  const soma = (fc: ReturnType<typeof obrasParaMapa>) => fc.features.reduce((n, f) => n + Number(f.properties?.licenca ?? 0), 0);

  it('licença só com linha ainda conta uma vez', () => {
    expect(soma(obrasParaMapa([{ ...base, trechos: [linha] }]))).toBe(1);
  });
  it('licença com vários pontos conta uma vez', () => {
    expect(soma(obrasParaMapa([{ ...base, trechos: [pt(-43.1), pt(-43.05)] }]))).toBe(1);
  });
  it('licença sem coordenada não conta e é apontada como sem localização', () => {
    const sem = { ...base, trechos: [{ logradouro: 'R', bairro: null, inicio: [null, null] as unknown as [number, number], fim: null }] };
    expect(soma(obrasParaMapa([sem]))).toBe(0);
    expect(obrasSemLocalizacao([sem, { ...base, trechos: [linha] }])).toBe(1);
  });
});
