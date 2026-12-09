import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import middleware from '../../middleware';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const WHATSAPP = 'WhatsApp/2.23.20.0 A';
const pedido = (ua: string) => new Request('https://cadex-niteroi.vercel.app/consulta/obras', { headers: { 'user-agent': ua } });
const aviso = { titulo: 'Interdição na Rua A', texto: 'Faixa fechada.', nivel: 'urgente', fim: '2026-12-10T21:00:00Z' };

describe('middleware da prévia', () => {
  let chamadas: string[];
  beforeEach(() => {
    chamadas = [];
    vi.stubEnv('VITE_SUPABASE_URL', 'https://projeto.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'chave-anon');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  function simular({ avisos = [aviso], supabaseOk = true, htmlOk = true }: { avisos?: unknown[]; supabaseOk?: boolean; htmlOk?: boolean } = {}) {
    vi.stubGlobal('fetch', vi.fn(async (entrada: string | URL) => {
      const url = String(entrada);
      chamadas.push(url);
      if (url.includes('/rest/v1/avisos_publicos')) return new Response(JSON.stringify(avisos), { status: supabaseOk ? 200 : 500 });
      if (url.endsWith('/index.html')) return new Response(indexHtml, { status: htmlOk ? 200 : 401 });
      throw new Error(`inesperado: ${url}`);
    }));
  }
  const segue = (r: Response) => r.headers.get('x-middleware-next') === '1';

  it('para o robô do WhatsApp, devolve o HTML com o aviso mais recente', async () => {
    simular();
    const r = await middleware(pedido(WHATSAPP));
    expect(segue(r)).toBe(false);
    const html = await r.text();
    expect(html).toContain('<meta property="og:title" content="Urgente: Interdição na Rua A · CADEX Niterói"');
    expect(r.headers.get('content-type')).toContain('text/html');
    expect(chamadas[0]).toContain('order=inicio.desc&limit=1');
  });

  it('pessoas seguem para o HTML estático, sem consultar nada', async () => {
    simular();
    const r = await middleware(pedido('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36'));
    expect(segue(r)).toBe(true);
    expect(chamadas).toHaveLength(0);
  });

  it('sem aviso no ar, falha do banco ou do HTML, segue com a prévia padrão', async () => {
    for (const caso of [{ avisos: [] }, { supabaseOk: false }, { htmlOk: false }]) {
      simular(caso);
      expect(segue(await middleware(pedido(WHATSAPP)))).toBe(true);
    }
    vi.stubEnv('VITE_SUPABASE_URL', '');
    simular();
    expect(segue(await middleware(pedido(WHATSAPP)))).toBe(true);
  });
});
