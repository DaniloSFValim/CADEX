import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { instalarBackend } from './apoio/backend';
import { empresa } from './apoio/dados';

test('inclui em análise e desativada e exporta um PDF público sem contatos', async ({ page }, info) => {
  await instalarBackend(page, { empresas: [empresa('analise', 'Empresa em Análise Ltda.', 'operadora', { situacao: 'em_analise' }), empresa('desativada','Empresa Desativada Ltda.','operadora',{ativa:false})] });
  await page.goto('/consulta');
  await expect(page.getByRole('link',{name:'Empresa em Análise Ltda.'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Empresa Desativada Ltda.'})).toBeVisible();
  await page.getByRole('link',{name:'Empresa em Análise Ltda.'}).click();
  // A situação de cada documento não é pública.
  await expect(page.getByRole('heading',{name:'Documentos da inscrição'})).toHaveCount(0);
  await expect(page.getByText('Não entregue')).toHaveCount(0);
  await page.getByRole('button',{name:'Exportar PDF',exact:true}).click();
  await expect(page.getByRole('button',{name:'Baixar PDF',exact:true})).toBeEnabled();
  const promise = page.waitForEvent('download');
  await page.getByRole('button',{name:'Baixar PDF',exact:true}).click();
  const d = await promise;
  const path = info.outputPath('extrato.pdf');
  await d.saveAs(path);
  const bytes = await readFile(path);
  expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes.toString('latin1')).not.toContain('x@y.z');
});
