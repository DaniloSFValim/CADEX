import { describe, expect, it } from 'vitest';
import { CAMPOS_VAZIOS, camposEditaveis, problemaCampos } from './vistoriaCampos';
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
