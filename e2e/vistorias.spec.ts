import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { instalarBackend, SB } from './apoio/backend';
import type { VistoriaIa } from '../src/lib/vistoriaIa';
import { CAMPOS_VAZIOS, diaSemanaDoDia } from '../src/lib/vistoriaCampos';

/** Hoje em Brasília (AAAA-MM-DD), como hojeNiteroi(); importar aquele módulo traria o cliente Supabase. */
const hojeNiteroi = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

test('fiscal ordena e legenda fotos, registra relatório fotográfico sem IA, edita, exporta PDF e exclui', async ({ page, context }) => {
  await instalarBackend(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -22.898, longitude: -43.12, accuracy: 5 });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAAU0lEQVR4nO3PQQ3AIADAQEA1IpCDwIngcVnSU9DOfc/4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaB9IDcCGAuJbIkAAAAASUVORK5CYII=', 'base64');
  const vistorias: VistoriaIa[] = [];
  const arquivosRegistrados: string[] = [];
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
    // Hash do arquivo gerado, gravado na emissão para a conferência pública.
    if (path.endsWith('/rpc/registrar_arquivo_vistoria')) {
      const { _hash_arquivo } = req.postDataJSON() as { _hash_arquivo: string };
      expect(_hash_arquivo).toMatch(/^[0-9a-f]{64}$/);
      arquivosRegistrados.push(_hash_arquivo);
      return route.fulfill({ status: 204, headers: json });
    }
    if (path.endsWith('/rpc/registrar_emissao_vistoria')) {
      // A listagem passa a contar a emissão (embed vistoria_emissoes(count)): a data do relatório trava.
      if (vistorias[0]) Object.assign(vistorias[0], { vistoria_emissoes: [{ count: 1 }] });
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
  // Data do relatório: hoje em Brasília, com o dia da semana calculado.
  const hoje = hojeNiteroi();
  await expect(page.getByLabel('Data do relatório')).toHaveValue(hoje);
  await expect(page.getByTestId('dia-semana')).toHaveText(diaSemanaDoDia(hoje));
  await page.getByRole('button', { name: 'Usar minha localização' }).click();
  await expect(page.getByRole('textbox', { name: 'Local', exact: true })).toHaveValue('Coordenadas: -22.898, -43.12');
  await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-22.898000');
  await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('-43.120000');
  await expect(page.getByText('Lidas pelo GPS · precisão ±5 m')).toBeVisible();
  // O tipo não tem valor padrão: sem escolher, o registro é recusado.
  await expect(page.getByRole('combobox', { name: 'Tipo de vistoria' })).toHaveValue('');
  await page.getByRole('combobox', { name: 'Tipo de vistoria' }).selectOption('drenagem');
  await page.getByRole('textbox', { name: 'Responsável pela vistoria' }).fill('Ana Souza');
  await page.getByRole('textbox', { name: 'Cargo', exact: true }).fill('Fiscal de Posturas');
  await page.getByRole('textbox', { name: 'Matrícula' }).fill('123.456-7');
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
  expect(vistorias[0]?.tipo).toBe('drenagem');
  expect(vistorias[0]?.data_relatorio).toBe(hoje);
  expect(vistorias[0]?.resp_cargo).toBe('Fiscal de Posturas');
  expect(vistorias[0]?.legendas).toEqual(['Detalhe da vala', 'Vista geral', '', '']);
  await expect(page.getByText('1. Detalhe da vala', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar vistoria', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar vistoria', exact: true });
  await expect(dialog.getByRole('textbox', { name: 'Legenda da foto 2' })).toHaveValue('Vista geral');
  await dialog.getByRole('textbox', { name: 'Legenda da foto 2' }).fill('Vista geral da calçada');
  await dialog.getByRole('textbox', { name: /Fatos verificados/ }).fill('Vala aberta sem tapume nem sinalização.');
  // Coordenadas à mão (vírgula decimal): o ponto deixa de ser leitura do GPS.
  await dialog.getByRole('textbox', { name: 'Latitude' }).fill('-22,885243');
  await dialog.getByRole('textbox', { name: 'Longitude' }).fill('-43,125199');
  await expect(dialog.getByText('Informadas manualmente')).toBeVisible();
  // Lat/long trocadas: aviso, sem bloquear.
  await dialog.getByRole('textbox', { name: 'Latitude' }).fill('-43,125199');
  await expect(dialog.getByText(/fora de Niterói/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Latitude' }).fill('-22,885243');
  await expect(dialog.getByText(/fora de Niterói/)).toHaveCount(0);
  // Relatório de 2026: o número pode ser trocado.
  await expect(dialog.getByRole('textbox', { name: 'Número do relatório' })).toHaveValue('128');
  await dialog.getByRole('textbox', { name: 'Número do relatório' }).fill('45');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Vala aberta sem tapume nem sinalização.', { exact: true })).toBeVisible();
  expect(vistorias[0]?.legendas).toEqual(['Detalhe da vala', 'Vista geral da calçada', '', '']);
  expect(vistorias[0]?.numero).toBe(45);
  expect(vistorias[0]?.latitude).toBe(-22.885243);
  expect(vistorias[0]?.longitude).toBe(-43.125199);
  expect(vistorias[0]?.precisao_gps).toBeNull();
  await expect(page.getByText('RVC nº 45')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reexecutar IA' })).toHaveCount(0);
  await page.screenshot({ path: '/tmp/browser/cadex-desktop.png' });
  await page.setViewportSize({ width: 459, height: 1067 });
  await page.screenshot({ path: '/tmp/browser/cadex-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Visualizar PDF' }).click();
  const previa = page.getByRole('dialog', { name: 'Pré-visualização do relatório' });
  await expect(previa.getByText('4 fotos em 1 folha + informações complementares (2 folhas, retrato)')).toBeVisible();
  await expect(previa.getByTestId('hash-previa')).toHaveText(/^([0-9A-F]{4} ){15}[0-9A-F]{4}$/);
  await expect(previa.getByTitle('Relatório em PDF')).toBeVisible();
  const download = page.waitForEvent('download');
  await previa.getByRole('button', { name: 'Baixar PDF' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toBe('RVC-45-040_123_2026.pdf');
  await arquivo.saveAs('/tmp/cadex-align/qa/fluxo-rvc.pdf');
  // O hash gravado na emissão é o do arquivo baixado: a conferência pública compara exatamente este PDF.
  const baixado = readFileSync('/tmp/cadex-align/qa/fluxo-rvc.pdf');
  expect(arquivosRegistrados).toEqual([createHash('sha256').update(baixado).digest('hex')]);
  await previa.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(previa).toHaveCount(0);
  // Depois da emissão do PDF, a data do relatório fica fixa.
  await page.getByRole('button', { name: 'Editar vistoria', exact: true }).click();
  const edicao = page.getByRole('dialog', { name: 'Editar vistoria', exact: true });
  await expect(edicao.getByLabel('Data do relatório')).toBeDisabled();
  await expect(edicao.getByText('Fixada na emissão do PDF.')).toBeVisible();
  await edicao.getByRole('button', { name: 'Fechar janela' }).click();
  await page.getByRole('button', { name: 'Excluir relatório' }).click();
  await page.getByRole('dialog', { name: 'Excluir relatório' }).getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Vala aberta sem tapume nem sinalização.', { exact: true })).toHaveCount(0);
  expect(vistorias).toHaveLength(0);
});
