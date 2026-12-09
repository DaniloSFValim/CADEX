/**
 * Prévia do link de compartilhamento (WhatsApp, Facebook, Telegram, X, LinkedIn...).
 *
 * Esses robôs não executam JavaScript: leem só as tags <meta> do HTML. Por isso o middleware
 * da Vercel (middleware.ts, na raiz) troca o título e a descrição da página inicial pelo aviso
 * público mais recente que está no ar. Este módulo é puro (sem Supabase nem DOM) para rodar
 * no middleware e nos testes.
 */

export interface AvisoParaPrevia {
  titulo: string;
  texto: string;
  nivel: 'informativo' | 'atencao' | 'urgente';
  fim: string;
}

/** Robôs que montam prévia de link ou indexam a página. Quem não é robô recebe o HTML de sempre. */
const ROBOS = /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|telegrambot|linkedinbot|slackbot|discordbot|skypeuripreview|pinterest|redditbot|applebot|googlebot|bingbot|embedly|vkshare|viber|mastodon|bluesky|iframely|opengraph/i;

export function ehRoboDePrevia(userAgent: string | null | undefined): boolean {
  return !!userAgent && ROBOS.test(userAgent);
}

const ROTULO: Record<AvisoParaPrevia['nivel'], string> = { informativo: 'Aviso', atencao: 'Atenção', urgente: 'Urgente' };

/** Descrição curta: o WhatsApp corta por volta de 2 linhas e o Facebook perto de 200 caracteres. */
const LIMITE_DESCRICAO = 200;

function encurtar(texto: string, limite: number): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (limpo.length <= limite) return limpo;
  const corte = limpo.slice(0, limite - 1);
  const espaco = corte.lastIndexOf(' ');
  return `${(espaco > limite * 0.6 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:–-]+$/, '')}…`;
}

function ateQuando(fim: string): string {
  return new Date(fim).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export function montarPrevia(aviso: AvisoParaPrevia): { titulo: string; descricao: string } {
  const ate = ` Até ${ateQuando(aviso.fim)}.`;
  return {
    titulo: `${ROTULO[aviso.nivel]}: ${aviso.titulo.trim()} · CADEX Niterói`,
    descricao: `${encurtar(aviso.texto, LIMITE_DESCRICAO - ate.length)}${ate}`,
  };
}

function escaparAtributo(valor: string): string {
  return valor.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Troca o conteúdo de uma <meta> existente, achada pelo atributo (property ou name). */
function trocarMeta(html: string, atributo: 'property' | 'name', chave: string, valor: string): string {
  const padrao = new RegExp(`(<meta\\s+${atributo}="${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s+content=")[^"]*(")`, 'i');
  return html.replace(padrao, (_m, ini: string, fim: string) => `${ini}${escaparAtributo(valor)}${fim}`);
}

/**
 * Aplica o aviso ao index.html: og:title, og:description, description, og:url e os equivalentes
 * do X (twitter:title/description, acrescentados se faltarem). A imagem segue o brasão.
 */
export function aplicarPrevia(html: string, previa: { titulo: string; descricao: string }, url: string): string {
  let saida = trocarMeta(html, 'property', 'og:title', previa.titulo);
  saida = trocarMeta(saida, 'property', 'og:description', previa.descricao);
  saida = trocarMeta(saida, 'name', 'description', previa.descricao);
  saida = trocarMeta(saida, 'property', 'og:url', url);
  const extras = [
    `<meta name="twitter:title" content="${escaparAtributo(previa.titulo)}" />`,
    `<meta name="twitter:description" content="${escaparAtributo(previa.descricao)}" />`,
  ].filter((tag) => !saida.includes(tag.slice(0, tag.indexOf(' content'))));
  if (extras.length) saida = saida.replace('</head>', `    ${extras.join('\n    ')}\n  </head>`);
  return saida.replace(/<title>[^<]*<\/title>/i, `<title>${escaparAtributo(previa.titulo)}</title>`);
}
