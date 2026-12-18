import type { FeatureCollection, Feature, Point, LineString } from 'geojson';
import { supabase } from './supabase';
import type { TipoComunicacao } from './comunicacoes';

/** Serviço programado ou emergência como aparece na consulta pública (view comunicacoes_publicas): sem responsável, protocolo nem placas. */
export interface ComunicacaoPublica {
  id: string;
  tipo: TipoComunicacao;
  razao_social: string;
  codigo_cadex: string;
  tipo_servico: string | null;
  descricao: string;
  local_servico: string;
  inicio_lat: number | null;
  inicio_lng: number | null;
  fim_lat: number | null;
  fim_lng: number | null;
  ocorrido_em: string | null;
  inicio_previsto: string;
  fim_previsto: string;
  comunicado_em: string;
  /** Caminho do serviço ([lng, lat]), quando a empresa marcou mais que um ponto. */
  trajeto?: [number, number][] | null;
}

/** Limite da consulta: as comunicações mais recentes. */
const LIMITE = 500;

export async function buscarComunicacoesPublicas(): Promise<ComunicacaoPublica[]> {
  const { data, error } = await supabase.from('comunicacoes_publicas').select('*')
    .order('comunicado_em', { ascending: false }).limit(LIMITE);
  if (error) throw error;
  return (data ?? []) as ComunicacaoPublica[];
}

/** Rótulos de cada modalidade, usados no mapa e na legenda. */
export const ROTULO_COMUNICACAO: Record<TipoComunicacao, string> = {
  emergencia: 'Emergência',
  programado: 'Serviço programado',
};

/** AAAA-MM-DD em dd/mm/aaaa, sem passar por Date (que mudaria o dia pelo fuso). */
function diaBR(dia: string): string {
  return dia.slice(0, 10).split('-').reverse().join('/');
}

/**
 * Quando, no formato brasileiro: a emergência pelo instante do fato, na hora de Niterói
 * ("17/12/2026 às 14:30"); o serviço programado pelo período, ou pelo dia, se começa e termina nele.
 */
export function quandoServico(c: Pick<ComunicacaoPublica, 'tipo' | 'ocorrido_em' | 'inicio_previsto' | 'fim_previsto'>): string {
  if (c.tipo === 'emergencia' && c.ocorrido_em) {
    const instante = new Date(c.ocorrido_em);
    const fuso = { timeZone: 'America/Sao_Paulo' } as const;
    const dia = instante.toLocaleDateString('pt-BR', { ...fuso, day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = instante.toLocaleTimeString('pt-BR', { ...fuso, hour: '2-digit', minute: '2-digit' });
    return `${dia} às ${hora}`;
  }
  const inicio = diaBR(c.inicio_previsto);
  const fim = diaBR(c.fim_previsto);
  return inicio === fim ? inicio : `${inicio} a ${fim}`;
}

/** Ponto de início e, quando há, a linha do caminho (ou do início ao fim). Coordenadas no formato [lng, lat]. */
export function comunicacoesParaGeoJSON(lista: ComunicacaoPublica[]): FeatureCollection {
  const features: Feature[] = lista.flatMap((c): Feature[] => {
    if (c.inicio_lat == null || c.inicio_lng == null) return [];
    const propriedades = {
      id: c.id, tipo: c.tipo, rotulo: ROTULO_COMUNICACAO[c.tipo], empresa: c.razao_social,
      servico: c.tipo_servico ?? '', local: c.local_servico, descricao: c.descricao,
      quando: quandoServico(c),
    };
    const ponto: Feature<Point> = {
      type: 'Feature', properties: propriedades,
      geometry: { type: 'Point', coordinates: [c.inicio_lng, c.inicio_lat] },
    };
    const linha = c.trajeto && c.trajeto.length >= 2
      ? c.trajeto
      : c.fim_lat != null && c.fim_lng != null ? [[c.inicio_lng, c.inicio_lat], [c.fim_lng, c.fim_lat]] : null;
    if (!linha) return [ponto];
    const trecho: Feature<LineString> = { type: 'Feature', properties: propriedades, geometry: { type: 'LineString', coordinates: linha } };
    return [ponto, trecho];
  });
  return { type: 'FeatureCollection', features };
}

/** Janela de exibição, em dias, nos dois sentidos (programado à frente, emergência para trás). */
export const DIAS_JANELA = 15;

/** Serviço programado segue no mapa até o fim do dia seguinte ao último dia do serviço. */
export const DIAS_APOS_FIM_PROGRAMADO = 1;

/** Emergência fica no mapa por 24 horas contadas do registro no CADEX (não do fato). */
export const HORAS_EMERGENCIA_NO_MAPA = 24;

/** Dia de hoje em Niterói, em AAAA-MM-DD, independentemente do fuso de quem consulta. */
export function hojeNiteroi(agora: Date = new Date()): string {
  return agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** Soma dias a uma data AAAA-MM-DD (aritmética de calendário, sem fuso). */
function somarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** O serviço acontece no dia informado (o intervalo inclui início e fim). */
export function acontecendoEm(c: ComunicacaoPublica, dia: string): boolean {
  return c.inicio_previsto <= dia && dia <= c.fim_previsto;
}

/**
 * Janela de cada modalidade: programado de 15 dias à frente até o dia seguinte ao fim;
 * emergência por 24 horas do registro no CADEX. Espelha a view comunicacoes_publicas.
 */
export function naJanela(c: ComunicacaoPublica, hoje: string, agora: Date = new Date()): boolean {
  if (c.tipo === 'programado') {
    return c.fim_previsto >= somarDias(hoje, -DIAS_APOS_FIM_PROGRAMADO) && c.inicio_previsto <= somarDias(hoje, DIAS_JANELA);
  }
  return agora.getTime() - new Date(c.comunicado_em).getTime() <= HORAS_EMERGENCIA_NO_MAPA * 3_600_000;
}

/**
 * O que o mapa mostra. Por padrão, só o que acontece hoje. Com o filtro
 * ampliado, a janela de cada modalidade.
 */
export function filtrarComunicacoes(lista: ComunicacaoPublica[], ampliado: boolean, hoje: string, agora: Date = new Date()): ComunicacaoPublica[] {
  return ampliado ? lista.filter((c) => naJanela(c, hoje, agora)) : lista.filter((c) => acontecendoEm(c, hoje));
}
