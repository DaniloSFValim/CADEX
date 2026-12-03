import { supabase } from './supabase';
import { CAMPOS_VAZIOS, camposEditaveis, problemaCampos, type CamposVistoria } from './vistoriaCampos';

// ---------------------------------------------------------------------
// Vistoria assistida por IA: o fiscal envia descrição e fotos; a função
// `vistoria-ia` aponta inconsistências e prioridades. Serve para qualquer
// vistoria; a licença é opcional (quando houver, a IA compara com ela).
// É apoio ao fiscal: não é ato oficial nem altera licenças.
// ---------------------------------------------------------------------

export const BUCKET_VISTORIAS = 'vistorias';
export const MAX_FOTOS = 6;
export const MAX_FOTO_BYTES = 8 * 1024 * 1024;
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DESCRICAO_MIN = 10;
export const DESCRICAO_MAX = 4000;
export const LOCAL_MIN = 3;
export const LOCAL_MAX = 300;
export const PASTA_AVULSA = 'avulsas';

export type TipoVistoria = 'obra_licenciada' | 'obra_sem_licenca' | 'denuncia' | 'rotina' | 'pos_obra' | 'outra';
export const TIPO_VISTORIA_LABEL: Record<TipoVistoria, string> = {
  obra_licenciada: 'Obra licenciada',
  obra_sem_licenca: 'Obra sem licença',
  denuncia: 'Denúncia ou reclamação',
  rotina: 'Fiscalização de rotina',
  pos_obra: 'Pós-obra (garantia)',
  outra: 'Outra',
};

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
export interface VistoriaIa extends CamposVistoria {
  /** Número sequencial do RVC, atribuído pelo banco. */
  numero: number | null;
  atualizado_em: string;
  id: string;
  tipo: TipoVistoria;
  licenca_id: string | null;
  local: string | null;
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
export interface DadosVistoria {
  tipo: TipoVistoria;
  licencaId: string | null;
  local: string;
  descricao: string;
  campos?: CamposVistoria;
}

export function problemaEnvio(dados: DadosVistoria, fotos: { type: string; size: number }[]): string | null {
  if (dados.campos) { const erro = problemaCampos(dados.campos); if (erro) return erro; }
  const { tipo, licencaId, descricao } = dados;
  const local = dados.local.trim();
  if (tipo === 'obra_licenciada' && !licencaId) return 'Vistoria de obra licenciada precisa da licença.';
  if (!licencaId && local.length < LOCAL_MIN) return 'Informe o local da vistoria (endereço ou referência).';
  if (local.length > LOCAL_MAX) return `O local passa de ${LOCAL_MAX} caracteres.`;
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

/** Caminho da foto no bucket: pasta da licença, ou `avulsas/` sem licença (o banco confere). */
export function caminhoFoto(licencaId: string | null, tipo: string, aleatorio: string): string {
  return `${licencaId ?? PASTA_AVULSA}/${aleatorio.replace(/[^A-Za-z0-9-]/g, '')}.${EXTENSAO[tipo] ?? 'jpg'}`;
}

/** Vistorias de uma licença ou, sem licença, as mais recentes de todos os tipos. */
export async function listarVistorias(licencaId?: string): Promise<VistoriaIa[]> {
  let q = supabase.from('vistorias_ia').select('*');
  if (licencaId) q = q.eq('licenca_id', licencaId);
  const { data, error } = await q.order('criado_em', { ascending: false }).limit(licencaId ? 20 : 50);
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, ...camposEditaveis(row) })) as VistoriaIa[];
}

/** Envia fotos, cria o pedido e pede a análise. Devolve o id da vistoria. */
export async function enviarVistoria(dados: DadosVistoria, fotos: File[]): Promise<string> {
  const problema = problemaEnvio(dados, fotos);
  const { tipo, licencaId, descricao } = dados;
  const local = dados.local.trim() || null;
  if (problema) throw new Error(problema);

  let registrado = false;
  const caminhos: string[] = [];
  try {
    for (const f of fotos) {
      const caminho = caminhoFoto(licencaId, f.type, crypto.randomUUID());
      const up = await supabase.storage.from(BUCKET_VISTORIAS).upload(caminho, f, { contentType: f.type });
      if (up.error) throw up.error;
      caminhos.push(caminho);
    }
    const { data, error } = await supabase.from('vistorias_ia')
      .insert({ ...camposEditaveis(dados.campos ?? CAMPOS_VAZIOS), tipo, licenca_id: licencaId, local, descricao: descricao.trim(), fotos: caminhos }).select('id').single();
    if (error) throw error;
    registrado = true;
    const id = (data as { id: string }).id;
    const { error: erroAnalise } = await supabase.functions.invoke('vistoria-ia', { body: { id } });
    if (erroAnalise) {
      // A função grava o motivo na própria vistoria; a tela mostra.
      console.error(erroAnalise);
    }
    return id;
  } catch (e) {
    if (!registrado && caminhos.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(caminhos);
    throw e;
  }
}

export async function linkFoto(caminho: string): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET_VISTORIAS).createSignedUrl(caminho, 300);
  return data?.signedUrl ?? null;
}

/** Input-only UPDATE grants protect status/model/report; RPC alone resets processing. */
export async function editarVistoria(v: VistoriaIa, dados: DadosVistoria, novasFotos: File[]): Promise<void> {
  const erro = problemaEnvio(dados, [...v.fotos.map(() => ({ type: 'image/jpeg', size: 0 })), ...novasFotos]);
  if (erro) throw new Error(erro);
  const caminhos: string[] = [];
  let salvo = false;
  try {
    for (const foto of novasFotos) {
      const caminho = caminhoFoto(v.licenca_id, foto.type, crypto.randomUUID());
      const { error } = await supabase.storage.from(BUCKET_VISTORIAS).upload(caminho, foto, { contentType: foto.type });
      if (error) throw error;
      caminhos.push(caminho);
    }
    const { data, error } = await supabase.from('vistorias_ia').update({
      ...camposEditaveis(dados.campos ?? CAMPOS_VAZIOS), tipo: dados.tipo, local: dados.local.trim() || null, descricao: dados.descricao.trim(), fotos: [...v.fotos, ...caminhos],
    }).eq('id', v.id).eq('atualizado_em', v.atualizado_em).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('A vistoria foi atualizada por outra pessoa. Atualize a página antes de editar.');
    salvo = true;
  } finally {
    if (!salvo && caminhos.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(caminhos);
  }
}
export async function reanalisarVistoria(id: string): Promise<void> {
  const { error } = await supabase.rpc('reiniciar_vistoria', { p_id: id });
  if (error) throw error;
  const { error: falha } = await supabase.functions.invoke('vistoria-ia', { body: { id } });
  if (falha) throw new Error('A análise não foi concluída. Atualize a vistoria para consultar o motivo.');
}

/** Identificação do responsável usada na última vistoria do fiscal, para pré-preencher a próxima. */
export async function ultimoResponsavel(): Promise<Pick<CamposVistoria, 'resp_nome' | 'resp_cargo' | 'resp_matricula'> | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data } = await supabase.from('vistorias_ia').select('resp_nome, resp_cargo, resp_matricula')
    .eq('criado_por', u.user.id).not('resp_nome', 'is', null).order('criado_em', { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const r = data as { resp_nome: string | null; resp_cargo: string | null; resp_matricula: string | null };
  return { resp_nome: r.resp_nome ?? '', resp_cargo: r.resp_cargo ?? '', resp_matricula: r.resp_matricula ?? '' };
}
