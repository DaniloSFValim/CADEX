import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { empresa, empresasPadrao, licenca } from './apoio/dados';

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
  await expect(page.getByText(/1 obra licenciada \(1 em andamento ou programada\): como executora/)).toBeVisible();
  await page.getByRole('link', { name: 'Ver obras', exact: true }).click();
  await expect(page).toHaveURL(/\/consulta\/obras\/executora\/terceirizada/);
});

test('a ficha da contratante mostra as obras que contratou', async ({ page }) => {
  await instalarBackend(page, { licencas: [licenca({ contratante_id: 'op1' })] });
  await page.goto('/consulta');
  await page.locator('tr', { hasText: 'Operadora Um S.A.' }).getByRole('link', { name: /Operadora Um/i }).click();
  await expect(page.getByText(/1 obra licenciada .*: como contratante/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver obras', exact: true }))
    .toHaveAttribute('href', '/consulta/obras/concessionaria/opum');
});

test('a ficha conta uma vez a obra que a empresa contratou e executou', async ({ page }) => {
  // Uma obra própria (contratou e executou) e uma executada pela terceirizada: são 2 obras, não 3.
  await instalarBackend(page, { licencas: [licenca({ executora_id: 'op1', contratante_id: 'op1' }), licenca({ contratante_id: 'op1' })] });
  await page.goto('/consulta');
  await page.locator('tr', { hasText: 'Operadora Um S.A.' }).getByRole('link', { name: /Operadora Um/i }).click();
  await expect(page.getByText(/2 obras licenciadas .*: contratou 2 e executou 1 delas/)).toBeVisible();
  await expect(page.getByText(/Executou|Contratou/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ver as executadas' })).toHaveAttribute('href', '/consulta/obras/executora/opum');
  await expect(page.getByRole('link', { name: 'Ver as contratadas' })).toHaveAttribute('href', '/consulta/obras/concessionaria/opum');
});

test('a ficha da concessionária que executa as próprias obras mostra uma linha só', async ({ page }) => {
  await instalarBackend(page, { licencas: [licenca({ executora_id: 'op1', contratante_id: 'op1' })] });
  await page.goto('/consulta');
  await page.locator('tr', { hasText: 'Operadora Um S.A.' }).getByRole('link', { name: /Operadora Um/i }).click();
  await expect(page.getByText(/1 obra licenciada .*: contratou e executou a obra/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver obras', exact: true })).toHaveAttribute('href', '/consulta/obras/executora/opum');
});

test('empresa apta com cadastro desativado aparece impedida no selo, no filtro e na ficha', async ({ page }) => {
  await instalarBackend(page, { empresas: [...empresasPadrao(), empresa('desat', 'Desativada Telecom Ltda.', 'operadora', { ativa: false })] });
  await page.goto('/consulta');

  const desativada = page.locator('tr', { hasText: 'Desativada Telecom Ltda.' });
  await expect(desativada).toContainText('CADASTRO DESATIVADO');
  await expect(desativada).not.toContainText('APTA');
  await expect(desativada).toContainText('Não pode atuar agora');
  // O número de aptas já descontava a desativada; o filtro agora concorda com ele.
  await expect(page.locator('dl > div', { hasText: 'Aptas a atuar' })).toContainText('4');

  const situacao = page.getByLabel('Situação');
  await situacao.selectOption('apta');
  await expect(desativada).toHaveCount(0);
  await expect(page.getByText('4 de 6 empresas')).toBeVisible();
  await situacao.selectOption('');
  await expect(page.locator('tbody tr')).toHaveCount(6);
  await expect(desativada).toBeVisible();

  await desativada.getByRole('link', { name: /Desativada Telecom/i }).click();
  const quadro = page.getByRole('status').filter({ hasText: 'Inscrição com impedimento no CADEX' });
  await expect(quadro).toContainText('Não pode atuar agora');
  await expect(quadro).not.toContainText('regularidade junto à Anatel');
  await expect(page.getByText('CADASTRO DESATIVADO', { exact: true })).toBeVisible();
});
