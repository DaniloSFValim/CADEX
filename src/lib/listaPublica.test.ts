import { describe, expect, it } from 'vitest';
import { agruparLista, momentoDe, type ItemLista } from './listaPublica';
import { camadasDaUrl, TODAS_AS_CAMADAS } from './camadasPublicas';

const item = (chave: string, inicio: string | null, fim: string | null): ItemLista => ({
  chave, camada: 'obras_ativas', categoria: '', cor: '', local: '', descricao: '', meta: '', mapa: '', inicio, fim,
});

describe('lista pública de obras e serviços', () => {
  it('classifica pelo período em relação a hoje', () => {
    expect(momentoDe('2026-12-10', '2026-12-20', '2026-12-16')).toBe('agora');
    expect(momentoDe('2026-12-16', '2026-12-16', '2026-12-16')).toBe('agora');
    expect(momentoDe('2026-12-17', '2026-12-20', '2026-12-16')).toBe('proximos');
    expect(momentoDe('2026-12-01', '2026-12-15', '2026-12-16')).toBe('encerrados');
    // Data e hora (emergência) vale pelo dia.
    expect(momentoDe('2026-12-16T14:00:00Z', '2026-12-16T18:00:00Z', '2026-12-16')).toBe('agora');
    // Sem datas: continua acontecendo.
    expect(momentoDe(null, null, '2026-12-16')).toBe('agora');
    expect(momentoDe(null, '2026-12-01', '2026-12-16')).toBe('encerrados');
  });

  it('ordena agora e próximos pelo início e encerrados pelo fim mais recente', () => {
    const g = agruparLista([
      item('a', '2026-12-12', '2026-12-30'), item('b', '2026-12-01', '2026-12-30'),
      item('c', '2026-12-25', '2026-12-30'), item('d', '2026-12-18', '2026-12-19'),
      item('e', '2026-11-01', '2026-11-30'), item('f', '2026-12-01', '2026-12-10'),
    ], '2026-12-16');
    expect(g.agora.map((i) => i.chave)).toEqual(['b', 'a']);
    expect(g.proximos.map((i) => i.chave)).toEqual(['d', 'c']);
    expect(g.encerrados.map((i) => i.chave)).toEqual(['f', 'e']);
  });

  it('atalhos de link viram camadas, inclusive os nomes antigos', () => {
    expect(camadasDaUrl(null)).toEqual(TODAS_AS_CAMADAS);
    expect(camadasDaUrl('qualquer')).toEqual(TODAS_AS_CAMADAS);
    expect(camadasDaUrl('licenciadas')).toEqual(['obras_ativas', 'obras_encerradas']);
    expect(camadasDaUrl('manutencao')).toEqual(['programado']);
    expect(camadasDaUrl('programado')).toEqual(['programado']);
    expect(camadasDaUrl('emergencia')).toEqual(['emergencia']);
    expect(camadasDaUrl('sem_licenca')).toEqual(['publica']);
  });
});
