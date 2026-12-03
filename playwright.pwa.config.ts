import { defineConfig } from '@playwright/test';

/** Executar após npm run build: npm run test:pwa. Porta separada dos testes de desenvolvimento. */
export default defineConfig({
  testDir: 'e2e-pwa', workers: 2,
  use: { baseURL: 'http://localhost:5203', launchOptions: process.env['CHROMIUM_PATH'] ? { executablePath: process.env['CHROMIUM_PATH'], args: ['--no-sandbox'] } : {} },
  webServer: { command: 'npx vite preview --port 5203 --strictPort', url: 'http://localhost:5203', reuseExistingServer: false, timeout: 60_000 },
});
