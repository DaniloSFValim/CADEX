import { supabase } from './supabase';
import { somaDias } from './empresas';
import type { ComunicacaoServico } from './comunicacoes';
import { confirmacaoVencida, confirmarAte, domingoDaSemana, segundaDaSemana } from './programacao';

/**
 * Painel da programação semanal para a SECONSER e o CISP: quem enviou a programação da semana,
 * quem atrasou, os serviços da semana e as confirmações de execução vencidas. Só leitura; as
 * regras e o cálculo de prazo ficam no banco (painel_programacao, migração 20261217120000).
 */

/** Uma linha por empresa de telecom ativa (ou com programação na semana). */
export interface LinhaPainel {
  empresa_id: string;
  razao_social: string;
  codigo_cadex: string;
  com_acesso: boolean;
  programacao_id: string | null;
  enviada_em: string | null;
  fora_do_prazo: boolean | null;
  /** Fim do prazo de envio (quinta-feira 23h59 de Brasília da semana anterior). */
  prazo: string;
  itens: number;
  confirmacoes_vencidas: number;
}

export type SituacaoEnvio = 'enviada' | 'fora_do_prazo' | 'em_montagem' | 'aguardando' | 'nao_enviada' | 'sem_acesso';

export const SITUACAO_ENVIO: Record<SituacaoEnvio, { rotulo: string; tom: 'bom' | 'alerta' | 'ruim' | 'neutro' }> = {
  enviada: { rotulo: 'Enviada no prazo', tom: 'bom' },
  fora_do_prazo: { rotulo: 'Enviada fora do prazo', tom: 'alerta' },
  em_montagem: { rotulo: 'Em montagem', tom: 'neutro' },
  aguardando: { rotulo: 'Aguardando envio', tom: 'neutro' },
  nao_enviada: { rotulo: 'Não enviada', tom: 'ruim' },
  sem_acesso: { rotulo: 'Sem acesso ao portal', tom: 'neutro' },
};

/** Situação do envio da programação de uma empresa, no momento `agora`. */
export function situacaoEnvio(l: LinhaPainel, agora: Date): SituacaoEnvio {
  if (l.enviada_em) return l.fora_do_prazo ? 'fora_do_prazo' : 'enviada';
  if (!l.com_acesso && !l.programacao_id) return 'sem_acesso';
  if (agora.getTime() > new Date(l.prazo).getTime()) return 'nao_enviada';
  return l.programacao_id ? 'em_montagem' : 'aguardando';
}

export interface ResumoPainel {
  empresas: number;
  comAcesso: number;
  noPrazo: number;
  foraDoPrazo: number;
  naoEnviadas: number;
  servicos: number;
}

export function resumoPainel(linhas: LinhaPainel[], agora: Date): ResumoPainel {
  const s = linhas.map((l) => situacaoEnvio(l, agora));
  return {
    empresas: linhas.length,
    comAcesso: linhas.filter((l) => l.com_acesso).length,
    noPrazo: s.filter((x) => x === 'enviada').length,
    foraDoPrazo: s.filter((x) => x === 'fora_do_prazo').length,
    naoEnviadas: s.filter((x) => x === 'nao_enviada').length,
    // Só serviços comunicados: o rascunho ainda não é comunicação.
    servicos: linhas.filter((l) => l.enviada_em).reduce((t, l) => t + l.itens, 0),
  };
}

/** Semanas que o painel oferece: quatro para trás, a atual e a próxima (que as empresas programam agora). */
export function semanasDoPainel(hoje: string): { valor: string; rotulo: string }[] {
  const atual = segundaDaSemana(hoje);
  const br = (d: string) => d.slice(5).split('-').reverse().join('/');
  return [7, 0, -7, -14, -21, -28].map((n) => {
    const s = somaDias(atual, n);
    const sufixo = n === 7 ? ' (próxima semana)' : n === 0 ? ' (esta semana)' : '';
    return { valor: s, rotulo: `${br(s)} a ${br(domingoDaSemana(s))}${sufixo}` };
  });
}

/** Comunicação lida pelo painel, com a empresa e o envio da programação de que faz parte. */
export interface ServicoPainel extends ComunicacaoServico {
  empresas: { razao_social: string; codigo_cadex: string } | null;
  programacoes_semanais: { enviada_em: string | null } | null;
}

export type OrigemServico = 'emergencia' | 'programacao' | 'remarcado' | 'avulso';

export const ORIGEM_LABEL: Record<OrigemServico, string> = {
  emergencia: 'Emergência', programacao: 'Programação semanal', remarcado: 'Nova data de serviço adiado', avulso: 'Fora da programação',
};

export function origemServico(c: Pick<ComunicacaoServico, 'tipo' | 'programacao_id' | 'remarcada_de'>): OrigemServico {
  if (c.tipo === 'emergencia') return 'emergencia';
  if (c.programacao_id) return 'programacao';
  return c.remarcada_de ? 'remarcado' : 'avulso';
}

/** Item de programação ainda não enviada: é rascunho da empresa, ainda não comunicado à Prefeitura. */
export const ehRascunho = (c: Pick<ServicoPainel, 'programacao_id' | 'programacoes_semanais'>) =>
  !!c.programacao_id && !c.programacoes_semanais?.enviada_em;

/** Prevista e com o prazo de confirmação vencido: pendência da empresa. */
export const pendente = (c: ComunicacaoServico, hoje: string) =>
  c.tipo === 'programado' && c.execucao === 'prevista' && confirmacaoVencida(c, hoje);

/** Dias desde o fim do prazo de confirmação (datas AAAA-MM-DD, sem fuso). */
export function diasVencida(c: Pick<ComunicacaoServico, 'fim_previsto' | 'confirmar_ate'>, hoje: string): number {
  const utc = (d: string) => { const [a, m, dia] = d.split('-').map(Number); return Date.UTC(a, m - 1, dia); };
  return Math.round((utc(hoje) - utc(confirmarAte(c))) / 86_400_000);
}

const COLUNAS = '*, empresas(razao_social, codigo_cadex), programacoes_semanais(enviada_em)';

export async function carregarPainel(semana: string): Promise<LinhaPainel[]> {
  const { data, error } = await supabase.rpc('painel_programacao', { p_semana: semana });
  if (error) throw error;
  return (data ?? []) as LinhaPainel[];
}

/** Serviços que acontecem na semana (início até domingo e fim a partir de segunda), sem rascunhos. */
export async function listarServicosDaSemana(semana: string): Promise<ServicoPainel[]> {
  const { data, error } = await supabase.from('comunicacoes_servico').select(COLUNAS)
    .lte('inicio_previsto', domingoDaSemana(semana)).gte('fim_previsto', semana)
    .order('inicio_previsto').limit(2000);
  if (error) throw error;
  return ((data ?? []) as ServicoPainel[]).filter((c) => !ehRascunho(c));
}

/** Todas as confirmações vencidas, de qualquer semana, mais antigas primeiro. */
export async function listarConfirmacoesVencidas(hoje: string): Promise<ServicoPainel[]> {
  const { data, error } = await supabase.from('comunicacoes_servico').select(COLUNAS)
    .eq('tipo', 'programado').eq('execucao', 'prevista').lte('fim_previsto', hoje)
    .order('fim_previsto').limit(2000);
  if (error) throw error;
  return ((data ?? []) as ServicoPainel[]).filter((c) => !ehRascunho(c) && pendente(c, hoje));
}
