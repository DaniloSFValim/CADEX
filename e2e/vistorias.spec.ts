import { expect, test } from '@playwright/test';
import { instalarBackend, SB } from './apoio/backend';
import type { VistoriaIa } from '../src/lib/vistoriaIa';
import { CAMPOS_VAZIOS } from '../src/lib/vistoriaCampos';

test('fiscal ordena e legenda fotos, registra relatório fotográfico sem IA, edita, exporta PDF e exclui', async ({ page, context }) => {
  await instalarBackend(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -22.898, longitude: -43.12, accuracy: 5 });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAAU0lEQVR4nO3PQQ3AIADAQEA1IpCDwIngcVnSU9DOfc/4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaB9IDcCGAuJbIkAAAAASUVORK5CYII=', 'base64');
  const vistorias: VistoriaIa[] = [];
  const json = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request(); const path = new URL(req.url()).pathname;
    if (!path.includes('vistoria')) return route.fallback();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: json });
    if (path.includes('/storage/') && path.includes('/sign/')) return route.fulfill({ json: { signedURL: '/object/vistorias/avulsas/foto.png' }, headers: json });
    if (path.includes('/storage/') && req.method() === 'GET') return route.fulfill({ body: png, contentType: 'image/png', headers: json });
    if (path.includes('/storage/')) return route.fulfill({ json: { Key: 'avulsas/foto.png' }, headers: json });
    if (req.method() === 'DELETE' && path.includes('/rest/')) {
      const v = vistorias.shift(); return route.fulfill({ json: v ? [{ id: v.id }] : [], headers: json });
    }
    if (path.includes('/functions/')) throw new Error('O relatório fotográfico não chama funções de IA.');
    // Registro da emissão do PDF (RPC): devolve a emissão, sem criar vistoria.
    if (path.endsWith('/rpc/registrar_emissao_vistoria')) {
      return route.fulfill({ json: [{ emitido_em: '2026-12-03T18:05:00Z', ip: '203.0.113.7', emissor_nome: 'Fiscal Teste', codigo_verificacao: 'RVC-TESTE-0001' }], headers: json });
    }
    if (req.method() === 'POST') {
      const dados = req.postDataJSON();
      vistorias.push({ ...CAMPOS_VAZIOS, ...dados, id: '00000000-0000-4000-8000-000000000001', numero: 128, status: 'processando', relatorio: null, erro: null, modelo: null, criado_em: '2026-12-03T18:00:00Z', atualizado_em: '2026-12-03T18:00:00Z', concluido_em: null });
      return route.fulfill({ json: { id: vistorias[0]?.id }, headers: json });
    }
    if (req.method() === 'PATCH') {
      const dados = req.postDataJSON();
      expect(Object.keys(dados)).not.toContain('relatorio');
      expect(Object.keys(dados)).not.toContain('status');
      const v = vistorias[0]; if (v) Object.assign(v, dados);
      return route.fulfill({ json: [{ id: v?.id }], headers: json });
    }
    return route.fulfill({ json: vistorias, headers: json });
  });
  await page.goto('/vistorias');
  await page.getByRole('button', { name: 'Usar minha localização' }).click();
  await expect(page.getByRole('textbox', { name: 'Local', exact: true })).toHaveValue('Coordenadas: -22.898, -43.12');
  await page.getByRole('combobox', { name: 'Empresa envolvida' }).fill('Empresa Teste');
  await page.getByRole('textbox', { name: 'Processo SEI / Protocolo' }).fill('040/123/2026');
  await page.getByRole('textbox', { name: /Fatos verificados/ }).fill('Vala aberta sem proteção na calçada.');
  await page.getByLabel('Fotos da vistoria').setInputFiles([
    { name: 'geral.png', mimeType: 'image/png', buffer: png }, { name: 'detalhe.png', mimeType: 'image/png', buffer: png },
  ]);
  await page.getByLabel('Fotos da vistoria').setInputFiles([
    { name: 'c.png', mimeType: 'image/png', buffer: png }, { name: 'd.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.getByText('4 foto(s) · organizadas automaticamente no PDF, sem cortes')).toBeVisible();
  await page.getByRole('textbox', { name: 'Legenda da foto 1' }).fill('Vista geral');
  await page.getByRole('textbox', { name: 'Legenda da foto 2' }).fill('Detalhe da vala');
  await page.getByRole('button', { name: 'Mover foto 2 para cima' }).click();
  await expect(page.getByRole('textbox', { name: 'Legenda da foto 1' })).toHaveValue('Detalhe da vala');
  await expect(page.getByRole('button', { name: 'Gerar rascunho do despacho' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Parecer do fiscal' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Registrar relatório', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Editar vistoria', exact: true })).toBeVisible();
  expect(vistorias[0]?.latitude).toBe(-22.898);
  expect(vistorias[0]?.legendas).toEqual(['Detalhe da vala', 'Vista geral', '', '']);
  await expect(page.getByText('1. Detalhe da vala', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar vistoria', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar vistoria', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Legenda da foto 2' })).toHaveValue('Vista geral');
  await dialog.getByRole('textbox', { name: 'Legenda da foto 2' }).fill('Vista geral da calçada');
  await dialog.getByRole('textbox', { name: /Fatos verificados/ }).fill('Vala aberta sem tapume nem sinalização.');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Vala aberta sem tapume nem sinalização.', { exact: true })).toBeVisible();
  expect(vistorias[0]?.legendas).toEqual(['Detalhe da vala', 'Vista geral da calçada', '', '']);
  await expect(page.getByRole('button', { name: 'Reexecutar IA' })).toHaveCount(0);
  await page.screenshot({ path: '/tmp/browser/cadex-desktop.png' });
  await page.setViewportSize({ width: 459, height: 1067 });
  await page.screenshot({ path: '/tmp/browser/cadex-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Visualizar PDF' }).click();
  const previa = page.getByRole('dialog', { name: 'Pré-visualização do relatório' });
  await expect(previa.getByText('1 folha de fotos + informações complementares (2 folhas, retrato)')).toBeVisible();
  await expect(previa.getByTestId('hash-previa')).toHaveText(/^([0-9A-F]{4} ){15}[0-9A-F]{4}$/);
  await expect(previa.getByTitle('Relatório em PDF')).toBeVisible();
  const download = page.waitForEvent('download');
  await previa.getByRole('button', { name: 'Baixar PDF' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toBe('RVC-128-040_123_2026.pdf');
  await arquivo.saveAs('/tmp/cadex-align/qa/fluxo-rvc.pdf');
  await previa.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(previa).toHaveCount(0);
  await page.getByRole('button', { name: 'Excluir relatório' }).click();
  await page.getByRole('dialog', { name: 'Excluir relatório' }).getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Vala aberta sem tapume nem sinalização.', { exact: true })).toHaveCount(0);
  expect(vistorias).toHaveLength(0);
});
