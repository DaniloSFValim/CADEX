/**
 * Middleware da Vercel: prévia do link da página inicial com o aviso público mais recente.
 *
 * Só age para robôs de prévia (WhatsApp, Facebook, X, Telegram...) e só na página inicial.
 * Qualquer falha (sem aviso no ar, Supabase fora, HTML indisponível) segue para o HTML
 * estático de sempre, com a prévia padrão do brasão. Pessoas nunca passam por aqui.
 */
import { next } from '@vercel/functions';
import { aplicarPrevia, ehRoboDePrevia, montarPrevia, type AvisoParaPrevia } from './src/lib/previaCompartilhamento';

export const config = { matcher: ['/', '/consulta/obras'] };

declare const process: { env: Record<string, string | undefined> };

/** Tempo máximo para não segurar o robô: sem resposta, vale a prévia padrão. */
const ESPERA_MS = 2500;

async function avisoMaisRecente(): Promise<AvisoParaPrevia | null> {
  const base = process.env.VITE_SUPABASE_URL;
  const chave = process.env.VITE_SUPABASE_ANON_KEY;
  if (!base || !chave) return null;
  const agora = new Date().toISOString();
  // A política do banco já entrega ao público só o que está no ar; o filtro se repete por clareza.
  const url = `${base}/rest/v1/avisos_publicos?select=titulo,texto,nivel,fim`
    + `&encerrado_em=is.null&inicio=lte.${encodeURIComponent(agora)}&fim=gt.${encodeURIComponent(agora)}`
    + '&order=inicio.desc&limit=1';
  const resposta = await fetch(url, { headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(ESPERA_MS) });
  if (!resposta.ok) return null;
  const linhas = (await resposta.json()) as AvisoParaPrevia[];
  return linhas[0] ?? null;
}

export default async function middleware(request: Request): Promise<Response> {
  if (!ehRoboDePrevia(request.headers.get('user-agent'))) return next();
  try {
    const aviso = await avisoMaisRecente();
    if (!aviso) return next();
    const pagina = await fetch(new URL('/index.html', request.url), { signal: AbortSignal.timeout(ESPERA_MS) });
    if (!pagina.ok) return next();
    const html = aplicarPrevia(await pagina.text(), montarPrevia(aviso), request.url);
    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // Curto: um aviso novo aparece na prévia em até 1 minuto.
        'cache-control': 'public, max-age=60',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'referrer-policy': 'strict-origin-when-cross-origin',
      },
    });
  } catch {
    return next();
  }
}
