import { supabase } from './supabase';

/** Aviso do banner da página inicial (tabela avisos_publicos). */
export type NivelAviso = 'informativo' | 'atencao' | 'urgente';

export interface AvisoPublico {
  id: string;
  titulo: string;
  texto: string;
  nivel: NivelAviso;
  inicio: string;
  fim: string;
  link: string | null;
  encerrado_em: string | null;
  criado_em: string;
  atualizado_em: string;
}

export type DadosAviso = Pick<AvisoPublico, 'titulo' | 'texto' | 'nivel' | 'inicio' | 'fim' | 'link'>;

export const NIVEL_AVISO: Record<NivelAviso, string> = {
  informativo: 'Informativo',
  atencao: 'Atenção',
  urgente: 'Urgente',
};

/** Ordem no banner: o mais grave primeiro. */
const PESO: Record<NivelAviso, number> = { urgente: 0, atencao: 1, informativo: 2 };

/** Quantos avisos o banner mostra de uma vez: mais que isso empurra o mapa para fora da tela. */
export const MAXIMO_NO_BANNER = 3;

/** Limites iguais aos do banco (migração 20261212120000). */
export const LIMITE_TITULO = 90;
export const LIMITE_TEXTO = 400;
export const DIAS_MAXIMOS = 90;

/** Só caminhos do próprio CADEX: o banner não manda o cidadão para fora em nome da Prefeitura. */
const LINK_INTERNO = /^\/([A-Za-z0-9._~-][A-Za-z0-9._~/?=&%#-]*)?$/;

/**
 * Avisos no ar agora. A política do banco já filtra para o público, mas o gestor conectado
 * enxerga todos (inclusive futuros e encerrados), então o filtro se repete aqui.
 */
export async function buscarAvisosNoAr(agora: Date = new Date()): Promise<AvisoPublico[]> {
  const instante = agora.toISOString();
  const { data, error } = await supabase.from('avisos_publicos').select('*')
    .is('encerrado_em', null).lte('inicio', instante).gte('fim', instante)
    .order('inicio', { ascending: false }).limit(20);
  if (error) throw error;
  return ordenarParaBanner((data ?? []) as AvisoPublico[]).slice(0, MAXIMO_NO_BANNER);
}

export function ordenarParaBanner(lista: AvisoPublico[]): AvisoPublico[] {
  return [...lista].sort((a, b) => PESO[a.nivel] - PESO[b.nivel] || b.inicio.localeCompare(a.inicio));
}

/** Todos os avisos, para o gestor (a política só libera a lista completa para ele). */
export async function listarAvisos(): Promise<AvisoPublico[]> {
  const { data, error } = await supabase.from('avisos_publicos').select('*')
    .order('criado_em', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as AvisoPublico[];
}

export async function criarAviso(dados: DadosAviso): Promise<void> {
  const { error } = await supabase.from('avisos_publicos').insert(dados);
  if (error) throw error;
}

export async function editarAviso(id: string, dados: DadosAviso): Promise<void> {
  const { error } = await supabase.from('avisos_publicos').update(dados).eq('id', id);
  if (error) throw error;
}

/** Tira do ar agora. O banco grava a própria hora, seja qual for o valor enviado. */
export async function encerrarAviso(id: string): Promise<void> {
  const { error } = await supabase.from('avisos_publicos').update({ encerrado_em: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export type EstadoAviso = 'no_ar' | 'programado' | 'expirado' | 'encerrado';

export const ROTULO_ESTADO: Record<EstadoAviso, string> = {
  no_ar: 'No ar', programado: 'Programado', expirado: 'Expirado', encerrado: 'Encerrado',
};

export function estadoAviso(a: Pick<AvisoPublico, 'inicio' | 'fim' | 'encerrado_em'>, agora: Date = new Date()): EstadoAviso {
  if (a.encerrado_em) return 'encerrado';
  const t = agora.getTime();
  if (new Date(a.fim).getTime() <= t) return 'expirado';
  if (new Date(a.inicio).getTime() > t) return 'programado';
  return 'no_ar';
}

/**
 * Campo datetime-local (hora de Niterói) para instante ISO, e de volta. Usa -03:00 fixo:
 * o Brasil não tem horário de verão desde 2019, e assim o resultado não depende do fuso
 * do computador de quem publica.
 */
export function instanteDoCampo(valor: string): string {
  return new Date(`${valor}:00-03:00`).toISOString();
}

export function campoDoInstante(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

/** "12/12/2026 18:00", na hora de Niterói. */
export function dataHoraNiteroi(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

/** Mesmas regras do banco, com mensagens para o formulário. Devolve a primeira falha ou null. */
export function validarAviso(d: DadosAviso): string | null {
  const titulo = d.titulo.trim();
  const texto = d.texto.trim();
  if (titulo.length < 3 || titulo.length > LIMITE_TITULO) return `O título precisa ter de 3 a ${LIMITE_TITULO} caracteres.`;
  if (texto.length < 3 || texto.length > LIMITE_TEXTO) return `O texto precisa ter de 3 a ${LIMITE_TEXTO} caracteres.`;
  const ini = new Date(d.inicio).getTime();
  const fim = new Date(d.fim).getTime();
  if (Number.isNaN(ini) || Number.isNaN(fim)) return 'Informe o início e o fim do aviso.';
  if (fim <= ini) return 'O fim precisa ser depois do início.';
  if (fim - ini > DIAS_MAXIMOS * 86400 * 1000) return `O aviso fica no ar por no máximo ${DIAS_MAXIMOS} dias.`;
  const link = d.link?.trim();
  if (link && (link.length > 200 || !LINK_INTERNO.test(link))) {
    return 'O link precisa ser uma página do CADEX, começando com "/" (ex.: /licenca/ABC123). Endereços externos não são aceitos.';
  }
  return null;
}
