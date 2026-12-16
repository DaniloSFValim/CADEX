import { acontecendoEm, naJanela, type ComunicacaoPublica } from './comunicacoesPublicas';

/** Grupos da lista pública dos serviços comunicados, na ordem em que aparecem. */
export type GrupoServico = 'hoje' | 'proximos' | 'recentes';
export const GRUPOS_SERVICO: { valor: GrupoServico; titulo: string; vazio: string; icone: 'clock' | 'calendar' | 'check' }[] = [
  { valor: 'hoje', titulo: 'Acontecendo hoje', vazio: 'Nenhum serviço comunicado para hoje.', icone: 'clock' },
  { valor: 'proximos', titulo: 'Próximos 15 dias', vazio: 'Nenhum serviço programado para os próximos 15 dias.', icone: 'calendar' },
  { valor: 'recentes', titulo: 'Encerrados nos últimos dias', vazio: 'Nenhum serviço encerrado nos últimos dias.', icone: 'check' },
];

/** Em qual grupo o serviço entra no dia informado (fora da janela pública: nenhum). */
export function grupoDoServico(c: ComunicacaoPublica, hoje: string): GrupoServico | null {
  if (!naJanela(c, hoje)) return null;
  if (acontecendoEm(c, hoje)) return 'hoje';
  return c.inicio_previsto > hoje ? 'proximos' : 'recentes';
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Busca por rua, bairro, empresa ou serviço, sem diferenciar acentos e maiúsculas. */
export function servicoCombina(c: ComunicacaoPublica, termo: string): boolean {
  const t = semAcento(termo.trim());
  if (!t) return true;
  return [c.local_servico, c.razao_social, c.tipo_servico ?? '', c.descricao].some((x) => semAcento(x).includes(t));
}

/**
 * Lista pública: agrupa e ordena (hoje e próximos pelo início, do mais próximo; encerrados pelo fim,
 * do mais recente). Nunca inclui placas nem responsável: a lista mostra o serviço, não as pessoas.
 */
export function agruparServicos(lista: ComunicacaoPublica[], hoje: string, termo = '', tipo: 'todos' | ComunicacaoPublica['tipo'] = 'todos') {
  const grupos: Record<GrupoServico, ComunicacaoPublica[]> = { hoje: [], proximos: [], recentes: [] };
  for (const c of lista) {
    if (tipo !== 'todos' && c.tipo !== tipo) continue;
    if (!servicoCombina(c, termo)) continue;
    const g = grupoDoServico(c, hoje);
    if (g) grupos[g].push(c);
  }
  grupos.hoje.sort((a, b) => a.inicio_previsto.localeCompare(b.inicio_previsto));
  grupos.proximos.sort((a, b) => a.inicio_previsto.localeCompare(b.inicio_previsto));
  grupos.recentes.sort((a, b) => b.fim_previsto.localeCompare(a.fim_previsto));
  return grupos;
}
