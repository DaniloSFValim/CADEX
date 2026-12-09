import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aplicarPrevia, ehRoboDePrevia, montarPrevia } from './previaCompartilhamento';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const meta = (html: string, attr: string, chave: string) =>
  html.match(new RegExp(`<meta\\s+${attr}="${chave}"\\s+content="([^"]*)"`))?.[1];

describe('ehRoboDePrevia', () => {
  it('reconhece os robôs de prévia e deixa passar navegadores', () => {
    expect(ehRoboDePrevia('WhatsApp/2.23.20.0 A')).toBe(true);
    expect(ehRoboDePrevia('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)')).toBe(true);
    expect(ehRoboDePrevia('TelegramBot (like TwitterBot)')).toBe(true);
    expect(ehRoboDePrevia('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(ehRoboDePrevia(null)).toBe(false);
  });
});

describe('montarPrevia', () => {
  it('título com o nível e a marca; descrição com o texto e até quando, na hora de Niterói', () => {
    const p = montarPrevia({ titulo: 'Interdição na Rua A', texto: 'Faixa fechada para obra.', nivel: 'urgente', fim: '2026-12-10T21:00:00Z' });
    expect(p.titulo).toBe('Urgente: Interdição na Rua A · CADEX Niterói');
    expect(p.descricao).toBe('Faixa fechada para obra. Até 10/12, 18:00.');
  });
  it('encurta texto longo sem passar de 200 caracteres', () => {
    const p = montarPrevia({ titulo: 'T', texto: 'palavra '.repeat(80), nivel: 'informativo', fim: '2026-12-10T21:00:00Z' });
    expect(p.descricao.length).toBeLessThanOrEqual(200);
    expect(p.descricao).toMatch(/palavra… Até 10\/12, 18:00\.$/);
  });
});

describe('aplicarPrevia no index.html real', () => {
  const previa = montarPrevia({ titulo: 'Desvio "na" <Av.> Central', texto: 'Use a Rua B & a Rua C.', nivel: 'atencao', fim: '2026-12-10T21:00:00Z' });
  const html = aplicarPrevia(indexHtml, previa, 'https://cadex-niteroi.vercel.app/consulta/obras');

  it('troca título, descrições e URL, escapando o texto do gestor', () => {
    expect(meta(html, 'property', 'og:title')).toBe('Atenção: Desvio &quot;na&quot; &lt;Av.&gt; Central · CADEX Niterói');
    expect(meta(html, 'property', 'og:description')).toBe('Use a Rua B &amp; a Rua C. Até 10/12, 18:00.');
    expect(meta(html, 'name', 'description')).toBe('Use a Rua B &amp; a Rua C. Até 10/12, 18:00.');
    expect(meta(html, 'property', 'og:url')).toBe('https://cadex-niteroi.vercel.app/consulta/obras');
    expect(meta(html, 'name', 'twitter:title')).toBe('Atenção: Desvio &quot;na&quot; &lt;Av.&gt; Central · CADEX Niterói');
    expect(html).toContain('<title>Atenção: Desvio &quot;na&quot; &lt;Av.&gt; Central · CADEX Niterói</title>');
  });

  it('mantém a imagem do brasão e o resto do HTML', () => {
    expect(meta(html, 'property', 'og:image')).toBe(meta(indexHtml, 'property', 'og:image'));
    expect(html.split('<meta').length - indexHtml.split('<meta').length).toBe(2);
    expect(html).toContain('<div id="root">');
  });
});
