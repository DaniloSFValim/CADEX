import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { licenca } from './apoio/dados';

test('copia o endereço estável e abre novamente a mesma empresa', async ({ page, context, baseURL }) => {
  await instalarBackend(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/consulta/empresa/TER1?origem=mapa#conteudo');
  await expect(page.getByRole('heading', { name: /Terceirizada Alfa/i })).toBeVisible();
  await page.getByRole('button', { name: 'Copiar link permanente' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toBe(`${baseURL}/consulta/empresa/TER1`);
  await page.goto(url);
  await expect(page.getByRole('heading', { name: /Terceirizada Alfa/i })).toBeVisible();
});

test('se a cópia for recusada, disponibiliza o endereço para copiar manualmente', async ({ page, baseURL }) => {
  await instalarBackend(page);
  await page.goto('/consulta/empresa/TER1');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); },
    } });
  });
  await page.getByRole('button', { name: 'Copiar link permanente' }).click();
  await expect(page.getByRole('textbox', { name: 'Link permanente da empresa' })).toHaveValue(`${baseURL}/consulta/empresa/TER1`);
});

test('imprimir dispara a impressão da ficha pública sem alterar os dados', async ({ page }) => {
  const backend = await instalarBackend(page);
  await page.goto('/consulta/empresa/TER1');
  await expect(page.getByRole('heading', { name: /Terceirizada Alfa/i })).toBeVisible();
  await page.evaluate(() => {
    window.print = () => { window.dispatchEvent(new Event('beforeprint')); };
    window.addEventListener('beforeprint', () => document.documentElement.setAttribute('data-print-called', 'yes'));
  });
  await page.getByRole('button', { name: 'Imprimir ficha' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-print-called', 'yes');
  await expect(page.getByRole('article', { name: 'Ficha da empresa' })).toContainText('TER1');
  expect(backend.de('rpc/empresas_alterar')).toHaveLength(0);
});

test('empresa inexistente não oferece ações de uma ficha inválida', async ({ page }) => {
  await instalarBackend(page);
  await page.goto('/consulta/empresa/INEXISTENTE');
  await expect(page.getByRole('button', { name: 'Imprimir ficha' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copiar link permanente' })).toHaveCount(0);
});

test('obra selecionada mantém os detalhes e abre a licença correspondente', async ({ page }) => {
  const l = licenca({ numero: '029/2024', inicio_previsto: '2024-04-24', fim_previsto: '2024-05-23',
    escopo: 'Elevatória e recomposição do pavimento da Travessa A de Souza, 1715' });
  await instalarBackend(page, { licencas: [l] });
  await page.goto(`/consulta/mapa?obra=${l.codigo_publico}`);
  const ficha = page.getByRole('article', { name: 'Ficha da obra selecionada' });
  await expect(ficha).toContainText(l.escopo);
  await expect(ficha).toContainText('24/04/2024');
  await expect(ficha).toContainText('23/05/2024');
  await ficha.getByRole('link', { name: /Ver licença/ }).click();
  await expect(page).toHaveURL(new RegExp(`/licenca/${l.codigo_publico}$`));
});

test('fechar detalhes mantém o mapa e remove a seleção', async ({ page }) => {
  const l = licenca();
  await instalarBackend(page, { licencas: [l] });
  await page.goto(`/consulta/mapa?obra=${l.codigo_publico}`);
  await page.getByRole('button', { name: 'Fechar ficha da obra' }).click();
  await expect(page.getByRole('article', { name: 'Ficha da obra selecionada' })).toHaveCount(0);
  await expect(page.locator('[data-trechos]')).toHaveAttribute('data-trechos', '1');
});

test('ficha informa cadastro no CADEX e conformidade com a Resolução Conjunta 001/2026', async ({ page }) => {
  await instalarBackend(page);
  await page.goto('/consulta/empresa/TER1');
  const situacao = page.getByRole('status').filter({ hasText: 'Resolução Conjunta' });
  await expect(situacao).toContainText('Cadastrada no CADEX');
  await expect(situacao).toContainText('Em dia com a Resolução Conjunta 001/2026 SECONSER/SEOP');
  await expect(page.getByText('Pode atuar nas vias públicas de Niterói')).toHaveCount(0);
  await expect(page.getByText(/obras? licenciadas? e executadas? em solo municipal/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Obras licenciadas no município' })).toBeVisible();
});
