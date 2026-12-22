import { supabase } from './supabase';
import { somaDias } from './empresas';
import type { ComunicacaoServico } from './comunicacoes';

/**
 * Confirmação de execução dos serviços programados: depois do fim de cada serviço, a empresa
 * confirma em até 2 dias úteis se foi executado, cancelado ou adiado, e as semanas (segunda a
 * domingo) do painel. As regras valem no banco (migração 20261217120000); aqui ficam as mesmas
 * contas para a tela. A programação semanal saiu do portal em 22/12/2026; as tabelas ficaram,
 * com o histórico.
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

/** Dia da semana ISO (1 = segunda … 7 = domingo) de uma data AAAA-MM-DD, sem fuso. */
export function diaIso(dia: string): number {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** Segunda-feira da semana da data. */
export const segundaDaSemana = (dia: string) => somaDias(dia, 1 - diaIso(dia));

/** Último dia (domingo) da semana que começa em `semana`. */
export const domingoDaSemana = (semana: string) => somaDias(semana, 6);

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

/**
 * Serviços programados à espera de confirmação: ainda "previstos", em ordem de início. A confirmação
 * de executado só vale depois do início.
 */
export function aConfirmar(lista: ComunicacaoServico[]): ComunicacaoServico[] {
  return lista
    .filter((c) => c.tipo === 'programado' && c.execucao === 'prevista')
    .sort((a, b) => a.inicio_previsto.localeCompare(b.inicio_previsto) || a.local_servico.localeCompare(b.local_servico));
}

/** Confirmação vencida: o último dia para confirmar já passou. */
export const confirmacaoVencida = (c: Pick<ComunicacaoServico, 'fim_previsto' | 'confirmar_ate'>, hoje: string) =>
  confirmarAte(c) < hoje;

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
    if (c.novoInicio < hoje) return 'A nova data não pode ter passado: o serviço é registrado até o dia dele, antes de a equipe sair.';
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
