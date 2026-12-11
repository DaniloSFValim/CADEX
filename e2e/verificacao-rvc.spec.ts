import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';

const conteudo = Buffer.from('%PDF-1.3 relatório de teste');
const hashArquivo = createHash('sha256').update(conteudo).digest('hex');
const rvc = {
  numero: 123, data_relatorio: '2026-10-29', tipo: 'operacao_fiscalizacao', emitido_em: '2026-10-29T18:40:12Z',
  emissor_nome: 'Leandro Faria', emissor_cargo: 'Assistente A', hash: 'a'.repeat(64), hash_arquivo: hashArquivo,
};

test.describe('verificação pública do relatório fotográfico (RVC)', () => {
  test('confere o código e o arquivo recebido, sem enviar o arquivo', async ({ page }) => {
    const backend = await instalarBackend(page, { rvcs: { 'DAF9-E93E': rvc } });
    await page.addInitScript(() => localStorage.removeItem('sb-localhost-auth-token'));
    await page.goto('/documento/DAF9-E93E');
    await expect(page.getByRole('heading', { name: 'Verificação de relatório de vistoria' })).toBeVisible();
    await expect(page.getByText('Relatório emitido pelo CADEX')).toBeVisible();
    await expect(page.getByText('Operação de Fiscalização')).toBeVisible();
    await expect(page.getByText('Leandro Faria · Assistente A')).toBeVisible();
    await expect(page.getByText('a assinatura do relatório é feita no processo SEI')).toBeVisible();

    const chamadasAntes = backend.chamadas.length;
    await page.getByLabel('Escolher o PDF do relatório').setInputFiles({ name: 'RVC-123.pdf', mimeType: 'application/pdf', buffer: conteudo });
    await expect(page.getByRole('status')).toContainText('Arquivo idêntico ao emitido');
    await page.getByLabel('Escolher o PDF do relatório').setInputFiles({ name: 'alterado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.3 alterado') });
    await expect(page.getByRole('status')).toContainText('não é um relatório emitido com este código');
    // A comparação é local: escolher o arquivo não faz nenhuma chamada ao servidor.
    expect(backend.chamadas.length).toBe(chamadasAntes);
  });

  test('código inexistente e emissão antiga, sem hash do arquivo', async ({ page }) => {
    await instalarBackend(page, { rvcs: { 'AAAA-0001': { ...rvc, hash_arquivo: null } } });
    await page.goto('/documento/BBBB-0002');
    await expect(page.getByText('Relatório não encontrado')).toBeVisible();
    await page.goto('/documento/AAAA-0001');
    await expect(page.getByText('emitido antes da conferência de arquivo')).toBeVisible();
    await expect(page.getByLabel('Escolher o PDF do relatório')).toHaveCount(0);
  });
});
