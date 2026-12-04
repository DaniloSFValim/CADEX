import { supabase } from './supabase';
import { CAMPOS_VAZIOS, camposEditaveis, problemaCampos, type CamposVistoria } from './vistoriaCampos';
import { legendasDe, problemaLegendas, type ItemFoto } from './vistoriaFotos';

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
  /** Legenda de cada foto, na mesma ordem de `fotos`. */
  legendas: string[];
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
  return (data ?? []).map((row) => ({ ...row, ...camposEditaveis(row), legendas: (row as { legendas?: string[] | null }).legendas ?? [] })) as VistoriaIa[];
}

/** Tamanho/tipo usados na validação: fotos já salvas contam como JPEG válido. */
function amostras(itens: ItemFoto[]): { type: string; size: number }[] {
  return itens.map((i) => i.arquivo ? { type: i.arquivo.type, size: i.arquivo.size } : { type: 'image/jpeg', size: 0 });
}

export function problemaItens(dados: DadosVistoria, itens: ItemFoto[]): string | null {
  return problemaEnvio(dados, amostras(itens)) ?? problemaLegendas(itens.map((i) => i.legenda));
}

/** Envia as fotos novas na ordem escolhida; devolve os caminhos na mesma ordem dos itens. */
async function enviarFotos(licencaId: string | null, itens: ItemFoto[], enviados: string[]): Promise<string[]> {
  const caminhos: string[] = [];
  for (const item of itens) {
    if (item.caminho) { caminhos.push(item.caminho); continue; }
    const f = item.arquivo!;
    const caminho = caminhoFoto(licencaId, f.type, crypto.randomUUID());
    const up = await supabase.storage.from(BUCKET_VISTORIAS).upload(caminho, f, { contentType: f.type });
    if (up.error) throw new Error('Não foi possível enviar uma das fotos. Verifique a conexão e tente de novo.');
    enviados.push(caminho);
    caminhos.push(caminho);
  }
  return caminhos;
}

/** Envia fotos (na ordem e com legenda), cria o pedido e pede a análise. Devolve o id da vistoria. */
export async function enviarVistoria(dados: DadosVistoria, itens: ItemFoto[]): Promise<string> {
  const problema = problemaItens(dados, itens);
  if (problema) throw new Error(problema);
  const { tipo, licencaId, descricao } = dados;
  const local = dados.local.trim() || null;
  let registrado = false;
  const enviados: string[] = [];
  try {
    const fotos = await enviarFotos(licencaId, itens, enviados);
    const { data, error } = await supabase.from('vistorias_ia')
      .insert({ ...camposEditaveis(dados.campos ?? CAMPOS_VAZIOS), tipo, licenca_id: licencaId, local, descricao: descricao.trim(), fotos, legendas: legendasDe(itens) }).select('id').single();
    if (error) throw error;
    registrado = true;
    const id = (data as { id: string }).id;
    const { error: erroAnalise } = await supabase.functions.invoke('vistoria-ia', { body: { id } });
    if (erroAnalise) console.error(erroAnalise); // A função grava o motivo na própria vistoria; a tela mostra.
    return id;
  } catch (e) {
    if (!registrado && enviados.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(enviados);
    throw e;
  }
}

export async function linkFoto(caminho: string): Promise<string | null> {
  const { data } = await supabase.storage.from(BUCKET_VISTORIAS).createSignedUrl(caminho, 300);
  return data?.signedUrl ?? null;
}

/** Input-only UPDATE grants protect status/model/report; RPC alone resets processing. Fotos retiradas saem do bucket. */
export async function editarVistoria(v: VistoriaIa, dados: DadosVistoria, itens: ItemFoto[]): Promise<void> {
  const erro = problemaItens(dados, itens);
  if (erro) throw new Error(erro);
  const enviados: string[] = [];
  let salvo = false;
  try {
    const fotos = await enviarFotos(v.licenca_id, itens, enviados);
    const { data, error } = await supabase.from('vistorias_ia').update({
      ...camposEditaveis(dados.campos ?? CAMPOS_VAZIOS), tipo: dados.tipo, local: dados.local.trim() || null, descricao: dados.descricao.trim(), fotos, legendas: legendasDe(itens),
    }).eq('id', v.id).eq('atualizado_em', v.atualizado_em).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('A vistoria foi atualizada por outra pessoa. Atualize a página antes de editar.');
    salvo = true;
    const retiradas = v.fotos.filter((c) => !fotos.includes(c));
    if (retiradas.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(retiradas);
  } finally {
    if (!salvo && enviados.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(enviados);
  }
}

/** Exclui a vistoria e, em seguida, as fotos dela. */
export async function excluirVistoria(v: Pick<VistoriaIa, 'id' | 'fotos'>): Promise<void> {
  const { data, error } = await supabase.from('vistorias_ia').delete().eq('id', v.id).select('id');
  if (error) throw new Error('Não foi possível excluir a vistoria.');
  if (!data?.length) throw new Error('Vistoria não encontrada ou sem permissão para excluir.');
  if (v.fotos.length) await supabase.storage.from(BUCKET_VISTORIAS).remove(v.fotos);
}

export interface PedidoDespacho {
  constatacoes: string; evidencias: string; tipo: string; local: string; demanda: string; processo: string;
  empresa: string; gravidade: string; descricao: string; legendas: string[];
}
export const CONSTATACOES_MIN = 10;

/** Pede à IA um rascunho de despacho; o fiscal revisa antes de salvar. */
export async function gerarRascunhoDespacho(pedido: PedidoDespacho): Promise<string> {
  if (pedido.constatacoes.trim().length < CONSTATACOES_MIN) throw new Error(`Descreva as constatações com pelo menos ${CONSTATACOES_MIN} caracteres.`);
  const { data, error } = await supabase.functions.invoke('despacho-ia', { body: pedido });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const corpo = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
    throw new Error((corpo as { erro?: string } | null)?.erro ?? 'Não foi possível gerar o rascunho agora.');
  }
  const rascunho = (data as { rascunho?: string } | null)?.rascunho;
  if (!rascunho) throw new Error('A IA não devolveu texto. Tente de novo.');
  return rascunho;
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
