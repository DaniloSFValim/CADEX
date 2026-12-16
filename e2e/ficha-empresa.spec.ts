import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';

/** A ficha interna da empresa sai em PDF no padrão do CADEX, nunca pela impressão do navegador. */
test('ficha interna da empresa baixa o PDF no padrão e escolhe as seções', async ({ page }) => {
  await instalarBackend(page);
  await page.goto('/empresas/ter1');
  await page.getByRole('link', { name: 'Ficha em PDF' }).click();

  const ficha = page.getByRole('article', { name: 'Ficha da empresa' });
  await expect(ficha.getByRole('heading', { name: 'Dados cadastrais' })).toBeVisible();
  await page.getByLabel('Dados cadastrais').uncheck();
  await expect(ficha.getByRole('heading', { name: 'Dados cadastrais' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /imprimir/i })).toHaveCount(0);

  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar PDF' }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toMatch(/^cadex-ficha-.+\.pdf$/);
  const bytes = await readFile(await arquivo.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.toString('latin1')).toMatch(/\/Title \(Ficha da empresa /);
});
