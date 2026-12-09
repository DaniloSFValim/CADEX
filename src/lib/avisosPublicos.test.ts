import { describe, expect, it } from 'vitest';
import {
  campoDoInstante, estadoAviso, instanteDoCampo, ordenarParaBanner, validarAviso, type AvisoPublico, type DadosAviso,
} from './avisosPublicos';

const base: DadosAviso = {
  titulo: 'Interdição na Rua A', texto: 'Faixa fechada para obra de drenagem.', nivel: 'atencao',
  inicio: '2026-12-10T11:00:00.000Z', fim: '2026-12-11T11:00:00.000Z', link: null,
};

describe('hora de Niterói nos campos', () => {
  it('lê o campo como hora de Niterói, seja qual for o fuso do computador', () => {
    expect(instanteDoCampo('2026-12-10T08:00')).toBe('2026-12-10T11:00:00.000Z');
  });
  it('ida e volta preservam o valor do campo', () => {
    expect(campoDoInstante(instanteDoCampo('2026-12-31T23:30'))).toBe('2026-12-31T23:30');
  });
});

describe('validarAviso', () => {
  it('aceita um aviso completo, com ou sem link interno', () => {
    expect(validarAviso(base)).toBeNull();
    expect(validarAviso({ ...base, link: '/licenca/ABC123' })).toBeNull();
    expect(validarAviso({ ...base, link: '/consulta/mapa?obra=x' })).toBeNull();
  });
  it('recusa link externo, de outro domínio ou com espaço', () => {
    for (const link of ['https://exemplo.com', '//exemplo.com/x', 'javascript:alert(1)', '/x y']) {
      expect(validarAviso({ ...base, link })).toMatch(/página do CADEX/);
    }
  });
  it('recusa período invertido ou acima de 90 dias', () => {
    expect(validarAviso({ ...base, fim: base.inicio })).toMatch(/depois do início/);
    expect(validarAviso({ ...base, fim: '2027-03-15T11:00:00.000Z' })).toMatch(/90 dias/);
  });
  it('recusa título ou texto curtos demais', () => {
    expect(validarAviso({ ...base, titulo: ' ab ' })).toMatch(/título/);
    expect(validarAviso({ ...base, texto: '' })).toMatch(/texto/);
  });
});

describe('estadoAviso', () => {
  const agora = new Date('2026-12-10T12:00:00Z');
  it('distingue no ar, programado, expirado e encerrado', () => {
    expect(estadoAviso({ ...base, encerrado_em: null }, agora)).toBe('no_ar');
    expect(estadoAviso({ ...base, inicio: '2026-12-10T13:00:00Z', encerrado_em: null }, agora)).toBe('programado');
    expect(estadoAviso({ ...base, fim: '2026-12-10T12:00:00Z', encerrado_em: null }, agora)).toBe('expirado');
    expect(estadoAviso({ ...base, encerrado_em: '2026-12-10T11:30:00Z' }, agora)).toBe('encerrado');
  });
});

describe('ordenarParaBanner', () => {
  it('põe o mais grave primeiro e, no mesmo nível, o mais recente', () => {
    const a = (id: string, nivel: AvisoPublico['nivel'], inicio: string) =>
      ({ ...base, id, nivel, inicio, encerrado_em: null, criado_em: inicio, atualizado_em: inicio }) as AvisoPublico;
    const ordem = ordenarParaBanner([
      a('1', 'informativo', '2026-12-10T10:00:00Z'), a('2', 'urgente', '2026-12-09T10:00:00Z'),
      a('3', 'atencao', '2026-12-08T10:00:00Z'), a('4', 'atencao', '2026-12-10T09:00:00Z'),
    ]).map((x) => x.id);
    expect(ordem).toEqual(['2', '4', '3', '1']);
  });
});
