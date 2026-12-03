import { ORIGEM_PUBLICA_CADEX } from './servicosExternos';

/** Aceita somente páginas públicas conhecidas; não executa URLs, consultas ou fragmentos do QR. */
export function destinoQr(texto: string, origem: string): string | null {
  const limpo = texto.trim();
  if (!limpo || limpo.length > 2048 || limpo.includes('\\') || [...limpo].some((c) => c.charCodeAt(0) <= 32)) return null;
  try {
    const url = new URL(limpo, origem);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    if (![new URL(origem).origin, ORIGEM_PUBLICA_CADEX].includes(url.origin)) return null;
    if (url.search || url.hash || /%/.test(url.pathname)) return null;
    if (!/^\/(?:licenca|documento|consulta\/empresa)\/[A-Za-z0-9-]{1,100}\/?$/.test(url.pathname)) return null;
    return url.pathname.replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function mensagemCamera(erro: unknown): string {
  const nome = erro instanceof DOMException ? erro.name : '';
  if (nome === 'NotAllowedError' || nome === 'SecurityError') return 'Acesso à câmera recusado. Libere a câmera nas permissões do navegador ou escolha uma imagem.';
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhuma câmera disponível. Escolha uma imagem com o QR Code.';
  if (nome === 'NotReadableError') return 'A câmera está ocupada. Feche outros aplicativos e tente novamente.';
  return 'Não foi possível iniciar a câmera. Tente novamente ou escolha uma imagem.';
}
