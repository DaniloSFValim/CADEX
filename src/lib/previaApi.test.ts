import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { aplicarPrevia, montarPrevia } from '../../api/previa';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const meta = (html: string, attr: string, chave: string) =>
  html.match(new RegExp(`<meta\\s+${attr}="${chave}"\\s+content="([^"]*)"`))?.[1];
const aviso = { titulo: 'Interdição na Rua A', texto: 'Faixa fechada.', nivel: 'urgente', fim: '2026-12-10T21:00:00Z' };

describe('regras do vercel.json', () => {
  const regraRobo = vercel.rewrites.find((r: { destination: string }) => r.destination === '/api/previa');
  const robo = new RegExp(`^${regraRobo.has[0].value}$`);

  it('só robôs de prévia casam com a condição; navegadores comuns, não', () => {
    for (const ua of ['WhatsApp/2.23.20.0 A', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'TelegramBot (like TwitterBot)', 'LinkedInBot/1.0', 'Mozilla/5.0 (compatible; Googlebot/2.1)']) expect(robo.test(ua)).toBe(true);
    for (const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36']) expect(robo.test(ua)).toBe(false);
  });

  it('as regras novas sempre exigem a condição, e o desvio vem antes do retorno ao index.html', () => {
    expect(vercel.redirects.every((r: { has?: unknown[] }) => r.has?.length === 1)).toBe(true);
    const i = vercel.rewrites.indexOf(regraRobo);
    expect(vercel.rewrites[i + 1].destination).toBe('/index.html');
    expect(vercel.redirects[0].has[0].value).toBe(regraRobo.has[0].value);
  });
});

describe('montarPrevia e aplicarPrevia', () => {
  it('título com nível e marca; descrição com texto e até quando, na hora de Niterói', () => {
    const p = montarPrevia({ ...aviso, nivel: 'urgente' });
    expect(p).toEqual({ titulo: 'Urgente: Interdição na Rua A · CADEX Niterói', descricao: 'Faixa fechada. Até 10/12, 18:00.' });
  });
  it('encurta texto longo sem passar de 200 caracteres', () => {
    const p = montarPrevia({ ...aviso, nivel: 'informativo', texto: 'palavra '.repeat(80) });
    expect(p.descricao.length).toBeLessThanOrEqual(200);
    expect(p.descricao).toMatch(/palavra… Até 10\/12, 18:00\.$/);
  });
  it('troca as tags do index.html real, escapando o texto, e mantém o brasão e o app', () => {
    const html = aplicarPrevia(indexHtml, montarPrevia({ ...aviso, titulo: 'Desvio "na" <Av.>', nivel: 'atencao', texto: 'B & C.' }), 'https://x.app/consulta/obras');
    expect(meta(html, 'property', 'og:title')).toBe('Atenção: Desvio &quot;na&quot; &lt;Av.&gt; · CADEX Niterói');
    expect(meta(html, 'property', 'og:description')).toBe('B &amp; C. Até 10/12, 18:00.');
    expect(meta(html, 'name', 'description')).toBe('B &amp; C. Até 10/12, 18:00.');
    expect(meta(html, 'property', 'og:url')).toBe('https://x.app/consulta/obras');
    expect(meta(html, 'name', 'twitter:title')).toBe('Atenção: Desvio &quot;na&quot; &lt;Av.&gt; · CADEX Niterói');
    expect(meta(html, 'property', 'og:image')).toBe(meta(indexHtml, 'property', 'og:image'));
    expect(html).toContain('<div id="root"></div>');
    expect(html.match(/<script[^>]*type="module"/g)?.length).toBe(indexHtml.match(/<script[^>]*type="module"/g)?.length);
  });
});

describe('função api/previa', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://projeto.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'chave-anon');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  function simular({ avisos = [aviso] as unknown, supabase = 200, pagina = 200, lancar = false } = {}) {
    const chamadas: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (entrada: string) => {
      chamadas.push(String(entrada));
      if (lancar) throw new Error('rede fora');
      if (String(entrada).includes('/rest/v1/avisos_publicos')) return new Response(JSON.stringify(avisos), { status: supabase });
      return new Response(indexHtml, { status: pagina });
    }));
    return chamadas;
  }
  async function chamar() {
    const saida = { status: 0, headers: {} as Record<string, string>, corpo: '' };
    const res = {
      set statusCode(v: number) { saida.status = v; },
      setHeader: (k: string, v: string) => { saida.headers[k] = v; },
      end: (c: string) => { saida.corpo = c; },
    } as unknown as ServerResponse;
    await handler({ headers: { host: 'cadex-niteroi.vercel.app' } } as unknown as IncomingMessage, res);
    return saida;
  }

  it('com aviso no ar, devolve o index.html com a prévia do aviso', async () => {
    const chamadas = simular();
    const r = await chamar();
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(meta(r.corpo, 'property', 'og:title')).toBe('Urgente: Interdição na Rua A · CADEX Niterói');
    expect(chamadas).toContain('https://cadex-niteroi.vercel.app/index.html');
    expect(chamadas.find((c) => c.includes('avisos_publicos'))).toContain('order=inicio.desc&limit=1');
  });

  it('sem aviso, com o banco fora ou sem variáveis, devolve o index.html intacto', async () => {
    for (const caso of [{ avisos: [] }, { supabase: 500 }]) {
      simular(caso);
      expect((await chamar()).corpo).toBe(indexHtml);
    }
    vi.stubEnv('VITE_SUPABASE_URL', '');
    simular();
    expect((await chamar()).corpo).toBe(indexHtml);
  });

  it('sem o index.html ou sem rede, ainda responde 200 com a prévia padrão', async () => {
    for (const caso of [{ pagina: 404 }, { lancar: true }]) {
      simular(caso);
      const r = await chamar();
      expect(r.status).toBe(200);
      expect(meta(r.corpo, 'property', 'og:title')).toBe('CADEX – Cadastro de Executores');
    }
  });
});
