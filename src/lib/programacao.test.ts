import { describe, expect, it } from 'vitest';
import {
  aConfirmar, confirmacaoVencida, confirmarAte, diaIso, diaUtilMais, domingoDaSemana, segundaDaSemana, validarConfirmacao,
} from './programacao';
import type { ComunicacaoServico } from './comunicacoes';

describe('semanas (segunda a domingo)', () => {
  it('acha a segunda-feira de qualquer dia, inclusive domingo', () => {
    expect(diaIso('2026-12-21')).toBe(1);
    expect(diaIso('2026-12-27')).toBe(7);
    expect(segundaDaSemana('2026-12-17')).toBe('2026-12-14');
    expect(segundaDaSemana('2026-12-20')).toBe('2026-12-14');
    expect(segundaDaSemana('2026-12-21')).toBe('2026-12-21');
    expect(domingoDaSemana('2026-12-21')).toBe('2026-12-27');
  });
});

describe('prazo de confirmação: 2 dias úteis depois do fim, sem feriados', () => {
  it('conta só de segunda a sexta, como dia_util_mais do banco', () => {
    expect(diaUtilMais('2026-12-16', 2)).toBe('2026-12-18');
    expect(diaUtilMais('2026-12-18', 2)).toBe('2026-12-22');
    expect(diaUtilMais('2026-12-19', 2)).toBe('2026-12-22');
  });

  it('usa a data do banco quando vem pronta e vence só no dia seguinte', () => {
    expect(confirmarAte({ fim_previsto: '2026-12-18', confirmar_ate: null })).toBe('2026-12-22');
    expect(confirmarAte({ fim_previsto: '2026-12-18', confirmar_ate: '2026-12-23' })).toBe('2026-12-23');
    expect(confirmacaoVencida({ fim_previsto: '2026-12-18', confirmar_ate: null }, '2026-12-22')).toBe(false);
    expect(confirmacaoVencida({ fim_previsto: '2026-12-18', confirmar_ate: null }, '2026-12-23')).toBe(true);
  });
});

const servico = (o: Partial<ComunicacaoServico>): ComunicacaoServico => ({
  id: 'x', empresa_id: 'e', tipo: 'programado', tipo_servico: 'Cabo', responsavel: 'F', placas: ['ABC1234'],
  local_servico: 'Rua A', descricao: 'd', inicio_previsto: '2026-12-22', fim_previsto: '2026-12-22',
  comunicado_em: '2026-12-16T10:00:00Z', ocorrido_em: null, protocolo_cisp: null, inicio_lat: -22.9, inicio_lng: -43.1,
  fim_lat: null, fim_lng: null, programacao_id: null, execucao: 'prevista', execucao_em: null, execucao_motivo: null,
  remarcada_de: null, ...o,
});

describe('serviços à espera de confirmação', () => {
  it('só programados previstos, em ordem de início', () => {
    const lista = [
      servico({ id: 'b', programacao_id: 'p1', inicio_previsto: '2026-12-23' }),
      servico({ id: 'a', inicio_previsto: '2026-12-21' }),
      servico({ id: 'feito', execucao: 'executada' }),
      servico({ id: 'emerg', tipo: 'emergencia', execucao: 'executada' }),
    ];
    expect(aConfirmar(lista).map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('validarConfirmacao', () => {
  const s = { inicio_previsto: '2026-12-22' };
  it('executado só depois do início', () => {
    expect(validarConfirmacao({ id: 'x', execucao: 'executada' }, s, '2026-12-21')).toMatch(/ainda não começou/);
    expect(validarConfirmacao({ id: 'x', execucao: 'executada' }, s, '2026-12-22')).toBeNull();
  });
  it('cancelado e adiado pedem motivo; adiado pede nova data a partir de hoje', () => {
    expect(validarConfirmacao({ id: 'x', execucao: 'cancelada', motivo: ' ' }, s, '2026-12-21')).toMatch(/motivo do cancelamento/);
    expect(validarConfirmacao({ id: 'x', execucao: 'adiada', motivo: 'Chuva' }, s, '2026-12-21')).toMatch(/nova data/);
    expect(validarConfirmacao({ id: 'x', execucao: 'adiada', motivo: 'Chuva', novoInicio: '2026-12-20', novoFim: '2026-12-21' }, s, '2026-12-21'))
      .toMatch(/não pode ter passado/);
    expect(validarConfirmacao({ id: 'x', execucao: 'adiada', motivo: 'Chuva', novoInicio: '2026-12-21', novoFim: '2026-12-21' }, s, '2026-12-21'))
      .toBeNull();
    expect(validarConfirmacao({ id: 'x', execucao: 'adiada', motivo: 'Chuva', novoInicio: '2026-12-28', novoFim: '2026-12-27' }, s, '2026-12-21'))
      .toMatch(/fim não pode/);
    expect(validarConfirmacao({ id: 'x', execucao: 'adiada', motivo: 'Chuva', novoInicio: '2026-12-28', novoFim: '2026-12-29' }, s, '2026-12-21'))
      .toBeNull();
  });
});
