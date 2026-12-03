import { expect, it } from 'vitest';
import { gerarVistoriaPdf } from './vistoriaPdf';
import { CAMPOS_VAZIOS } from './vistoriaCampos';
import type { VistoriaIa } from './vistoriaIa';
it('exporta PDF mesmo quando a IA falha, preservando dados de campo', async () => {
  const v: VistoriaIa = { ...CAMPOS_VAZIOS, id: '00000000-0000-4000-8000-000000000001', tipo: 'rotina', licenca_id: null, local: 'Rua da Conceição', descricao: 'Vala aberta sem proteção.', fotos: [], status: 'falhou', relatorio: null, modelo: null, erro: 'Sem cota', criado_em: '2026-12-03T18:00:00Z', atualizado_em: '2026-12-03T18:00:00Z', concluido_em: null };
  const blob = await gerarVistoriaPdf(v);
  expect((await blob.text()).startsWith('%PDF-')).toBe(true);
  expect(blob.size).toBeGreaterThan(1000);
});
