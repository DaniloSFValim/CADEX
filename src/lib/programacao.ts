import { supabase } from './supabase';
import { somaDias } from './empresas';
import type { ComunicacaoServico } from './comunicacoes';

/**
 * Programação semanal de serviços (empresas de telecom): a empresa envia até quinta-feira,
 * 23h59 de Brasília, os serviços da semana seguinte (segunda a domingo) e, depois do fim de
 * cada serviço, confirma em até 2 dias úteis se foi executado, cancelado ou adiado.
 * As regras valem no banco (migração 20261217120000); aqui ficam as mesmas contas para a tela.
 */

export type Execucao = 'prevista' | 'executada' | 'cancelada' | 'adiada';

export const EXECUCAO_LABEL: Record<Execucao, string> = {
  prevista: 'A confirmar', executada: 'Executado', cancelada: 'Cancelado', adiada: 'Adiado',
};

export const TOM_EXECUCAO: Record<Execucao, string> = {
  prevista: 'bg-atencao-suave text-atencao ring-atencao/25',
  executada: 'bg-alta-suave text-alta ring-alta/25',
  cancelada: 'bg-tinta-100 text-tinta-700 ring-tinta-200',
  adiada: 'bg-marca-50 text-marca-800 ring-marca-500/25',
};

/** Prazo da confirmação, em dias úteis depois do fim previsto. */
export const DIAS_UTEIS_CONFIRMACAO = 2;
/** Semanas à frente que a empresa pode programar, além da atual. */
export const SEMANAS_A_FRENTE = 4;

export interface ProgramacaoSemanal {
  id: string;
  empresa_id: string;
  semana_inicio: string;
  aberta_em: string;
  enviada_em: string | null;
  fora_do_prazo: boolean | null;
}

