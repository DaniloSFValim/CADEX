import type { Camada } from './camadasPublicas';

/** Quando, em relação a hoje: a lista separa o que acontece agora, o que vem e o que terminou. */
export type Momento = 'agora' | 'proximos' | 'encerrados';

export const MOMENTOS: { valor: Momento; titulo: string; vazio: string }[] = [
  { valor: 'agora', titulo: 'Acontecendo agora', vazio: 'Nada acontecendo agora com as camadas marcadas.' },
  { valor: 'proximos', titulo: 'Próximos', vazio: 'Nada programado com as camadas marcadas.' },
  { valor: 'encerrados', titulo: 'Encerrados', vazio: 'Nada encerrado no período com as camadas marcadas.' },
];

/** Um registro da lista pública: obra licenciada, obra pública sem licença, serviço programado ou emergência. */
export interface ItemLista {
  chave: string;
  camada: Camada;
  /** Rótulo da pílula: tipo e, quando houver, o serviço ("Serviço programado · Troca de poste"). */
  categoria: string;
  cor: string;
  local: string;
  descricao: string;
  /** Linha de rodapé: licença e período, ou a data da emergência. */
  meta: string;
  /** Link que abre o mapa naquele registro (ou na camada dele). */
  mapa: string;
  /** Página pública da licença, só para obra licenciada. */
  licenca?: string;
  empresa?: { nome: string; codigo?: string };
  /** Datas AAAA-MM-DD; nulas quando não informadas. */
  inicio: string | null;
  fim: string | null;
  /** O registro no mapa, para "Ver no mapa" levar a câmera até ele sem sair da página. */
  alvo?: { tipo: 'servico' | 'obra' | 'publica'; id: string };
}

/**
 * Momento pelo período: termina antes de hoje, encerrado; começa depois de hoje, próximo; senão, agora.
 * Sem datas, conta como acontecendo agora (obra pública sem período informado continua no mapa).
 */
export function momentoDe(inicio: string | null, fim: string | null, hoje: string): Momento {
  if (fim && fim.slice(0, 10) < hoje) return 'encerrados';
  if (inicio && inicio.slice(0, 10) > hoje) return 'proximos';
  return 'agora';
}

/**
 * Agrupa por momento. Agora e próximos pelo início, do mais próximo; encerrados pelo fim,
 * do mais recente. Empate pela chave, para a ordem não mudar entre carregamentos.
 */
export function agruparLista(itens: ItemLista[], hoje: string): Record<Momento, ItemLista[]> {
  const grupos: Record<Momento, ItemLista[]> = { agora: [], proximos: [], encerrados: [] };
  for (const i of itens) grupos[momentoDe(i.inicio, i.fim, hoje)].push(i);
  const porInicio = (a: ItemLista, b: ItemLista) => (a.inicio ?? '').localeCompare(b.inicio ?? '') || a.chave.localeCompare(b.chave);
  grupos.agora.sort(porInicio);
  grupos.proximos.sort(porInicio);
  grupos.encerrados.sort((a, b) => (b.fim ?? '').localeCompare(a.fim ?? '') || a.chave.localeCompare(b.chave));
  return grupos;
}
