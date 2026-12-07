import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { licenca } from './apoio/dados';

test('a lista mostra tipo e situação; a ficha da empresa mostra o que já executou e contratou', async ({ page }) => {
  await instalarBackend(page, { licencas: [licenca({ contratante_id: 'op1' })] });
  await page.goto('/consulta');

  // Na lista: tipo numa coluna própria; sem repetir a atuação (ela fica na ficha).
  const terceirizada = page.locator('tr', { hasText: 'Terceirizada Alfa Ltda.' });
  await expect(terceirizada).toContainText('Terceirizada');
  await expect(terceirizada).not.toContainText('Executou');
  await expect(terceirizada).not.toContainText('Sem validade em curso');

  // Empresa pendente de documentos: a lista mostra o impedimento, que é informação de risco.
  const inapta = page.locator('tr', { hasText: 'Operadora Inapta S.A.' });
  await expect(inapta).toContainText('Inscrita para: Telecomunicações');
  await expect(inapta).toContainText('Não pode atuar agora');
  await expect(inapta).not.toContainText('Executou');

  // Operadora habilitada: sem descrição repetida no cartão.
  await expect(page.locator('tr', { hasText: 'Operadora Dois S.A.' })).not.toContainText('regularidade junto à Anatel');
  await expect(page.getByText('Nenhuma obra licenciada no CADEX como executora')).toHaveCount(0);

  // Ficha da terceirizada: a atuação aparece lá, com o link para as obras.
  await terceirizada.getByRole('link', { name: /Terceirizada Alfa/i }).click();
  await expect(page).toHaveURL(/\/consulta\/empresa\//);
  await expect(page.getByText('Executou 1 obra')).toBeVisible();
  await page.getByRole('link', { name: 'Ver obras' }).click();
  await expect(page).toHaveURL(/\/consulta\/obras\/executora\/terceirizada/);
});

test('a ficha da contratante mostra as obras que contratou', async ({ page }) => {
  await instalarBackend(page, { licencas: [licenca({ contratante_id: 'op1' })] });
  await page.goto('/consulta');
  await page.locator('tr', { hasText: 'Operadora Um S.A.' }).getByRole('link', { name: /Operadora Um/i }).click();
  await expect(page.getByText('Contratou 1 obra')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver obras contratadas' }))
    .toHaveAttribute('href', '/consulta/obras/concessionaria/opum');
});
