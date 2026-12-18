import { coordenadaTexto, lerCoordenada } from './licencas';

/** Ponto no formato do mapa: [longitude, latitude]. */
export type PontoMapa = [number, number];

/** Máximo de pontos de um caminho, como no banco (`csp_trajeto_forma`). */
export const MAX_PONTOS_CAMINHO = 100;

/** Comprimento aproximado do caminho, em metros inteiros (fórmula de haversine). */
export function metrosCaminho(caminho: PontoMapa[]): number {
  const raio = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  let total = 0;
  for (let i = 1; i < caminho.length; i++) {
    const [lng1, lat1] = caminho[i - 1];
    const [lng2, lat2] = caminho[i];
    const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
      + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
    total += 2 * raio * Math.asin(Math.sqrt(a));
  }
  return Math.round(total);
}

/** Comprimento para ler: "85 m" ou, a partir de 1 km, "1,2 km". */
export function textoDistancia(metros: number): string {
  return metros < 1000 ? `${metros} m` : `${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
}

/**
 * Lê um caminho digitado ou colado: um ponto por linha ("lat, lng", como o Google Maps copia).
 * Linhas em branco são ignoradas; `invalida` traz a primeira linha que não é coordenada de Niterói.
 */
export function lerCaminho(texto: string): { pontos: PontoMapa[]; invalida: string | null } {
  const pontos: PontoMapa[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim()) continue;
    const c = lerCoordenada(linha);
    if (!c) return { pontos, invalida: linha.trim() };
    pontos.push([c.lng, c.lat]);
  }
  return { pontos, invalida: null };
}

/** Caminho em texto, um ponto por linha ("lat, lng"), para o campo do formulário. */
export const caminhoTexto = (pontos: PontoMapa[]) => pontos.map(([lng, lat]) => coordenadaTexto(lat, lng)).join('\n');
