import { describe, expect, it } from 'vitest';
import { venceEmBreve } from './portalEmpresa';

describe('venceEmBreve (indicador "Vencem em 30 dias" do portal)', () => {
  const hoje = '2026-12-03';
  it('conta licença deferida que vence dentro de 30 dias', () => {
    expect(venceEmBreve({ situacao: 'deferida', validade_ate: '2027-01-02' }, hoje)).toBe(true);
  });
  it('não conta licença que vence depois de 30 dias', () => {
    expect(venceEmBreve({ situacao: 'deferida', validade_ate: '2027-01-03' }, hoje)).toBe(false);
  });
  it('não conta licença já vencida nem licença não deferida', () => {
    expect(venceEmBreve({ situacao: 'deferida', validade_ate: '2026-12-02' }, hoje)).toBe(false);
    expect(venceEmBreve({ situacao: 'em_analise', validade_ate: '2026-12-10' }, hoje)).toBe(false);
  });
});
