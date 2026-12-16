import { describe, expect, it } from 'vitest';
import { PERIODO_PADRAO, mesesAntes, obraNoPeriodo, periodoDaUrl } from './obras';

describe('período do mapa público de obras', () => {
  it('volta meses no calendário, sem fuso', () => {
    expect(mesesAntes('2026-12-16', 12)).toBe('2025-12-16');
    expect(mesesAntes('2026-12-16', 60)).toBe('2021-12-16');
    expect(mesesAntes('2026-03-31', 1)).toBe('2026-02-28');
    expect(mesesAntes('2028-03-31', 1)).toBe('2028-02-29');
    expect(mesesAntes('2026-01-15', 13)).toBe('2024-12-15');
  });

  it('a obra entra se terminou depois do corte; em execução e programada entram sempre', () => {
    const hoje = '2026-12-16';
    expect(obraNoPeriodo({ inicio_previsto: '2025-01-01', fim_previsto: '2025-12-16' }, 12, hoje)).toBe(true);
    expect(obraNoPeriodo({ inicio_previsto: '2025-01-01', fim_previsto: '2025-12-15' }, 12, hoje)).toBe(false);
    expect(obraNoPeriodo({ inicio_previsto: '2025-01-01', fim_previsto: '2025-12-15' }, 24, hoje)).toBe(true);
    expect(obraNoPeriodo({ inicio_previsto: '2026-12-01', fim_previsto: '2027-03-01' }, 12, hoje)).toBe(true);
    expect(obraNoPeriodo({ inicio_previsto: '2021-06-01', fim_previsto: '2022-01-10' }, 60, hoje)).toBe(true);
    expect(obraNoPeriodo({ inicio_previsto: '2021-06-01', fim_previsto: '2021-12-15' }, 60, hoje)).toBe(false);
    // Sem fim: vale o início; sem data nenhuma: fora.
    expect(obraNoPeriodo({ inicio_previsto: '2026-06-01', fim_previsto: null }, 12, hoje)).toBe(true);
    expect(obraNoPeriodo({ inicio_previsto: null, fim_previsto: null }, 60, hoje)).toBe(false);
  });

  it('só aceita os períodos oferecidos', () => {
    expect(periodoDaUrl(null)).toBe(PERIODO_PADRAO);
    expect(periodoDaUrl('24')).toBe(24);
    expect(periodoDaUrl('60')).toBe(60);
    expect(periodoDaUrl('7')).toBe(PERIODO_PADRAO);
    expect(periodoDaUrl('abc')).toBe(PERIODO_PADRAO);
  });
});