/** Dia da semana ISO (1 = segunda … 7 = domingo) de uma data AAAA-MM-DD, sem fuso. */
export function diaIso(dia: string): number {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** Segunda-feira da semana da data. */
export const segundaDaSemana = (dia: string) => somaDias(dia, 1 - diaIso(dia));

/** Último dia (domingo) da semana que começa em `semana`. */
export const domingoDaSemana = (semana: string) => somaDias(semana, 6);

/** Quinta-feira anterior à semana: o envio vale até as 23h59 desse dia, em Brasília. */
export const quintaDoPrazo = (semana: string) => somaDias(semana, -4);

/** Semanas que a empresa pode programar: a atual (envio atrasado) e as quatro seguintes. */
export function semanasDisponiveis(hoje: string): string[] {
  const atual = segundaDaSemana(hoje);
  return Array.from({ length: SEMANAS_A_FRENTE + 1 }, (_, i) => somaDias(atual, 7 * i));
}

/** Semana que a empresa deve programar agora: sempre a seguinte. */
export const proximaSemana = (hoje: string) => somaDias(segundaDaSemana(hoje), 7);

/** O prazo de envio da semana já passou (a quinta-feira do prazo ficou para trás). */
export const prazoPassou = (semana: string, hoje: string) => hoje > quintaDoPrazo(semana);

/** Soma dias úteis (segunda a sexta), sem feriados, como `dia_util_mais` do banco. */
export function diaUtilMais(dia: string, dias: number): string {
  let d = dia;
  let n = 0;
  while (n < dias) {
    d = somaDias(d, 1);
    if (diaIso(d) < 6) n += 1;
  }
  return d;
}

/** Último dia para confirmar a execução: 2 dias úteis depois do fim previsto. */
export const confirmarAte = (c: Pick<ComunicacaoServico, 'fim_previsto' | 'confirmar_ate'>) =>
  c.confirmar_ate ?? diaUtilMais(c.fim_previsto, DIAS_UTEIS_CONFIRMACAO);

/** Item de programação ainda não enviada: rascunho, fora do mapa e ainda não comunicado. */
export function rascunho(c: Pick<ComunicacaoServico, 'programacao_id'>, programacoes: ProgramacaoSemanal[]): boolean {
  if (!c.programacao_id) return false;
  return !programacoes.find((p) => p.id === c.programacao_id)?.enviada_em;
}

/**
 * Serviços programados à espera de confirmação: comunicados (não rascunho) e ainda "previstos",
 * em ordem de prazo. A confirmação de executado só vale depois do início.
 */
export function aConfirmar(lista: ComunicacaoServico[], programacoes: ProgramacaoSemanal[]): ComunicacaoServico[] {
  return lista
    .filter((c) => c.tipo === 'programado' && c.execucao === 'prevista' && !rascunho(c, programacoes))
    .sort((a, b) => a.inicio_previsto.localeCompare(b.inicio_previsto) || a.local_servico.localeCompare(b.local_servico));
}

/** Confirmação vencida: o último dia para confirmar já passou. */
export const confirmacaoVencida = (c: Pick<ComunicacaoServico, 'fim_previsto' | 'confirmar_ate'>, hoje: string) =>
  confirmarAte(c) < hoje;

export async function listarProgramacoes(empresaId: string): Promise<ProgramacaoSemanal[]> {
  const { data, error } = await supabase.from('programacoes_semanais')
    .select('id, empresa_id, semana_inicio, aberta_em, enviada_em, fora_do_prazo')
    .eq('empresa_id', empresaId).order('semana_inicio', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ProgramacaoSemanal[];
}

/** Abre (ou devolve, se já existe) a programação da semana; devolve o id. */
export async function abrirProgramacao(semana: string): Promise<string> {
  const { data, error } = await supabase.rpc('abrir_programacao', { p_semana: semana });
  if (error) throw error;
  return data as string;
}

export async function enviarProgramacao(id: string): Promise<void> {
  const { error } = await supabase.rpc('enviar_programacao', { p_id: id });
  if (error) throw error;
}

export async function removerItemProgramacao(id: string): Promise<void> {
  const { error } = await supabase.rpc('remover_item_programacao', { p_id: id });
  if (error) throw error;
}

export interface Confirmacao {
  id: string;
  execucao: Exclude<Execucao, 'prevista'>;
  motivo?: string;
  novoInicio?: string;
  novoFim?: string;
}

/** Mensagem do primeiro problema da confirmação, ou null. A confirmação é definitiva. */
export function validarConfirmacao(c: Confirmacao, servico: Pick<ComunicacaoServico, 'inicio_previsto'>, hoje: string): string | null {
  if (c.execucao === 'executada') {
    return servico.inicio_previsto > hoje ? 'Serviço que ainda não começou não pode ser confirmado como executado.' : null;
  }
  if (!c.motivo?.trim()) return c.execucao === 'cancelada' ? 'Informe o motivo do cancelamento.' : 'Informe o motivo do adiamento.';
  if (c.execucao === 'adiada') {
    if (!c.novoInicio || !c.novoFim) return 'Informe a nova data de início e de fim.';
    if (c.novoInicio <= hoje) return 'A nova data precisa ser a partir de amanhã: o serviço precisa ser comunicado com 24 horas de antecedência.';
    if (c.novoFim < c.novoInicio) return 'A data de fim não pode ser anterior ao início.';
  }
  return null;
}

/** Registra a confirmação; no adiamento, o banco cria a nova comunicação e devolve o id dela. */
export async function confirmarExecucao(c: Confirmacao): Promise<string | null> {
  const { data, error } = await supabase.rpc('confirmar_execucao', {
    p_id: c.id, p_execucao: c.execucao, p_motivo: c.motivo?.trim() || null,
    p_novo_inicio: c.execucao === 'adiada' ? c.novoInicio : null,
    p_novo_fim: c.execucao === 'adiada' ? c.novoFim : null,
  });
  if (error) throw error;
  return (data as string | null) ?? null;
}
