import { supabase } from './supabase';
import { somaDias } from './empresas';
import type { ComunicacaoServico } from './comunicacoes';
import { confirmacaoVencida, confirmarAte, domingoDaSemana, segundaDaSemana } from './programacao';

/**
 * Painel dos serviços das empresas para a SECONSER e o CISP: os serviços da semana e as confirmações
 * de execução vencidas. Só leitura; o prazo de confirmação é calculado no banco (`confirmar_ate`).
 * A programação semanal saiu do portal em 22/12/2026; `painel_programacao` ficou sem uso.
 */

/** Semanas que o painel oferece: quatro para trás, a atual e a próxima (o serviço pode ser registrado com antecedência). */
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
  emergencia: 'Emergência', programacao: 'Programação semanal', remarcado: 'Nova data de serviço adiado', avulso: 'Serviço programado',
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
