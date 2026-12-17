import type { FeatureCollection, Feature, Point, LineString, MultiLineString } from 'geojson';
import { supabase } from './supabase';
import { lerSegmentos, type Segmento } from './areaTrecho';
import { SETOR_LABEL, type Setor } from './empresas';
import { TIPO_INTERVENCAO_LABEL, type TipoIntervencao } from './licencas';
import { LINK_HTTPS, SITUACAO_SEM_LICENCA_LABEL, type SituacaoSemLicenca } from './semLicenca';

/**
 * Obra ou serviço sem licença como aparece no mapa público (view intervencoes_publicas).
 * - sem_licenca: obra ou serviço sem licença cadastrado por nós (amarelo; sai do mapa ao concluir).
 * - publica: obra da Prefeitura (antes "obra pública sem licença"), executada pelo próprio órgão (violeta; não sai do mapa).
 */
export type CategoriaIntervencao = 'sem_licenca' | 'publica';

export interface IntervencaoPublica {
  id: string;
  categoria: CategoriaIntervencao;
  situacao: string;
  setor: string;
  tipo_intervencao: string;
  escopo: string;
  tipos_obra: string[] | null;
  logradouro: string;
  bairro: string | null;
  referencia: string | null;
  executora: string | null;
  inicio_lat: number | null;
  inicio_lng: number | null;
  fim_lat: number | null;
  fim_lng: number | null;
  inicio_previsto: string | null;
  fim_previsto: string | null;
  processo_sei: string | null;
  processo_administrativo: string | null;
  contrato_numero: string | null;
  ordem_servico_numero: string | null;
  /** Link https da pasta com todas as fotos (hospedada fora do CADEX). */
  foto_url: string | null;
  /** Links https diretos das imagens da galeria. */
  fotos_imagens?: string[] | null;
  /** Código público da licença, quando a obra foi regularizada. */
  licenca_codigo: string | null;
  /** Vários segmentos de rua (EWKB em hexadecimal). Nulo quando há só o trecho início-fim. */
  segmentos?: unknown;
  /** Nome do órgão contratante. */
  contratante?: string | null;
  /** Concessionária e terceirizadas que atuam junto. */
  executoras_adicionais?: { papel: string; nome: string }[] | null;
  /** Links do cartão: projeto, documentos e outros. */
  links_publicos?: { rotulo: string; url: string }[] | null;
}

/** Limite da consulta, como nas comunicações. */
const LIMITE = 500;

export async function buscarIntervencoesPublicas(): Promise<IntervencaoPublica[]> {
  const { data, error } = await supabase.from('intervencoes_publicas').select('*').limit(LIMITE);
  if (error) throw error;
  return (data ?? []) as IntervencaoPublica[];
}

export const ROTULO_INTERVENCAO: Record<CategoriaIntervencao, string> = {
  sem_licenca: 'Obra ou serviço sem licença',
  publica: 'Obra da Prefeitura',
};

/** Data ISO (aaaa-mm-dd) em dd/mm/aaaa. */
export function dataBR(iso: string | null | undefined): string {
  return iso ? iso.split('-').reverse().join('/') : '';
}

/** Período previsto para o cartão: "dd/mm/aaaa a dd/mm/aaaa", com aviso quando falta uma das datas. */
export function periodoBR(inicio: string | null | undefined, fim: string | null | undefined): string {
  const a = dataBR(inicio);
  const b = dataBR(fim);
  if (!a && !b) return 'Datas não informadas';
  return `${a || 'início não informado'} a ${b || 'fim não informado'}`;
}

