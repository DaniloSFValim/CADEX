/**
 * Prévia do link da página inicial para robôs (WhatsApp, Facebook, X, Telegram...).
 *
 * Só chega aqui quem o vercel.json desvia: robôs de prévia em "/consulta/obras" (e em "/",
 * por redirecionamento). Pessoas nunca passam por esta função. Ela lê o aviso público mais
 * recente no ar e devolve o index.html com título e descrição trocados; sem aviso ou com
 * qualquer falha, devolve o index.html como está (a prévia padrão do brasão).
 *
 * Arquivo autossuficiente de propósito: o projeto é ESM e a função não importa nada local,
 * para não depender de como a Vercel resolve módulos no servidor.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

declare const process: { env: Record<string, string | undefined> };

export interface AvisoParaPrevia {
  titulo: string;
  texto: string;
  nivel: 'informativo' | 'atencao' | 'urgente';
  fim: string;
}

const ROTULO: Record<AvisoParaPrevia['nivel'], string> = { informativo: 'Aviso', atencao: 'Atenção', urgente: 'Urgente' };
const LIMITE_DESCRICAO = 200;
const ESPERA_MS = 2500;
const ORIGEM_PADRAO = 'https://cadex-niteroi.vercel.app';

function encurtar(texto: string, limite: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (limpo.length <= limite) return limpo;
  const corte = limpo.slice(0, limite - 1);
  const espaco = corte.lastIndexOf(' ');
  return `${(espaco > limite * 0.6 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:–-]+$/, '')}…`;
}

export function montarPrevia(aviso: AvisoParaPrevia): { titulo: string; descricao: string } {
  const ate = ` Até ${new Date(aviso.fim).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  })}.`;
  return {
    titulo: `${ROTULO[aviso.nivel] ?? 'Aviso'}: ${aviso.titulo.trim()} · CADEX Niterói`,
    descricao: `${encurtar(aviso.texto, LIMITE_DESCRICAO - ate.length)}${ate}`,
  };
}

function escapar(valor: string): string {
  return valor.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function trocarMeta(html: string, atributo: 'property' | 'name', chave: string, valor: string): string {
  const padrao = new RegExp(`(<meta\\s+${atributo}="${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s+content=")[^"]*(")`, 'i');
  return html.replace(padrao, (_m, ini: string, fim: string) => `${ini}${escapar(valor)}${fim}`);
}

/** Troca título, descrições e URL do index.html e acrescenta as do X; a imagem segue o brasão. */
export function aplicarPrevia(html: string, previa: { titulo: string; descricao: string }, url: string): string {
  let saida = trocarMeta(html, 'property', 'og:title', previa.titulo);
  saida = trocarMeta(saida, 'property', 'og:description', previa.descricao);
  saida = trocarMeta(saida, 'name', 'description', previa.descricao);
  saida = trocarMeta(saida, 'property', 'og:url', url);
  const extras = [
    `<meta name="twitter:title" content="${escapar(previa.titulo)}" />`,
    `<meta name="twitter:description" content="${escapar(previa.descricao)}" />`,
  ].filter((tag) => !saida.includes(tag.slice(0, tag.indexOf(' content'))));
  if (extras.length) saida = saida.replace('</head>', `    ${extras.join('\n    ')}\n  </head>`);
  return saida.replace(/<title>[^<]*<\/title>/i, `<title>${escapar(previa.titulo)}</title>`);
}

async function avisoMaisRecente(): Promise<AvisoParaPrevia | null> {
  const base = process.env.VITE_SUPABASE_URL;
  const chave = process.env.VITE_SUPABASE_ANON_KEY;
  if (!base || !chave) return null;
  const agora = encodeURIComponent(new Date().toISOString());
  // A política do banco já entrega ao público só o que está no ar; o filtro se repete por clareza.
  const url = `${base}/rest/v1/avisos_publicos?select=titulo,texto,nivel,fim`
    + `&encerrado_em=is.null&inicio=lte.${agora}&fim=gt.${agora}&order=inicio.desc&limit=1`;
  const r = await fetch(url, { headers: { apikey: chave, Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(ESPERA_MS) });
  if (!r.ok) return null;
  const linhas = (await r.json()) as AvisoParaPrevia[];
  return Array.isArray(linhas) && linhas[0] ? linhas[0] : null;
}

/** HTML mínimo com a prévia padrão, para quando nem o index.html puder ser lido. */
const HTML_PADRAO = `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8" />
<title>CADEX · Cadastro de Executores</title>
<meta property="og:title" content="CADEX – Cadastro de Executores" />
<meta property="og:description" content="Consulte se a empresa que vai fazer obra ou serviço na via pública, no subsolo ou na rede aérea de Niterói está inscrita e apta." />
<meta property="og:image" content="${ORIGEM_PADRAO}/og-brasao.png" />
<meta property="og:url" content="${ORIGEM_PADRAO}/" />
</head><body><a href="${ORIGEM_PADRAO}/">CADEX Niterói</a></body></html>`;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  const origem = typeof host === 'string' && host ? `https://${host}` : ORIGEM_PADRAO;
  const url = `${origem}/consulta/obras`;
  let html = HTML_PADRAO;
  try {
    const pagina = await fetch(`${origem}/index.html`, { signal: AbortSignal.timeout(ESPERA_MS) });
    if (pagina.ok) html = await pagina.text();
    const aviso = await avisoMaisRecente().catch(() => null);
    if (aviso && pagina.ok) html = aplicarPrevia(html, montarPrevia(aviso), url);
  } catch {
    // Prévia padrão: o robô sempre recebe uma resposta válida.
  }
  res.statusCode = 200;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  // Curto: um aviso novo aparece na prévia em até 1 minuto.
  res.setHeader('cache-control', 'public, max-age=60, s-maxage=60');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(html);
}
