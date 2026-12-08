import { describe, expect, it } from 'vitest';
import { CAMPOS_VAZIOS, camposEditaveis, dataDoDia, diaSemanaDoDia, diaValido, foraDeNiteroi, lerCoordenada, numeroEditavel, problemaCampos } from './vistoriaCampos';
describe('dados complementares da vistoria', () => {
  it('aceita rotina, atenção e emergência', () => {
    for (const gravidade of ['rotina', 'atencao', 'emergencia'] as const) expect(problemaCampos({ ...CAMPOS_VAZIOS, gravidade })).toBeNull();
  });
  it('exige latitude e longitude juntas', () => expect(problemaCampos({ ...CAMPOS_VAZIOS, latitude: -22.9 })).not.toBeNull());
  it('aceita coordenadas zero e precisão zero', () => expect(problemaCampos({ ...CAMPOS_VAZIOS, latitude: 0, longitude: 0, precisao_gps: 0 })).toBeNull());
  it('recusa coordenadas fora do intervalo ou não finitas', () => {
    expect(problemaCampos({ ...CAMPOS_VAZIOS, latitude: 91, longitude: 0 })).not.toBeNull();
    expect(problemaCampos({ ...CAMPOS_VAZIOS, latitude: 0, longitude: Number.NaN })).not.toBeNull();
  });
});

it('exclui saída protegida da IA e normaliza campos nulos de registros antigos', () => {
  const row = { ...CAMPOS_VAZIOS, empresa_nome: null, processo_sei: null, parecer_fiscal: null, status: 'concluida', relatorio: { resumo: 'protegido' } };
  expect(camposEditaveis(row)).toEqual(CAMPOS_VAZIOS);
  expect(Object.keys(camposEditaveis(row))).not.toContain('status');
  expect(Object.keys(camposEditaveis(row))).not.toContain('relatorio');
});

describe('formulário de vistoria: coordenadas, data e número', () => {
  it('lê coordenada digitada com vírgula ou ponto; vazio é null e texto inválido é NaN', () => {
    expect(lerCoordenada(' -22,885243 ')).toBe(-22.885243);
    expect(lerCoordenada('-43.125199')).toBe(-43.125199);
    expect(lerCoordenada('−22.9')).toBe(-22.9);
    expect(lerCoordenada('')).toBeNull();
    expect(lerCoordenada('22°53')).toBeNaN();
    expect(problemaCampos({ ...CAMPOS_VAZIOS, latitude: lerCoordenada('abc'), longitude: -43.1 })).toBe('Latitude inválida.');
  });
  it('avisa ponto fora de Niterói (lat/long trocadas), sem acusar pontos da cidade', () => {
    expect(foraDeNiteroi(-22.885243, -43.125199)).toBe(false);
    expect(foraDeNiteroi(-22.95, -42.97)).toBe(false);
    expect(foraDeNiteroi(-43.125199, -22.885243)).toBe(true);
    expect(foraDeNiteroi(22.885243, -43.125199)).toBe(true);
    expect(foraDeNiteroi(null, null)).toBe(false);
  });
  it('formata a data do relatório sem deslocar o dia pelo fuso', () => {
    expect(dataDoDia('2026-12-08')).toBe('08/12/2026');
    expect(diaSemanaDoDia('2026-12-08')).toBe('Terça-Feira');
    expect(diaSemanaDoDia('2026-12-06')).toBe('Domingo');
    expect(diaSemanaDoDia('2027-01-01')).toBe('Sexta-Feira');
  });
  it('só aceita datas que existem no calendário', () => {
    expect(diaValido('2026-02-28')).toBe(true);
    expect(diaValido('2026-02-31')).toBe(false);
    expect(diaValido('08/12/2026')).toBe(false);
  });
  it('número editável só em relatórios feitos até 31/12/2026, horário de Brasília', () => {
    expect(numeroEditavel('2026-12-31T23:59:59-03:00')).toBe(true);
    expect(numeroEditavel('2027-01-01T00:00:00-03:00')).toBe(false);
    expect(numeroEditavel('2027-01-01T02:59:59Z')).toBe(true);
  });
});
