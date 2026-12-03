import { expect, test } from '@playwright/test';

test('aplicação publicada abre a casca offline sem guardar consultas e permite desligar cache', async ({ page }) => {
  await page.route('http://localhost:54321/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/consulta');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const urls = await page.evaluate(async () => {
    const tudo: string[] = [];
    for (const nome of await caches.keys()) {
      for (const request of await (await caches.open(nome)).keys()) tudo.push(request.url);
    }
    return tudo;
  });
  expect(urls.some((u) => new URL(u).pathname === '/brasao-niteroi.png')).toBe(true);
  expect(urls.some((u) => /54321|\/rest\/v1|\/auth\/v1/.test(u))).toBe(false);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('situação atual de licenças e empresas só pode ser confirmada com internet');
  await page.context().setOffline(false);
  await page.goto('/consulta?sw=off');
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});
