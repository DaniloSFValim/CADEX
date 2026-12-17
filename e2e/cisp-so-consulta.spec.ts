import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { empresasPadrao, licenca } from './apoio/dados';

// O CISP só consulta: vê cadastro, licenças e o painel da programação, mas nenhuma tela
// de criação abre e a ficha da licença não o põe como emissor do documento oficial.

test.describe('perfil CISP: só consulta', () => {
  test('as telas de criação não abrem para o CISP', async ({ page }) => {
    await instalarBackend(page, { perfil: 'cisp', empresas: empresasPadrao() });
    for (const rota of ['/empresas/nova', '/obras/nova', '/obras/sem-licenca/nova']) {
      await page.goto(rota);
      await expect(page.getByText('Seu perfil é só de consulta.')).toBeVisible();
      await expect(page.getByRole('main').locator('form')).toHaveCount(0);
    }
    // O menu não leva a nada que o CISP não possa usar.
    const menu = page.getByRole('navigation', { name: 'Menu principal' });
    await expect(menu.getByRole('link', { name: 'Programação' })).toBeVisible();
    for (const item of ['Vistorias', 'Avisos', 'Acessos', 'Administração', 'Anatel']) {
      await expect(menu.getByRole('link', { name: item })).toHaveCount(0);
    }
  });

  test('na ficha da licença, o CISP só vê a prévia do documento', async ({ page }) => {
    const l = licenca({ numero: '781/2026' });
    await instalarBackend(page, { perfil: 'cisp', licencas: [l] });
    await page.goto(`/obras/${l.id}`);
    const documento = page.getByRole('region', { name: 'Documento da licença' });
    await expect(documento.getByRole('button', { name: 'Visualizar prévia' })).toBeVisible();
    await expect(documento.getByRole('button', { name: 'Gerar PDF da licença' })).toHaveCount(0);
    await expect(documento.getByText('Fiscal emissor')).toHaveCount(0);
    await expect(documento.getByLabel('Secretária: nome')).toHaveCount(0);
    await expect(documento).toContainText('Só gestor ou licenciador emite a versão oficial.');
  });
});
