import { describe, expect, it } from 'vitest';
import {
  diasVencida, ehRascunho, origemServico, pendente, semanasDoPainel,
} from './painelProgramacao';
import type { ComunicacaoServico } from './comunicacoes';

describe('semanas do painel', () => {
  it('oferece a próxima, a atual e quatro anteriores, começando na segunda', () => {
    const s = semanasDoPainel('2026-12-16');
    expect(s.map((x) => x.valor)).toEqual(['2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30', '2026-11-23', '2026-11-16']);
    expect(s[0].rotulo).toBe('21/12 a 27/12 (próxima semana)');
    expect(s[1].rotulo).toBe('14/12 a 20/12 (esta semana)');
  });
});

describe('serviços no painel', () => {
  const c = (o: Partial<ComunicacaoServico>) => ({
    tipo: 'programado', programacao_id: null, remarcada_de: null, execucao: 'prevista',
    fim_previsto: '2026-12-10', confirmar_ate: '2026-12-14', ...o,
  }) as ComunicacaoServico;

  it('diz a origem de cada comunicação', () => {
    expect(origemServico(c({ tipo: 'emergencia' }))).toBe('emergencia');
    expect(origemServico(c({ programacao_id: 'p' }))).toBe('programacao');
    expect(origemServico(c({ remarcada_de: 'x' }))).toBe('remarcado');
    expect(origemServico(c({}))).toBe('avulso');
  });

  it('item de programação não enviada é rascunho', () => {
    expect(ehRascunho({ programacao_id: 'p', programacoes_semanais: { enviada_em: null } })).toBe(true);
    expect(ehRascunho({ programacao_id: 'p', programacoes_semanais: { enviada_em: '2026-12-10T10:00:00Z' } })).toBe(false);
    expect(ehRascunho({ programacao_id: null, programacoes_semanais: null })).toBe(false);
  });

  it('pendência é a prevista com o prazo de confirmação vencido', () => {
    expect(pendente(c({}), '2026-12-15')).toBe(true);
    expect(pendente(c({}), '2026-12-14')).toBe(false);
    expect(pendente(c({ execucao: 'executada' }), '2026-12-15')).toBe(false);
    expect(pendente(c({ tipo: 'emergencia' }), '2026-12-15')).toBe(false);
  });
});

describe('diasVencida', () => {
  it('conta os dias corridos desde o prazo de confirmação, sem fuso', () => {
    expect(diasVencida({ fim_previsto: '2026-12-01', confirmar_ate: '2026-12-03' }, '2026-12-16')).toBe(13);
    expect(diasVencida({ fim_previsto: '2026-12-01', confirmar_ate: '2026-12-15' }, '2026-12-16')).toBe(1);
  });
  it('sem prazo gravado, usa 2 dias úteis depois do fim', () => {
    // fim numa sexta: prazo na terça seguinte.
    expect(diasVencida({ fim_previsto: '2026-12-04', confirmar_ate: null }, '2026-12-09')).toBe(1);
  });
});
