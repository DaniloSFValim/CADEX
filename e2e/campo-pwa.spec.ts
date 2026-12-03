import { expect, test } from '@playwright/test';
import QRCode from 'qrcode';
import { instalarBackend } from './apoio/backend';
import { licenca } from './apoio/dados';

const QR_EMPRESA = 'https://cadex-niteroi.vercel.app/consulta/empresa/OP1';

async function cameraComQr(page: import('@playwright/test').Page, conteudo = QR_EMPRESA) {
  const data = await QRCode.toDataURL(conteudo, { width: 640, margin: 4 });
  await page.addInitScript((src) => {
    const streams: MediaStream[] = [];
    Object.assign(window, { cameraTeste: { streams } });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 640;
      const img = new Image(); img.src = src; await img.decode();
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas indisponível');
      ctx.drawImage(img, 0, 0); const stream = canvas.captureStream(10); streams.push(stream); return stream;
    }});
    // Exercita o fallback real ZXing, em vez de um resultado de detector simulado.
    Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: undefined });
  }, data);
}

test('câmera lê um QR real e abre a ficha da empresa, liberando os recursos', async ({ page }) => {
  await instalarBackend(page);
  await cameraComQr(page);
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page).toHaveURL(/\/consulta\/empresa\/OP1$/);
  await expect(page.getByRole('heading', { name: 'Operadora Um S.A.', exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const dados = (window as unknown as { cameraTeste: { streams: MediaStream[] } }).cameraTeste;
    return dados.streams.length > 0 && dados.streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'));
  })).toBe(true);
});

test('permissão recusada permite ler imagem real sem acessar câmera', async ({ page }) => {
  await instalarBackend(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('Recusada', 'NotAllowedError'); } });
  });
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page.getByRole('alert')).toContainText('Acesso à câmera recusado');
  const bytes = await QRCode.toBuffer(QR_EMPRESA, { width: 640, margin: 4 });
  await page.getByLabel('Imagem com QR Code').setInputFiles({ name: 'empresa.png', mimeType: 'image/png', buffer: bytes });
  await expect(page).toHaveURL(/\/consulta\/empresa\/OP1$/);
  await expect(page.getByRole('heading', { name: 'Operadora Um S.A.', exact: true })).toBeVisible();
});

test('QR externo mostra apenas texto e não navega para outro site', async ({ page }) => {
  await instalarBackend(page);
  await cameraComQr(page, 'https://invasor.test/licenca/abc');
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page.getByRole('alert')).toContainText('não é uma página pública reconhecida');
  await expect(page.getByLabel('Conteúdo do QR Code desconhecido')).toHaveValue('https://invasor.test/licenca/abc');
  expect(page.url()).toContain('/consulta');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('fechar o leitor interrompe a câmera mesmo sem QR', async ({ page }) => {
  await instalarBackend(page);
  await page.addInitScript(() => {
    const streams: MediaStream[] = []; Object.assign(window, { cameraTeste: { streams } });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 640;
      const stream = canvas.captureStream(); streams.push(stream); return stream;
    }});
  });
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { cameraTeste: { streams: MediaStream[] } }).cameraTeste.streams.length)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Fechar janela' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { cameraTeste: { streams: MediaStream[] } }).cameraTeste.streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended')))).toBe(true);
});

test('SEI preserva o número da licença e oferece consulta oficial sem parâmetros inventados', async ({ page }) => {
  const l = licenca({ processo_sei: 'NIT-050120/000123/2026' });
  await instalarBackend(page, { licencas: [l] });
  await page.goto(`/obras/${l.id}`);
  await page.getByRole('button', { name: 'NIT-050120/000123/2026', exact: true }).click();
  await expect(page.getByLabel('Número do processo para consulta')).toHaveValue('NIT-050120/000123/2026');
  await expect(page.getByRole('link', { name: 'Abrir consulta oficial' })).toHaveAttribute('href', 'https://portalsei.rj.gov.br/pesquisaprocessualmunicipios');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copiar número' }).click();
  await expect(page.getByRole('status')).toContainText('Número copiado');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('NIT-050120/000123/2026');
});

test('sem internet a ficha não atesta situação atual e nenhum worker registra no desenvolvimento', async ({ page }) => {
  await instalarBackend(page);
  await page.goto('/consulta/empresa/OP1');
  await expect(page.getByRole('heading', { name: 'Operadora Um S.A.', exact: true })).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByRole('alert')).toContainText('situação atual de licenças e empresas só pode ser confirmada com internet');
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
});

test('leitor mantém conteúdo acessível no celular', async ({ page }) => {
  await instalarBackend(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('Sem câmera', 'NotFoundError'); } });
  });
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page.getByRole('button', { name: 'Escolher imagem' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});


test('QR da placa abre a licença e lê a situação atual', async ({ page }) => {
  const l = licenca({ codigo_publico: 'teste-qr-licenca', escopo: 'Rede em Rua A' });
  const backend = await instalarBackend(page, { licencas: [l] });
  await cameraComQr(page, 'https://cadex-niteroi.vercel.app/licenca/teste-qr-licenca');
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page).toHaveURL(/\/licenca\/teste-qr-licenca$/);
  await expect(page.getByRole('heading', { name: 'Em execução', exact: true })).toBeVisible();
  expect(backend.de('rpc/licenca_publica').length).toBeGreaterThan(0);
});

test('QR de documento abre a conferência e consulta o registro atual', async ({ page }) => {
  await instalarBackend(page);
  await page.route('**/rest/v1/rpc/verificar_documento', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ tipo: 'notificacao', numero: 7, emitido_em: '2026-12-03T12:00:00Z', razao_social: 'Operadora Um S.A.', codigo_cadex: 'OP1', situacao_atual: 'apta', validade_ate: '2099-12-31' }) }));
  await cameraComQr(page, 'https://cadex-niteroi.vercel.app/documento/ABC123');
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page).toHaveURL(/\/documento\/ABC123$/);
  await expect(page.getByText('Documento autêntico', { exact: true })).toBeVisible();
  await expect(page.getByText('Operadora Um S.A.', { exact: true })).toBeVisible();
});


test('permissão que chega depois de fechar não mantém a câmera ativa', async ({ page }) => {
  await instalarBackend(page);
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    Object.assign(window, { cameraTeste: { streams } });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 640;
      const stream = canvas.captureStream(); streams.push(stream); return stream;
    }});
  });
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => {
    const streams = (window as unknown as { cameraTeste: { streams: MediaStream[] } }).cameraTeste.streams;
    return streams.length > 0 && streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'));
  })).toBe(true);
});


test('detector nativo reconhece o QR e abre a ficha sem fallback', async ({ page }) => {
  await instalarBackend(page);
  await cameraComQr(page);
  await page.addInitScript(() => {
    class Detector {
      static async getSupportedFormats() { return ['qr_code']; }
      async detect() { return [{ rawValue: 'https://cadex-niteroi.vercel.app/consulta/empresa/OP1' }]; }
    }
    Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: Detector });
  });
  await page.goto('/consulta');
  await page.getByRole('button', { name: 'Escanear QR Code' }).click();
  await expect(page).toHaveURL(/\/consulta\/empresa\/OP1$/);
  await expect(page.getByRole('heading', { name: 'Operadora Um S.A.', exact: true })).toBeVisible();
});
