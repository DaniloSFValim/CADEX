import { describe, expect, it } from 'vitest';
import type { ComunicacaoPublica } from './comunicacoesPublicas';
import { agruparServicos, grupoDoServico, servicoCombina } from './servicosPublicos';

const c = (o: Partial<ComunicacaoPublica>): ComunicacaoPublica => ({
  id: 'x', tipo: 'programado', razao_social: 'Rede Ágil Telecom', codigo_cadex: 'CADEX-1', tipo_servico: 'Manutenção de rede',
  descricao: 'Troca de cabo', local_servico: 'Rua São João, Icaraí', placas: ['ABC1234'],
  inicio_lat: -22.9, inicio_lng: -43.1, fim_lat: null, fim_lng: null, ocorrido_em: null,
  inicio_previsto: '2026-12-16', fim_previsto: '2026-12-16', comunicado_em: '2026-12-10T10:00:00Z', ...o,
});

describe('lista pública dos serviços comunicados', () => {
  const hoje = '2026-12-16';
  it('separa hoje, próximos 15 dias e encerrados; fora da janela não entra', () => {
    expect(grupoDoServico(c({}), hoje)).toBe('hoje');
    expect(grupoDoServico(c({ inicio_previsto: '2026-12-20', fim_previsto: '2026-12-21' }), hoje)).toBe('proximos');
    expect(grupoDoServico(c({ inicio_previsto: '2026-12-31', fim_previsto: '2026-12-31' }), hoje)).toBe('proximos');
    expect(grupoDoServico(c({ inicio_previsto: '2027-01-01', fim_previsto: '2027-01-01' }), hoje)).toBeNull();
    expect(grupoDoServico(c({ inicio_previsto: '2026-12-10', fim_previsto: '2026-12-12' }), hoje)).toBe('recentes');
    expect(grupoDoServico(c({ inicio_previsto: '2026-12-01', fim_previsto: '2026-12-08' }), hoje)).toBeNull();
    expect(grupoDoServico(c({ tipo: 'emergencia', inicio_previsto: '2026-12-05', fim_previsto: '2026-12-05' }), hoje)).toBe('recentes');
  });

  it('busca por rua, bairro, empresa ou serviço, sem acento', () => {
    expect(servicoCombina(c({}), 'icarai')).toBe(true);
    expect(servicoCombina(c({}), 'SAO JOAO')).toBe(true);
    expect(servicoCombina(c({}), 'agil')).toBe(true);
    expect(servicoCombina(c({}), 'manutencao')).toBe(true);
    expect(servicoCombina(c({}), 'ABC1234')).toBe(false); // placa não é buscável
    expect(servicoCombina(c({}), '  ')).toBe(true);
  });

  it('ordena e filtra por tipo', () => {
    const g = agruparServicos([
      c({ id: 'b', inicio_previsto: '2026-12-22', fim_previsto: '2026-12-22' }),
      c({ id: 'a', inicio_previsto: '2026-12-18', fim_previsto: '2026-12-18' }),
      c({ id: 'r1', inicio_previsto: '2026-12-10', fim_previsto: '2026-12-11' }),
      c({ id: 'r2', inicio_previsto: '2026-12-12', fim_previsto: '2026-12-14' }),
      c({ id: 'e', tipo: 'emergencia' }),
    ], hoje);
    expect(g.proximos.map((x) => x.id)).toEqual(['a', 'b']);
    expect(g.recentes.map((x) => x.id)).toEqual(['r2', 'r1']);
    expect(g.hoje.map((x) => x.id)).toEqual(['e']);
    expect(agruparServicos([c({ tipo: 'emergencia' }), c({ id: 'p' })], hoje, '', 'programado').hoje.map((x) => x.id)).toEqual(['p']);
  });
});
