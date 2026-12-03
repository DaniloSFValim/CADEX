/** O cache da aplicação nunca pode controlar o editor, iframes ou desenvolvimento. */
export function bloquearWorker(hostname: string, producao: boolean, iframe: boolean, busca: string): boolean {
  const host = hostname.toLowerCase();
  const dominioLovable = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  const primeiro = host.split('.')[0] ?? '';
  const preview = dominioLovable && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(primeiro) || /^project--.+-dev$/.test(primeiro));
  const editor = ['lovableproject.com', 'lovableproject-dev.com', 'beta.lovable.dev'].some((d) => host === d || host.endsWith(`.${d}`));
  // Deploys de revisão do CADEX também não devem manter cache de aplicação.
  const revisaoCadex = host.endsWith('.vercel.app') && host.startsWith('cadex-') && host !== 'cadex-niteroi.vercel.app';
  return !producao || iframe || preview || editor || revisaoCadex || new URLSearchParams(busca).get('sw') === 'off';
}

export async function iniciarPwa(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const bloqueado = bloquearWorker(location.hostname, import.meta.env.PROD, window.self !== window.top, location.search);
  if (bloqueado) {
    const registros = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registros.filter((r) => [r.active, r.waiting, r.installing].some((w) => w && new URL(w.scriptURL).pathname === '/sw.js')).map((r) => r.unregister()));
    return;
  }
  const { registerSW } = await import('virtual:pwa-register');
  registerSW({ immediate: true });
}