/** Ponto de início, com linha até o fim quando há trecho. Coordenadas no formato [lng, lat]. */
export function intervencoesParaGeoJSON(lista: IntervencaoPublica[]): FeatureCollection {
  const features: Feature[] = lista.flatMap((i): Feature[] => {
    if (i.inicio_lat == null || i.inicio_lng == null) return [];
    const local = i.bairro ? `${i.logradouro} (${i.bairro})` : i.logradouro;
    const propriedades = {
      id: i.id,
      categoria: i.categoria,
      rotulo: ROTULO_INTERVENCAO[i.categoria],
      empresa: i.executora ?? (i.categoria === 'publica' ? 'Execução própria do órgão público' : ''),
      servico: i.escopo,
      tipo: TIPO_INTERVENCAO_LABEL[i.tipo_intervencao as TipoIntervencao] ?? i.tipo_intervencao,
      setor: SETOR_LABEL[i.setor as Setor] ?? i.setor,
      situacao: SITUACAO_SEM_LICENCA_LABEL[i.situacao as SituacaoSemLicenca] ?? i.situacao,
      bairro: i.bairro ?? '',
      local,
      descricao: i.referencia ?? '',
      quando: periodoBR(i.inicio_previsto, i.fim_previsto),
      contratante: i.contratante ?? '',
      // Um só campo de processo no cadastro (o administrativo). Linhas antigas com SEI aparecem nele.
      processo: '',
      processo_administrativo: i.processo_administrativo ?? i.processo_sei ?? '',
      contrato: i.contrato_numero ?? '',
      ordem_servico: i.ordem_servico_numero ?? '',
      foto_url: i.foto_url ?? '',
      // Lista de imagens como texto JSON (propriedades do GeoJSON são planas).
      fotos: JSON.stringify((i.fotos_imagens ?? []).filter(Boolean)),
      // Links do cartão, só https, como texto JSON.
      links: JSON.stringify((i.links_publicos ?? []).filter((l) => LINK_HTTPS.test(l.url))),
      licenca_codigo: i.licenca_codigo ?? '',
      // Demais empresas, no texto do cartão: "Concessionária X · Terceirizada Y".
      outras_empresas: (i.executoras_adicionais ?? []).map((a) => `${a.nome} (${a.papel === 'concessionaria' ? 'concessionária' : 'terceirizada'})`).join(' · '),
      // 1 quando a obra ou serviço está em execução (para o destaque piscante das obras públicas em vigor).
      em_execucao: i.situacao === 'em_execucao' ? 1 : 0,
    };
    const ponto: Feature<Point> = {
      type: 'Feature', properties: propriedades,
      geometry: { type: 'Point', coordinates: [i.inicio_lng, i.inicio_lat] },
    };
    // Vários segmentos (os dois lados da rua) são desenhados inteiros; senão, a linha início-fim.
    const segs: Segmento[] | null = lerSegmentos(i.segmentos);
    if (segs && segs.length > 0) {
      const trechos: Feature<MultiLineString> = {
        type: 'Feature', properties: propriedades,
        geometry: { type: 'MultiLineString', coordinates: segs },
      };
      return [ponto, trechos];
    }
    if (i.fim_lat == null || i.fim_lng == null) return [ponto];
    const trecho: Feature<LineString> = {
      type: 'Feature', properties: propriedades,
      geometry: { type: 'LineString', coordinates: [[i.inicio_lng, i.inicio_lat], [i.fim_lng, i.fim_lat]] },
    };
    return [ponto, trecho];
  });
  return { type: 'FeatureCollection', features };
}

/** Obra ou serviço que acontece no dia informado. Sem data, conta como sempre em andamento. */
function acontecendoEmDia(i: IntervencaoPublica, dia: string): boolean {
  const inicio = i.inicio_previsto ?? '0000-01-01';
  const fim = i.fim_previsto ?? '9999-12-31';
  return inicio <= dia && dia <= fim;
}

/**
 * O que o mapa mostra das obras sem licença. A pública fica sempre. A de empresa
 * cadastrada, por padrão só a que acontece hoje; com o filtro ampliado, a janela
 * que a view já aplica (7 dias depois do fim, 15 dias à frente).
 */
export function filtrarIntervencoes(lista: IntervencaoPublica[], ampliado: boolean, hoje: string): IntervencaoPublica[] {
  return lista.filter((i) => i.categoria === 'publica' || ampliado || acontecendoEmDia(i, hoje));
}
