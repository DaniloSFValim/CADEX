import { describe, expect, it } from 'vitest';
import { comunicacoesParaGeoJSON, filtrarComunicacoes, hojeNiteroi, naJanela, quandoServico, type ComunicacaoPublica } from './comunicacoesPublicas';

type Base = Omit<ComunicacaoPublica, 'tipo' | 'inicio_previsto' | 'fim_previsto'>;

const base: Base = {
  id: 'x', razao_social: 'Empresa', codigo_cadex: 'CADEX-OPE-2026-0001', tipo_servico: null, descricao: '', local_servico: 'Rua',
  inicio_lat: -22.9, inicio_lng: -43.1, fim_lat: null, fim_lng: null, ocorrido_em: null, comunicado_em: '2026-11-01T10:00:00Z',
};

function programado(inicio: string, fim: string): ComunicacaoPublica {
  return { ...base, tipo: 'programado', inicio_previsto: inicio, fim_previsto: fim };
}
function emergencia(inicio: string, fim: string): ComunicacaoPublica {
  return { ...base, tipo: 'emergencia', inicio_previsto: inicio, fim_previsto: fim };
}

const HOJE = '2026-11-09';

describe('hojeNiteroi', () => {
  it('usa o dia em Brasília mesmo quando já é outro dia em UTC', () => {
    // 2026-11-10 02:30 UTC = 2026-11-09 23:30 em Brasília.
    expect(hojeNiteroi(new Date('2026-11-10T02:30:00Z'))).toBe('2026-11-09');
  });
});

describe('filtro padrão do mapa: só o que acontece hoje', () => {
  it('mostra o programado de hoje e não o de amanhã', () => {
    const lista = [programado(HOJE, HOJE), programado('2026-11-10', '2026-11-10')];
    expect(filtrarComunicacoes(lista, false, HOJE)).toEqual([lista[0]]);
  });

  it('mostra um trecho que começa antes e termina depois de hoje', () => {
    const lista = [programado('2026-11-07', '2026-11-12')];
    expect(filtrarComunicacoes(lista, false, HOJE)).toEqual(lista);
  });

  it('a emergência de ontem some do padrão', () => {
    const lista = [emergencia('2026-11-08', '2026-11-08')];
    expect(filtrarComunicacoes(lista, false, HOJE)).toEqual([]);
  });
});

describe('filtro ampliado: janela de cada modalidade', () => {
  const AGORA = new Date('2026-11-09T15:00:00Z');

  it('programado: de 15 dias à frente até o dia seguinte ao fim', () => {
    expect(naJanela(programado(HOJE, HOJE), HOJE, AGORA)).toBe(true);
    expect(naJanela(programado('2026-11-24', '2026-11-24'), HOJE, AGORA)).toBe(true);
    expect(naJanela(programado('2026-11-25', '2026-11-25'), HOJE, AGORA)).toBe(false);
    expect(naJanela(programado('2026-11-06', '2026-11-08'), HOJE, AGORA)).toBe(true);
    expect(naJanela(programado('2026-11-06', '2026-11-07'), HOJE, AGORA)).toBe(false);
  });

  it('emergência: 24 horas do registro no CADEX, mesmo com o fato mais antigo', () => {
    const registrada = (iso: string) => ({ ...emergencia('2026-11-07', '2026-11-07'), comunicado_em: iso });
    expect(naJanela(registrada('2026-11-08T16:00:00Z'), HOJE, AGORA)).toBe(true);
    expect(naJanela(registrada('2026-11-08T14:00:00Z'), HOJE, AGORA)).toBe(false);
  });

  it('o filtro ampliado inclui o que o padrão esconde', () => {
    const lista = [programado('2026-11-15', '2026-11-15'), { ...emergencia('2026-11-05', '2026-11-05'), comunicado_em: '2026-11-09T10:00:00Z' }];
    expect(filtrarComunicacoes(lista, false, HOJE, AGORA)).toEqual([]);
    expect(filtrarComunicacoes(lista, true, HOJE, AGORA)).toEqual(lista);
  });
});

describe('comunicacoesParaGeoJSON', () => {
  it('desenha o caminho inteiro quando a empresa marcou vários pontos', () => {
    const caminho: [number, number][] = [[-43.0751, -22.9305], [-43.0749, -22.9308], [-43.0746, -22.9306]];
    const geo = comunicacoesParaGeoJSON([{ ...programado(HOJE, HOJE), trajeto: caminho, fim_lat: -22.9306, fim_lng: -43.0746 }]);
    expect(geo.features.map((f) => f.geometry.type)).toEqual(['Point', 'LineString']);
    expect((geo.features[1].geometry as { coordinates: unknown }).coordinates).toEqual(caminho);
  });

  it('sem caminho, liga o início ao fim', () => {
    const geo = comunicacoesParaGeoJSON([{ ...programado(HOJE, HOJE), fim_lat: -22.91, fim_lng: -43.11 }]);
    expect((geo.features[1].geometry as { coordinates: unknown }).coordinates).toEqual([[-43.1, -22.9], [-43.11, -22.91]]);
  });
});

describe('quandoServico', () => {
  it('mostra o período do serviço programado em dd/mm/aaaa, ou o dia só, se começa e termina nele', () => {
    expect(quandoServico(programado('2026-12-21', '2026-12-23'))).toBe('21/12/2026 a 23/12/2026');
    expect(quandoServico(programado('2026-12-21', '2026-12-21'))).toBe('21/12/2026');
  });
  it('mostra a emergência pelo dia e hora do fato em Brasília', () => {
    expect(quandoServico({ ...emergencia('2026-12-17', '2026-12-17'), ocorrido_em: '2026-12-18T01:30:00Z' })).toBe('17/12/2026 às 22:30');
  });
});
