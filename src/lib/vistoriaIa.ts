import { supabase } from './supabase';

// ---------------------------------------------------------------------
// Vistoria assistida por IA: o fiscal envia descrição e fotos; a função
// `vistoria-ia` compara com a licença e devolve inconsistências e
// prioridades. É apoio ao fiscal: não é ato oficial nem altera a licença.
// ---------------------------------------------------------------------

export const BUCKET_VISTORIAS = 'vistorias';
export const MAX_FOTOS = 6;
export const MAX_FOTO_BYTES = 8 * 1024 * 1024;
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DESCRICAO_MIN = 10;
export const DESCRICAO_MAX = 4000;

export type Gravidade = 'alta' | 'media' | 'baixa';
export type Prioridade = 'imediata' | 'alta' | 'media' | 'baixa';
export type Conformidade = 'conforme' | 'conforme_com_ressalvas' | 'nao_conforme' | 'inconclusivo';

export interface Inconsistencia { titulo: string; evidencia: string; referencia: string; gravidade: Gravidade }
export interface AcaoPrioritaria { acao: string; prioridade: Prioridade; prazo_sugerido: string; justificativa: string }
export interface RelatorioVistoria {
  resumo: string;
  conformidade: Conformidade;
  inconsistencias: Inconsistencia[];
  prioridades: AcaoPrioritaria[];
  limitacoes: string;
}
export interface VistoriaIa {
  id: string;
  licenca_id: string;
  descricao: string;
  fotos: string[];
  status: 'processando' | 'concluida' | 'falhou';
  relatorio: RelatorioVistoria | null;
  modelo: string | null;
  erro: string | null;
  criado_em: string;
  concluido_em: string | null;
}

export const CONFORMIDADE_LABEL: Record<Conformidade, string> = {
  conforme: 'Conforme',
  conforme_com_ressalvas: 'Conforme com ressalvas',
  nao_conforme: 'Não conforme',
  inconclusivo: 'Inconclusivo',
};
export const PRIORIDADE_LABEL: Record<Prioridade, string> = { imediata: 'Imediata', alta: 'Alta', media: 'Média', baixa: 'Baixa' };
export const GRAVIDADE_LABEL: Record<Gravidade, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };

const ORDEM_PRIORIDADE: Record<Prioridade, number> = { imediata: 0, alta: 1, media: 2, baixa: 3 };
const ORDEM_GRAVIDADE: Record<Gravidade, number> = { alta: 0, media: 1, baixa: 2 };

/** Ações da mais urgente para a menos urgente, mantendo a ordem do modelo dentro do mesmo nível. */
export function ordenarPrioridades(acoes: AcaoPrioritaria[]): AcaoPrioritaria[] {
  return acoes.map((a, i) => ({ a, i }))
    .sort((x, y) => ORDEM_PRIORIDADE[x.a.prioridade] - ORDEM_PRIORIDADE[y.a.prioridade] || x.i - y.i)
    .map(({ a }) => a);
}

export function ordenarInconsistencias(itens: Inconsistencia[]): Inconsistencia[] {
  return itens.map((a, i) => ({ a, i }))
    .sort((x, y) => ORDEM_GRAVIDADE[x.a.gravidade] - ORDEM_GRAVIDADE[y.a.gravidade] || x.i - y.i)
    .map(({ a }) => a);
}

/** Problema na entrada do fiscal, ou null se pode enviar. */
export function problemaEnvio(descricao: string, fotos: { type: string; size: number }[]): string | null {
  const d = descricao.trim();
  if (d.length < DESCRICAO_MIN) return `Descreva a vistoria com pelo menos ${DESCRICAO_MIN} caracteres.`;
  if (d.length > DESCRICAO_MAX) return `A descrição passa de ${DESCRICAO_MAX} caracteres.`;
  if (fotos.length === 0) return 'Envie pelo menos uma foto da intervenção.';
  if (fotos.length > MAX_FOTOS) return `Envie no máximo ${MAX_FOTOS} fotos.`;
  if (fotos.some((f) => !(TIPOS_FOTO as readonly string[]).includes(f.type))) return 'Use fotos JPG, PNG ou WebP.';
  if (fotos.some((f) => f.size > MAX_FOTO_BYTES)) return 'Cada foto deve ter até 8 MB.';
  return null;
}

const EXTENSAO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Caminho da foto no bucket: sempre dentro da pasta da licença (o banco confere). */
export function caminhoFoto(licencaId: string, tipo: string, aleatorio: string): string {
  return `${licencaId}/${aleatorio.replace(/[^A-Za-z0-9-]/g, '')}.${EXTENSAO[tipo] ?? 'jpg'}`;
}

export async function listarVistorias(licencaId: string): Promise<VistoriaIa[]> {
  const { data, error } = await supabase.from('vistorias_ia').select('*')
    .eq('licenca_id', licencaId).order('criado_em', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as VistoriaIa[];
}

/** Envia fotos, cria o pedido e pede a análise. Devolve o id da vistoria. */
export async function enviarVistoria(licencaId: string, descricao: string, fotos: File[]): Promise<string> {
  const problema = problemaEnvio(descricao, fotos);
  if (problema) throw new Error(problema);

  const caminhos: string[] = [];
  try {
    for (const f of fotos) {
      const caminho = caminhoFoto(licencaId, f.type, crypto.randomUUID());
      const up = await supabase.storage.from(BUCKET_VISTORIAS).upload(caminho, f, { contentType: f.type });
      if (up.error) throw up.error;
      caminhos.push(caminho);
    }
    const { data, error } = await supabase.from('vistorias_ia')
      .insert({ licenca_id: licencaId, descricao: descricao.trim(), fotos: caminhos }).select('id').single();
    if (error) throw error;
    const id = (data as { id: string }).id;
    const { error: erroAnalise } = await supabase.functions.invoke('vistoria-ia', { body: { id } });
    if (erroAnalise) {
      // A função grava o motivo na própria vistoria; a tela mostra.
      console.error(erroAnalise);
    }
    return id;
  } catch (e) {
    if (caminhos.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(caminhos);
    throw e;
  }
}

export async function linkFoto(caminho: string): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET_VISTORIAS).createSignedUrl(caminho, 300);
  return data?.signedUrl ?? null;
}
