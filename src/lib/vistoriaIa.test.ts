import { describe, expect, it } from 'vitest';
import { caminhoFoto, ordenarInconsistencias, ordenarPrioridades, problemaEnvio, type AcaoPrioritaria, type Inconsistencia } from './vistoriaIa';

const foto = (type = 'image/jpeg', size = 1000) => ({ type, size });

describe('vistoria assistida: entrada do fiscal', () => {
  it('exige descrição e ao menos uma foto', () => {
    expect(problemaEnvio('curta', [foto()])).toMatch(/pelo menos 10/);
    expect(problemaEnvio('Vala aberta sem sinalização', [])).toMatch(/pelo menos uma foto/);
    expect(problemaEnvio('Vala aberta sem sinalização', [foto()])).toBeNull();
  });
  it('limita a 6 fotos JPG/PNG/WebP de até 8 MB', () => {
    expect(problemaEnvio('Vala aberta sem sinalização', Array.from({ length: 7 }, () => foto()))).toMatch(/no máximo 6/);
    expect(problemaEnvio('Vala aberta sem sinalização', [foto('image/gif')])).toMatch(/JPG, PNG ou WebP/);
    expect(problemaEnvio('Vala aberta sem sinalização', [foto('image/png', 8 * 1024 * 1024 + 1)])).toMatch(/até 8 MB/);
  });
  it('guarda a foto dentro da pasta da licença, sem caracteres estranhos', () => {
    expect(caminhoFoto('lic-1', 'image/png', 'ab../c')).toBe('lic-1/abc.png');
  });
});

describe('vistoria assistida: ordem do relatório', () => {
  it('prioridades da imediata para a baixa, estável no mesmo nível', () => {
    const a = (acao: string, prioridade: AcaoPrioritaria['prioridade']) => ({ acao, prioridade, prazo_sugerido: '', justificativa: '' });
    const r = ordenarPrioridades([a('x', 'baixa'), a('y', 'alta'), a('z', 'imediata'), a('w', 'alta')]);
    expect(r.map((i) => i.acao)).toEqual(['z', 'y', 'w', 'x']);
  });
  it('inconsistências da mais grave para a menos grave', () => {
    const i = (titulo: string, gravidade: Inconsistencia['gravidade']) => ({ titulo, gravidade, evidencia: '', referencia: '' });
    expect(ordenarInconsistencias([i('a', 'baixa'), i('b', 'alta'), i('c', 'media')]).map((x) => x.titulo)).toEqual(['b', 'c', 'a']);
  });
});
