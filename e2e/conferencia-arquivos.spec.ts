import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { licenca } from './apoio/dados';

/**
 * Conferência do arquivo nos documentos oficiais e nas licenças, como no RVC: o PDF baixado tem
 * o hash registrado, e a página pública diz se o arquivo recebido é idêntico ao emitido.
 */
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

test.describe('conferência do arquivo', () => {
  test('documento oficial: o download registra o hash e a página do código confere o arquivo', async ({ page }) => {
    const documento = {
      id: '00000000-0000-4000-8000-000000009001', tipo: 'notificacao', numero: 1, empresa_id: 'op1',
      emitido_por: '00000000-0000-4000-8000-000000000001', emitido_em: '2026-10-19T12:00:00Z', codigo_verificacao: 'A1B2C3D4E1',
      dados: { autuado: { razao_social: 'Operadora Um S.A.', cnpj: '33.000.167/0001-01' }, local_infracao: 'Rua A, 1',
        data: '2026-10-19', hora: '09:30', processo: '1/2026', recebimento: 'Entregue ao autuado',
        fiscal_nome: 'Fiscal E2E', fiscal_matricula: '000.001-0', fiscal_cargo: 'Fiscal de Posturas' },
    };
    const backend = await instalarBackend(page, { documentos: [documento] });
    await page.goto('/empresas/op1/documentos');
    const baixando = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Baixar PDF' }).click();
    const arquivo = readFileSync(await (await baixando).path());
    await expect.poll(() => backend.estado.arquivosDocumento?.A1B2C3D4E1 ?? []).toEqual([sha(arquivo)]);

    await page.goto('/documento/A1B2-C3D4-E1');
    await expect(page.getByText('Documento autêntico')).toBeVisible();
    await page.getByLabel('Escolher o PDF do documento').setInputFiles({ name: 'notificacao.pdf', mimeType: 'application/pdf', buffer: arquivo });
    await expect(page.getByRole('status').filter({ hasText: 'Arquivo idêntico' })).toContainText('Arquivo idêntico ao emitido pelo CADEX');
    await page.getByLabel('Escolher o PDF do documento').setInputFiles({ name: 'alterado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.3 alterado') });
    await expect(page.getByRole('status').filter({ hasText: 'alterado.pdf' })).toContainText('não é um documento emitido com este código');
    // O navegador envia só o hash, nunca o arquivo.
    const conferencias = backend.de('rpc/conferir_arquivo_documento');
    expect(conferencias.length).toBe(2);
    expect(JSON.stringify(conferencias[0].corpo)).not.toContain('%PDF');
  });

  test('licença: a versão oficial é uma emissão registrada e a página do QR confere o arquivo', async ({ page }) => {
    const l = licenca({ situacao: 'deferida', codigo_publico: 'licarquivo01' });
    const backend = await instalarBackend(page, { licencas: [l] });
    await page.goto(`/obras/${l.id}/editar`);
    await page.getByLabel('Secretária: nome').fill('Secretária E2E');
    const baixando = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Gerar PDF da licença' }).click();
    const arquivo = readFileSync(await (await baixando).path());
    const emissao = backend.de('rpc/registrar_emissao_licenca')[0].corpo as { _licenca_id: string; _secretaria_nome: string };
    expect(emissao).toEqual({ _licenca_id: l.id, _secretaria_nome: 'Secretária E2E' });
    await expect.poll(() => backend.estado.emissoesLicenca?.[0]?.hash_arquivo).toBe(sha(arquivo));

    await page.goto('/licenca/licarquivo01');
    await page.getByLabel('Escolher o PDF da licença').setInputFiles({ name: 'licenca.pdf', mimeType: 'application/pdf', buffer: arquivo });
    const ok = page.getByRole('status').filter({ hasText: 'Arquivo idêntico' });
    await expect(ok).toContainText('Fiscal E2E · Fiscal de Posturas');
    await expect(ok).toContainText('assinatura da Secretária é feita no SEI');
    await page.getByLabel('Escolher o PDF da licença').setInputFiles({ name: 'outro.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.3 outro') });
    await expect(page.getByRole('status').filter({ hasText: 'outro.pdf' })).toContainText('não é um PDF oficial desta licença');
  });
});
