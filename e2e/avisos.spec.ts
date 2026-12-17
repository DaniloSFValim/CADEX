import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';

const horas = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const aviso = (id: string, titulo: string, inicio: string, fim: string, extra: Record<string, unknown> = {}) => ({
  id, titulo, texto: `Texto de ${titulo}.`, nivel: 'atencao', inicio, fim, link: null, encerrado_em: null,
  criado_em: inicio, atualizado_em: inicio, ...extra,
});

test.describe('avisos públicos (banner da página inicial)', () => {
  test('o público vê só o aviso no ar, com link interno', async ({ page }) => {
    await instalarBackend(page, {
      avisos: [
        aviso('00000000-0000-4000-8000-000000009801', 'Interdição na Rua A', horas(-1), horas(24), { link: '/consulta/mapa', nivel: 'urgente' }),
        aviso('00000000-0000-4000-8000-000000009802', 'Obra futura', horas(48), horas(72)),
        aviso('00000000-0000-4000-8000-000000009803', 'Aviso encerrado', horas(-2), horas(24), { encerrado_em: horas(-1) }),
      ],
    });
    await page.addInitScript(() => localStorage.removeItem('sb-localhost-auth-token'));
    await page.goto('/consulta/obras');

    const banner = page.getByRole('region', { name: 'Avisos da Prefeitura' });
    await expect(banner).toContainText('Interdição na Rua A');
    await expect(banner).toContainText('Urgente:');
    await expect(banner).not.toContainText('Obra futura');
    await expect(banner).not.toContainText('Aviso encerrado');
    await expect(banner.getByRole('link', { name: 'Saiba mais' })).toHaveAttribute('href', '/consulta/mapa');
  });

  test('com vários avisos, o banner gira sozinho, pausa e troca pelas setas', async ({ page }) => {
    await instalarBackend(page, {
      avisos: [
        aviso('00000000-0000-4000-8000-000000009811', 'Primeiro aviso', horas(-1), horas(24), { nivel: 'urgente' }),
        aviso('00000000-0000-4000-8000-000000009812', 'Segundo aviso', horas(-2), horas(24), { nivel: 'informativo' }),
      ],
    });
    await page.goto('/consulta/obras');
    const banner = page.getByRole('region', { name: 'Avisos da Prefeitura' });
    await expect(banner.getByRole('group', { name: '1 de 2' })).toContainText('Primeiro aviso');
    await expect(banner.getByText('Texto de Segundo aviso.')).toBeHidden();

    // Troca sozinha depois do tempo de exibição (7 s).
    await page.mouse.move(0, 0);
    await expect(banner.getByRole('group', { name: '2 de 2' })).toContainText('Segundo aviso', { timeout: 10_000 });

    await banner.getByRole('button', { name: 'Aviso anterior' }).click();
    await expect(banner.getByRole('group', { name: '1 de 2' })).toBeVisible();
    await banner.getByRole('button', { name: 'Mostrar o aviso 2: Segundo aviso' }).click();
    await expect(banner.getByRole('group', { name: '2 de 2' })).toBeVisible();

    const pausar = banner.getByRole('button', { name: 'Pausar a troca automática dos avisos' });
    await pausar.click();
    await expect(banner.getByRole('button', { name: 'Retomar a troca automática dos avisos' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('quem pede menos movimento não vê o banner girar sozinho, mas troca pelas setas', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await instalarBackend(page, {
      avisos: [
        aviso('00000000-0000-4000-8000-000000009821', 'Aviso fixo A', horas(-1), horas(24)),
        aviso('00000000-0000-4000-8000-000000009822', 'Aviso fixo B', horas(-2), horas(24)),
      ],
    });
    await page.goto('/consulta/obras');
    const banner = page.getByRole('region', { name: 'Avisos da Prefeitura' });
    await expect(banner.getByRole('group', { name: '1 de 2' })).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(8500);
    await expect(banner.getByRole('group', { name: '1 de 2' })).toBeVisible();
    await banner.getByRole('button', { name: 'Próximo aviso' }).click();
    await expect(banner.getByRole('group', { name: '2 de 2' })).toContainText('Aviso fixo B');
  });

  test('sem aviso no ar, a página não mostra banner', async ({ page }) => {
    await instalarBackend(page, { avisos: [] });
    await page.goto('/consulta/obras');
    await expect(page.getByRole('heading', { name: 'Serviços e obras nas vias de Niterói' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Avisos da Prefeitura' })).toHaveCount(0);
  });

  test('o gestor publica, vê na página inicial e encerra', async ({ page }) => {
    const backend = await instalarBackend(page, { perfil: 'gestor', avisos: [] });
    await page.goto('/avisos');
    await expect(page.getByRole('heading', { name: 'Avisos públicos' })).toBeVisible();

    await page.getByRole('button', { name: 'Novo aviso' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Novo aviso público' });
    await dialogo.getByLabel('Título').fill('Desvio na Av. Central');
    await dialogo.getByLabel('Texto').fill('Trânsito desviado pela Rua B durante a obra de drenagem.');
    await dialogo.getByLabel('Link para mais informações (opcional)').fill('https://exemplo.com');
    await dialogo.getByRole('button', { name: 'Publicar aviso' }).click();
    await expect(dialogo).toContainText('Endereços externos não são aceitos');
    expect(backend.de('avisos_publicos', 'POST')).toHaveLength(0);

    await dialogo.getByLabel('Link para mais informações (opcional)').fill('/consulta/mapa');
    await expect(dialogo).toContainText('Como o público verá');
    await dialogo.getByRole('button', { name: 'Publicar aviso' }).click();
    await expect(page.getByRole('status')).toContainText('Aviso publicado.');
    const linha = page.getByRole('row', { name: /Desvio na Av\. Central/ });
    await expect(linha).toContainText('No ar');
    expect(backend.de('avisos_publicos', 'POST')).toHaveLength(1);

    await page.goto('/consulta/obras');
    await expect(page.getByRole('region', { name: 'Avisos da Prefeitura' })).toContainText('Desvio na Av. Central');

    await page.goto('/avisos');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Encerrar o aviso Desvio na Av. Central' }).click();
    await expect(page.getByRole('row', { name: /Desvio na Av\. Central/ })).toContainText('Encerrado');
    await page.goto('/consulta/obras');
    await expect(page.getByRole('heading', { name: 'Serviços e obras nas vias de Niterói' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Avisos da Prefeitura' })).toHaveCount(0);
  });

  test('quem não é gestor não vê o menu nem publica', async ({ page }) => {
    await instalarBackend(page, { perfil: 'cisp' });
    await page.goto('/avisos');
    await expect(page.getByText('Os avisos públicos são publicados só pelo gestor.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Avisos' })).toHaveCount(0);
  });
});
