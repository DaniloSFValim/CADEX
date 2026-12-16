import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { instalarBackend } from './apoio/backend';

// Datas relativas a hoje em Niterói: os grupos da lista dependem do dia da consulta.
function diaDeslocado(dias: number): string {
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const d = new Date(`${hoje}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const agora = new Date().toISOString();
const base = { empresa_id: 'ter1', comunicado_em: agora, protocolo_cisp: null, fim_lat: null, fim_lng: null };
const COMUNICACOES = [
  { ...base, id: '00000000-0000-4000-8000-000000009801', tipo: 'emergencia', tipo_servico: 'Rompimento de cabo', placas: ['ABC1D23'],
    local_servico: 'Rua Moreira César, Icaraí', descricao: 'Reparo de cabo rompido', inicio_previsto: diaDeslocado(0), fim_previsto: diaDeslocado(0),
    ocorrido_em: agora, inicio_lat: -22.9, inicio_lng: -43.11 },
  { ...base, id: '00000000-0000-4000-8000-000000009802', tipo: 'programado', tipo_servico: 'Manutenção de rede', placas: ['DEF4G56'],
    local_servico: 'Avenida Amaral Peixoto, Centro', descricao: 'Troca de poste', inicio_previsto: diaDeslocado(5), fim_previsto: diaDeslocado(7),
    ocorrido_em: null, inicio_lat: -22.89, inicio_lng: -43.12 },
  { ...base, id: '00000000-0000-4000-8000-000000009803', tipo: 'programado', tipo_servico: 'Lançamento de cabo', placas: ['GHI7J89'],
    local_servico: 'Rua São João, São Domingos', descricao: 'Lançamento aéreo', inicio_previsto: diaDeslocado(-6), fim_previsto: diaDeslocado(-2),
    ocorrido_em: null, inicio_lat: null, inicio_lng: null },
  // Fora da janela pública (encerrado há 20 dias): não aparece.
  { ...base, id: '00000000-0000-4000-8000-000000009804', tipo: 'programado', tipo_servico: 'Manutenção de rede', placas: [],
    local_servico: 'Rua Antiga, Fonseca', descricao: 'Serviço antigo', inicio_previsto: diaDeslocado(-22), fim_previsto: diaDeslocado(-20),
    ocorrido_em: null, inicio_lat: null, inicio_lng: null },
];

test.describe('serviços nas vias (lista pública das comunicações ao CISP)', () => {
  test('agrupa hoje, próximos e encerrados, busca e filtra por tipo, sem placas', async ({ page }) => {
    await instalarBackend(page, { comunicacoes: COMUNICACOES });
    // Sem sessão: o visitante vê a navegação pública, com a nova aba.
    await page.addInitScript(() => localStorage.removeItem('sb-localhost-auth-token'));
    await page.goto('/consulta/obras');
    await page.getByRole('navigation', { name: 'Navegação pública' }).getByRole('link', { name: 'Serviços nas vias' }).click();
    await expect(page).toHaveURL(/\/consulta\/servicos$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Serviços nas vias' })).toBeVisible();

    const hoje = page.getByRole('region', { name: /Acontecendo hoje/ });
    const proximos = page.getByRole('region', { name: /Próximos 15 dias/ });
    const recentes = page.getByRole('region', { name: /Encerrados nos últimos dias/ });
    await expect(hoje.getByRole('listitem')).toHaveCount(1);
    await expect(hoje).toContainText('Rua Moreira César, Icaraí');
    await expect(proximos.getByRole('listitem')).toHaveCount(1);
    await expect(proximos).toContainText('Avenida Amaral Peixoto, Centro');
    await expect(recentes.getByRole('listitem')).toHaveCount(1);
    await expect(recentes).toContainText('Rua São João, São Domingos');
    await expect(page.getByText('Rua Antiga, Fonseca')).toHaveCount(0);

    // Placas de veículos nunca aparecem na lista.
    for (const placa of ['ABC1D23', 'DEF4G56', 'GHI7J89']) await expect(page.getByText(placa)).toHaveCount(0);

    // "Ver no mapa" só quando há coordenada, e abre o mapa já na janela de 15 dias.
    await expect(recentes.getByRole('link', { name: 'Ver no mapa' })).toHaveCount(0);
    await expect(proximos.getByRole('link', { name: 'Ver no mapa' })).toHaveAttribute('href', '/consulta/mapa?categoria=manutencao&ampliar=1');
    await expect(hoje.getByRole('link', { name: 'Ver no mapa' })).toHaveAttribute('href', '/consulta/mapa?categoria=emergencia&ampliar=1');

    // Busca sem acento encontra o bairro acentuado.
    await page.getByRole('searchbox', { name: 'Buscar por rua, bairro, empresa ou serviço' }).fill('icarai');
    await expect(hoje.getByRole('listitem')).toHaveCount(1);
    await expect(proximos).toContainText('Nenhum serviço com esses filtros.');
    await expect(recentes).toContainText('Nenhum serviço com esses filtros.');

    await page.getByRole('searchbox', { name: 'Buscar por rua, bairro, empresa ou serviço' }).fill('');
    await page.getByLabel('Tipo').selectOption('programado');
    await expect(hoje).toContainText('Nenhum serviço com esses filtros.');
    await expect(proximos.getByRole('listitem')).toHaveCount(1);
    await expect(recentes.getByRole('listitem')).toHaveCount(1);
  });

  test('o "Ver no mapa" abre o mapa com os próximos 15 dias', async ({ page }) => {
    await instalarBackend(page, { comunicacoes: COMUNICACOES });
    await page.goto('/consulta/servicos');
    await page.getByRole('region', { name: /Próximos 15 dias/ }).getByRole('link', { name: 'Ver no mapa' }).click();
    await expect(page.getByRole('checkbox', { name: /Mostrar os próximos 15 dias/ })).toBeChecked();
  });

  test('sem comunicações, os grupos dizem que não há serviço', async ({ page }) => {
    await instalarBackend(page, { comunicacoes: [] });
    await page.goto('/consulta/servicos');
    await expect(page.getByText('Nenhum serviço comunicado para hoje.')).toBeVisible();
    await expect(page.getByText('Nenhum serviço programado para os próximos 15 dias.')).toBeVisible();
  });

  for (const largura of [390, 1280]) {
    test(`passa no axe e não rola na horizontal em ${largura}px`, async ({ page }) => {
      await instalarBackend(page, { comunicacoes: COMUNICACOES });
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto('/consulta/servicos');
      await expect(page.getByRole('region', { name: /Acontecendo hoje/ }).getByRole('listitem')).toHaveCount(1);
      const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(resultado.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      const excesso = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(excesso).toBeLessThanOrEqual(0);
    });
  }
});
