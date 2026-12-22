import { describe, expect, it } from 'vitest';
import { interpretarLote, montarLote, type Compartilhado } from './comunicacoesLote';

const base: Compartilhado = {
  empresa_id: 'e1', tipo: 'programado', responsavel: 'Fulano', placas: ['ABC1234'], local_servico: 'Centro',
  descricao: 'Manutenção', inicio_previsto: '2026-12-10', fim_previsto: '2026-12-12',
};
const HOJE = '2026-12-01';
const AGORA = new Date('2026-12-01T12:00:00Z');

describe('interpretarLote', () => {
  it('lê uma linha por local, ignorando linhas vazias', () => {
    const r = interpretarLote('-22.9; -43.12; Manutenção de rede; OS 1\n\n-22.91; -43.13; Troca de poste; OS 2');
    expect(r.erros).toEqual([]);
    expect(r.linhas.map((l) => [l.lat, l.lng, l.tipo_servico, l.ordem_servico])).toEqual([
      [-22.9, -43.12, 'Manutenção de rede', 'OS 1'], [-22.91, -43.13, 'Troca de poste', 'OS 2'],
    ]);
  });
  it('aceita vírgula decimal', () => {
    expect(interpretarLote('-22,9; -43,12; Poda; OS 1').linhas[0].lat).toBeCloseTo(-22.9);
  });
  it('aponta a linha com formato errado, coordenada inválida, fora de Niterói, sem tipo ou sem OS', () => {
    const r = interpretarLote('-22.9; -43.12; Poda\nabc; -43.1; Poda; OS 1\n-23.5; -43.1; Poda; OS 1\n-22.9; -43.1;; OS 1\n-22.9; -43.1; Poda; ');
    expect(r.erros.map((e) => e.numero)).toEqual([1, 2, 3, 4, 5]);
    expect(r.erros[0].mensagem).toMatch(/quatro campos/);
    expect(r.erros[1].mensagem).toMatch(/Latitude inválida/);
    expect(r.erros[2].mensagem).toMatch(/fora de Niterói/);
    expect(r.erros[3].mensagem).toMatch(/tipo de serviço/);
    expect(r.erros[4].mensagem).toMatch(/ordem de serviço/);
  });
});

describe('montarLote', () => {
  it('monta uma comunicação por linha com os dados comuns', () => {
    const { linhas } = interpretarLote('-22.9; -43.12; Poda; OS 1\n-22.91; -43.13; Troca; OS 2');
    const m = montarLote(linhas, base, HOJE, AGORA);
    expect(m.erros).toEqual([]);
    expect(m.comunicacoes).toHaveLength(2);
    expect(m.comunicacoes[1]).toMatchObject({ tipo_servico: 'Troca', ordem_servico: 'OS 2', inicio_lat: -22.91, inicio_lng: -43.13, responsavel: 'Fulano' });
  });
  it('reprova o lote inteiro para a linha que falha na regra (início já passou)', () => {
    const { linhas } = interpretarLote('-22.9; -43.12; Poda; OS 1\n-22.91; -43.13; Troca; OS 2');
    const m = montarLote(linhas, { ...base, inicio_previsto: '2026-11-30' }, HOJE, AGORA);
    expect(m.comunicacoes).toEqual([]);
    expect(m.erros).toHaveLength(2);
    expect(m.erros[0].mensagem).toMatch(/até o dia do serviço/);
  });
});
