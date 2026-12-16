import type { Feature, FeatureCollection } from 'geojson';
import { supabase } from './supabase';
import { baixarArquivo } from './exportar';
import type { Setor } from './empresas';
import type { OrigemIntervencao, SituacaoPublica, TipoIntervencao, TipoObra } from './licencas';

// ---------------------------------------------------------------------
// Mapa público de obras licenciadas: dados da função obras_publicas()
// ---------------------------------------------------------------------

export interface ObraPublica {
  /** Código público: leva à página da licença (/licenca/:codigo). */
  codigo: string;
  setor: Setor;
  numero: string;
  tipos_obra: TipoObra[];
  /** Obra ou serviço, e quem origina (concessionária, Prefeitura, autarquia…). */
  tipo_intervencao: TipoIntervencao;
  origem: OrigemIntervencao;
  escopo: string;
  /** Podem faltar: licença cancelada ou histórica sem cronograma. */
  inicio_previsto: string | null;
  fim_previsto: string | null;
  situacao: SituacaoPublica;
  executora: string;
  contratante: string | null;
  /** Coordenadas em [longitude, latitude], como no GeoJSON. */
  trechos: {
    logradouro: string; bairro: string | null; inicio: [number, number]; fim: [number, number] | null;
    /** Área da intervenção, quando foi desenhada (GeoJSON Polygon, em [lng, lat]). */
    area?: { type: 'Polygon'; coordinates: [number, number][][] } | null;
    /** Vários segmentos de rua no mesmo trecho (MultiLineString, em [lng, lat]). */
    segmentos?: { type: 'MultiLineString'; coordinates: [number, number][][] } | null;
  }[];
}

export async function buscarObrasPublicas(): Promise<ObraPublica[]> {
  const { data, error } = await supabase.rpc('obras_publicas');
  if (error) throw error;
  return (data as ObraPublica[] | null) ?? [];
}

/** Números da consulta pública: contagens agregadas, sem dado de pessoa ou empresa individual. */
export interface EstatisticasPublicas {
  /** Licenças autorizadas (deferidas) protocoladas nos últimos 12 meses. */
  autorizadas_12m: number;
  /** Obras concluídas nos últimos cinco anos, até hoje. */
  concluidas_5a: number;
  /** Empresas executoras com pelo menos uma obra no mapa. */
  executoras: number;
  /** Empresas que a consulta pública lista: ativas, deferidas ou aptas. */
  empresas_ativas: number;
}

/** Nulo se a leitura falhar: a consulta mostra o mapa mesmo sem os números. */
export async function buscarEstatisticasPublicas(): Promise<EstatisticasPublicas | null> {
  const { data, error } = await supabase.rpc('estatisticas_publicas');
  if (error || !data) return null;
  return data as EstatisticasPublicas;
}

/**
 * Dados abertos: baixa as obras licenciadas como GeoJSON (uma Feature por
 * trecho). Mesma seleção do mapa público; sem dado interno.
 */
export async function baixarObrasGeojson(): Promise<void> {
  const { data, error } = await supabase.rpc('obras_geojson');
  if (error) throw error;
  baixarArquivo('obras-licenciadas-niteroi.geojson', JSON.stringify(data), 'application/geo+json;charset=utf-8');
}

export const SITUACAO_PUBLICA_LABEL: Record<SituacaoPublica, string> = {
  vigente: 'Em execução',
  aguardando_inicio: 'Programada',
  encerrada: 'Encerrada',
  cancelada: 'Cancelada',
  suspensa: 'Suspensa a pedido',
};

/** Cores do mapa: as mesmas da situação no restante do sistema. */
export const COR_SITUACAO: Record<SituacaoPublica, string> = {
  vigente: '#16a34a',
  aguardando_inicio: '#16a34a',
  encerrada: '#2563eb',
  cancelada: '#111827',
  suspensa: '#9333ea',
};

/**
 * O que o mapa desenha: em execução e programada (verdes) e concluída (azul). Canceladas e suspensas
 * ficam fora do mapa; continuam nos números gerais.
 */
export const SITUACOES_NO_MAPA: SituacaoPublica[] = ['vigente', 'aguardando_inicio', 'encerrada'];

/** Períodos do mapa público de obras licenciadas, em meses. O padrão são os últimos 12 meses. */
export const PERIODOS_MAPA: { meses: number; rotulo: string }[] = [
  { meses: 12, rotulo: 'Últimos 12 meses' },
  { meses: 24, rotulo: 'Últimos 24 meses' },
  { meses: 36, rotulo: 'Últimos 36 meses' },
  { meses: 60, rotulo: 'Últimos 5 anos' },
];
export const PERIODO_PADRAO = 12;

/** Período válido a partir do ?periodo= da URL; qualquer outro valor cai no padrão. */
export function periodoDaUrl(valor: string | null): number {
  const n = Number(valor);
  return PERIODOS_MAPA.some((p) => p.meses === n) ? n : PERIODO_PADRAO;
}

/** Volta `meses` meses numa data AAAA-MM-DD, sem fuso (31/03 menos 1 mês vira 28 ou 29/02). */
export function mesesAntes(dia: string, meses: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const total = a * 12 + (m - 1) - meses;
  const ano = Math.floor(total / 12);
  const mes = total - ano * 12 + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

/**
 * A obra entra no período se esteve em andamento em algum momento dele: termina (ou terminou) a partir
 * do corte. Em execução e programadas entram sempre. Sem nenhuma data, não há como situá-la: fica fora.
 */
export function obraNoPeriodo(o: Pick<ObraPublica, 'inicio_previsto' | 'fim_previsto'>, meses: number, hoje: string): boolean {
  const data = o.fim_previsto ?? o.inicio_previsto;
  return !!data && data.slice(0, 10) >= mesesAntes(hoje, meses);
}

/** Ao abrir, o mapa mostra o que está autorizado agora ou prestes a começar. */
export const FILTRO_OBRAS: { valor: string; rotulo: string; inclui: SituacaoPublica[] }[] = [
  { valor: 'vigentes', rotulo: 'Vigentes e a começar', inclui: ['vigente', 'aguardando_inicio'] },
  { valor: 'todas', rotulo: 'Todas as licenças', inclui: ['vigente', 'aguardando_inicio', 'encerrada', 'cancelada', 'suspensa'] },
  { valor: 'encerradas', rotulo: 'Encerradas ou canceladas', inclui: ['encerrada', 'cancelada'] },
];

export interface FiltroObras { situacao: string; ano: string; busca: string; setor?: string; intervencao?: string; origem?: string }

export function filtrarObras(obras: ObraPublica[], f: FiltroObras): ObraPublica[] {
  const inclui = FILTRO_OBRAS.find((x) => x.valor === f.situacao)?.inclui ?? FILTRO_OBRAS[0].inclui;
  const q = f.busca.trim().toLowerCase();
  return obras.filter((o) =>
    inclui.includes(o.situacao)
    && (!f.ano || (o.inicio_previsto ?? '').startsWith(f.ano))
    && (!f.setor || o.setor === f.setor)
    && (!f.intervencao || o.tipo_intervencao === f.intervencao)
    && (!f.origem || o.origem === f.origem)
    && (!q || [o.numero, o.executora, o.contratante ?? '', o.escopo,
               ...o.trechos.flatMap((t) => [t.logradouro, t.bairro ?? ''])]
      .some((s) => s.toLowerCase().includes(q))));
}

/** Anos de início previsto presentes, do mais recente ao mais antigo. */
export const anosDasObras = (obras: ObraPublica[]) =>
  [...new Set(obras.flatMap((o) => (o.inicio_previsto ? [o.inicio_previsto.slice(0, 4)] : [])))].sort().reverse();

/** Coordenada utilizável no mapa: [longitude, latitude] finitas e dentro do planeta. */
const coordenadaValida = (c: unknown): c is [number, number] =>
  Array.isArray(c) && c.length === 2 && c.every((n) => typeof n === 'number' && Number.isFinite(n))
  && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;

const mesmoPonto = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];

/** A obra tem ao menos um trecho que o mapa consegue desenhar. */
export const temLocalizacao = (o: ObraPublica) => o.trechos.some((t) => coordenadaValida(t.inicio));

/**
 * GeoJSON para o mapa: cada trecho vira uma feição. Trecho com fim é uma
 * linha reta do início ao fim (não segue o traçado da rua); sem fim, é um
 * ponto.
 */
export function obrasParaGeoJSON(obras: ObraPublica[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    // Trecho sem coordenada utilizável não é desenhado (nem inventado): a lista
    // da consulta avisa que a obra está sem localização.
    features: obras.flatMap((o) => o.trechos.filter((t) => coordenadaValida(t.inicio)).flatMap((t): Feature[] => {
      const properties = {
        codigo: o.codigo, numero: o.numero, situacao: o.situacao, executora: o.executora,
        contratante: o.contratante ?? '', escopo: o.escopo, tipo_intervencao: o.tipo_intervencao, origem: o.origem,
        logradouro: t.logradouro, bairro: t.bairro ?? '',
        inicio_previsto: o.inicio_previsto ?? '', fim_previsto: o.fim_previsto ?? '',
      };
      // Área desenhada: um polígono, além do ponto ou da linha do trecho.
      const area: Feature[] = t.area?.type === 'Polygon' && (t.area.coordinates[0]?.length ?? 0) >= 4
        ? [{ type: 'Feature', properties, geometry: t.area }] : [];
      const traço: Feature = {
        type: 'Feature',
        // Vários segmentos do trecho entram inteiros; sem eles, a linha de início a fim (ou o ponto).
        // Fim igual ao início é um ponto: a linha de comprimento zero não aparece no mapa.
        geometry: t.segmentos?.type === 'MultiLineString' && t.segmentos.coordinates.length > 0
          ? t.segmentos
          : coordenadaValida(t.fim) && !mesmoPonto(t.inicio, t.fim)
            ? { type: 'LineString', coordinates: [t.inicio, t.fim] }
            : { type: 'Point', coordinates: t.inicio },
        properties,
      };
      return [...area, traço];
    })),
  };
}

/**
 * Fonte agrupada do mapa: os mesmos desenhos de obrasParaGeoJSON, mais a marca
 * `licenca` = 1 num único ponto por licença. Os agrupamentos somam essa marca,
 * então o número no círculo conta licenças (inclusive as desenhadas como linha
 * ou área, que o agrupamento por pontos deixava de fora) e não trechos.
 */
export function obrasParaMapa(obras: ObraPublica[]): FeatureCollection {
  const features: Feature[] = [];
  for (const o of obras) {
    const fc = obrasParaGeoJSON([o]).features;
    if (fc.length === 0) continue;
    let marcada = false;
    for (const f of fc) {
      if (f.geometry.type === 'Point' && !marcada) {
        features.push({ ...f, properties: { ...f.properties, licenca: 1 } });
        marcada = true;
      } else {
        features.push({ ...f, properties: { ...f.properties, licenca: 0 } });
      }
    }
    if (!marcada) {
      const t = o.trechos.find((x) => coordenadaValida(x.inicio))!;
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: t.inicio },
        properties: { ...fc[0].properties, licenca: 1, marco: true } });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** Licenças sem nenhum trecho com coordenada válida: entram na contagem, mas não no mapa. */
export function obrasSemLocalizacao(obras: ObraPublica[]): number {
  return obras.filter((o) => !temLocalizacao(o)).length;
}

// ---------------------------------------------------------------------
// Faixa do tempo: cada obra vira uma barra no ano, cortada nas bordas.
// ---------------------------------------------------------------------

/** Fração do ano (0 = 1º de janeiro, 1 = fim de dezembro) de uma data ISO. */
export function fracaoDoAno(iso: string, ano: number): number {
  const inicio = Date.UTC(ano, 0, 1);
  const fim = Date.UTC(ano + 1, 0, 1);
  return (Date.parse(`${iso}T00:00:00Z`) - inicio) / (fim - inicio);
}

/**
 * Onde a obra cai no ano: esquerda e largura em fração do ano, já cortadas
 * para caber. Nulo quando não há período ou quando a obra não toca o ano.
 */
export function barraNoAno(o: Pick<ObraPublica, 'inicio_previsto' | 'fim_previsto'>, ano: number)
  : { esquerda: number; largura: number } | null {
  if (!o.inicio_previsto || !o.fim_previsto) return null;
  const a = fracaoDoAno(o.inicio_previsto, ano);
  const b = fracaoDoAno(o.fim_previsto, ano);
  const esq = Math.max(a, 0);
  const dir = Math.min(b, 1);
  if (dir <= 0 || esq >= 1 || dir < esq) return null;
  // Obra de um dia só ainda aparece como barra fina.
  return { esquerda: esq, largura: Math.max(dir - esq, 0.002) };
}

/** Um mês do ano: as obras com período que o tocam e quantas há em cada situação. */
export interface MesDoAno {
  mes: number;
  obras: ObraPublica[];
  porSituacao: Partial<Record<SituacaoPublica, number>>;
}

/** Obras com período que tocam cada mês do ano (uma obra conta em todos os meses que cobre). */
export function obrasNoMes(obras: ObraPublica[], ano: number): MesDoAno[] {
  return Array.from({ length: 12 }, (_, mes) => {
    const primeiro = `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
    const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).toISOString().slice(0, 10);
    const noMes = obras.filter((o) => !!o.inicio_previsto && !!o.fim_previsto
      && o.inicio_previsto <= ultimo && o.fim_previsto >= primeiro);
    const porSituacao: Partial<Record<SituacaoPublica, number>> = {};
    for (const o of noMes) porSituacao[o.situacao] = (porSituacao[o.situacao] ?? 0) + 1;
    return { mes, obras: noMes, porSituacao };
  });
}

/** Distância em metros entre dois pontos [lng, lat] (fórmula de Haversine). */
export function distanciaMetros(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * As obras mais perto de um ponto, pelo trecho mais próximo de cada obra.
 * Só usa obras com localização; a posição do visitante não é guardada.
 */
export function obrasProximas(obras: ObraPublica[], ponto: [number, number], limite = 5): { obra: ObraPublica; metros: number }[] {
  return obras
    .filter(temLocalizacao)
    .map((obra) => ({
      obra,
      metros: Math.min(...obra.trechos.filter((t) => coordenadaValida(t.inicio)).map((t) => distanciaMetros(ponto, t.inicio))),
    }))
    .sort((a, b) => a.metros - b.metros)
    .slice(0, limite);
}

/** Distância para leitura: "320 m" ou "1,4 km". */
export const textoDistancia = (metros: number) =>
  metros < 1000 ? `${Math.round(metros)} m` : `${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;

/** Filtro do painel público, clicado nos indicadores e nas executoras. */
export interface FiltroPainel {
  /** "vigentes": vigente ou aguardando início. Nulo: todas as situações. */
  situacao: 'vigentes' | null;
  /** Nome da executora, sem diferenciar maiúsculas. Nulo: todas. */
  executora: string | null;
}

/** Obras que atendem ao filtro do painel. Sem filtro, devolve todas. */
export function filtrarPainel(obras: ObraPublica[], f: FiltroPainel): ObraPublica[] {
  const exec = f.executora?.trim().toLowerCase() ?? null;
  return obras.filter((o) => {
    if (f.situacao === 'vigentes' && o.situacao !== 'vigente' && o.situacao !== 'aguardando_inicio') return false;
    if (exec && (o.executora?.trim().toLowerCase() ?? '') !== exec) return false;
    return true;
  });
}

// ---------------------------------------------------------------------
// Mapa de calor: peso por obra, não por trecho. Linhas viram pontos ao
// longo do traçado, para que trechos longos entrem na mancha.
// ---------------------------------------------------------------------

/** Espaçamento, em metros, dos pontos ao longo de um trecho com fim. */
export const PASSO_CALOR_METROS = 25;

/** Peso da obra no calor pela situação: as vigentes pesam mais. */
export const pesoCalor = (situacao: ObraPublica['situacao']): number =>
  situacao === 'vigente' ? 1 : situacao === 'aguardando_inicio' ? 0.6 : 0.35;

/** Pontos de um trecho: o início, ou uma sequência de pontos entre início e fim. */
function pontosDoTrecho(t: ObraPublica['trechos'][number]): [number, number][] {
  if (!coordenadaValida(t.inicio)) return [];
  if (!coordenadaValida(t.fim) || mesmoPonto(t.inicio, t.fim)) return [t.inicio];
  const [a, b] = [t.inicio, t.fim];
  const n = Math.max(1, Math.ceil(distanciaMetros(a, b) / PASSO_CALOR_METROS));
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as [number, number];
  });
}

/**
 * Pontos para o mapa de calor. Cada obra soma um peso (pela situação), dividido
 * entre os seus pontos: uma obra de cinco trechos conta uma vez, não cinco.
 * Com `ano`, só entram as obras cujo início previsto é nesse ano.
 */
export function pontosDeCalor(obras: ObraPublica[], ano?: string): FeatureCollection {
  const features: Feature[] = [];
  for (const o of obras) {
    if (ano && !(o.inicio_previsto ?? '').startsWith(ano)) continue;
    const pontos = o.trechos.flatMap(pontosDoTrecho);
    if (pontos.length === 0) continue;
    const peso = pesoCalor(o.situacao) / pontos.length;
    for (const p of pontos) {
      features.push({ type: 'Feature', properties: { peso }, geometry: { type: 'Point', coordinates: p } });
    }
  }
  return { type: 'FeatureCollection', features };
}

// ---------------------------------------------------------------------
// Concessionárias, órgãos e executoras: resumo e páginas próprias.
// ---------------------------------------------------------------------

/** Nome para exibir: espaços repetidos viram um só ("ALGAR  TELECOM" → "ALGAR TELECOM"). */
export function nomeLimpo(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Chave para comparar e para a URL: sem acento, sem maiúscula, espaços normalizados. */
export function chaveNome(s: string): string {
  return nomeLimpo(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface ResumoNome { nome: string; chave: string; vigentes: number; total: number }

/** Quantas obras (vigentes e no total) há por nome, do que tem mais vigentes para o que tem menos. */
export function resumoPor(obras: ObraPublica[], campo: (o: ObraPublica) => string | null | undefined): ResumoNome[] {
  const mapa = new Map<string, ResumoNome>();
  for (const o of obras) {
    const bruto = campo(o);
    if (!bruto || !nomeLimpo(bruto)) continue;
    const chave = chaveNome(bruto);
    const atual = mapa.get(chave) ?? { nome: nomeLimpo(bruto), chave, vigentes: 0, total: 0 };
    atual.total += 1;
    if (o.situacao === 'vigente' || o.situacao === 'aguardando_inicio') atual.vigentes += 1;
    mapa.set(chave, atual);
  }
  return [...mapa.values()].sort((a, b) => b.vigentes - a.vigentes || b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * A obra está ativa em algum dia do mês (ano, mes 0 a 11)? Usa o período previsto (início e fim).
 * Obra sem período informado não entra no filtro de tempo.
 */
export function obraNoMes(o: Pick<ObraPublica, 'inicio_previsto' | 'fim_previsto'>, ano: number, mes: number): boolean {
  if (!o.inicio_previsto || !o.fim_previsto) return false;
  const primeiro = `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
  const ultimo = new Date(ano, mes + 1, 0);
  const fimDoMes = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(ultimo.getDate()).padStart(2, '0')}`;
  return o.inicio_previsto <= fimDoMes && o.fim_previsto >= primeiro;
}

/** A obra tem período previsto que toca algum dia do ano. Sem as duas datas, não entra. */
export function obraNoAno(o: Pick<ObraPublica, 'inicio_previsto' | 'fim_previsto'>, ano: number): boolean {
  if (!o.inicio_previsto || !o.fim_previsto) return false;
  return o.inicio_previsto <= `${ano}-12-31` && o.fim_previsto >= `${ano}-01-01`;
}

/**
 * Obras licenciadas de uma empresa, pela mesma chave de nome do mapa (nome fantasia ou, na falta,
 * razão social), contadas uma vez cada: a concessionária que executa a própria obra é executora e
 * contratante da mesma licença, e somar os dois papéis contaria a obra duas vezes.
 */
export interface ParticipacaoEmObras {
  /** Obras distintas em que a empresa executou, contratou ou as duas coisas. */
  total: number;
  /** Destas, em execução ou programadas. */
  vigentes: number;
  executou: number;
  contratou: number;
  /** Executou e contratou a mesma obra. */
  ambas: number;
}

export function participacaoEmObras(obras: ObraPublica[], chave: string): ParticipacaoEmObras {
  const p: ParticipacaoEmObras = { total: 0, vigentes: 0, executou: 0, contratou: 0, ambas: 0 };
  if (!chave) return p;
  for (const o of obras) {
    const executou = !!o.executora && chaveNome(o.executora) === chave;
    const contratou = !!o.contratante && chaveNome(o.contratante) === chave;
    if (!executou && !contratou) continue;
    p.total += 1;
    if (o.situacao === 'vigente' || o.situacao === 'aguardando_inicio') p.vigentes += 1;
    if (executou) p.executou += 1;
    if (contratou) p.contratou += 1;
    if (executou && contratou) p.ambas += 1;
  }
  return p;
}

/**
 * O papel da empresa nas obras, numa frase: "contratou e executou todas", "contratou 8 e executou 4 delas",
 * "como executora". Vazio se não há obra.
 */
export function papelNasObras(p: ParticipacaoEmObras): string {
  if (p.total === 0) return '';
  const todas = p.total === 1 ? 'a obra' : 'todas';
  if (p.ambas === p.total) return `contratou e executou ${todas}`;
  if (p.contratou === 0) return 'como executora';
  if (p.executou === 0) return 'como contratante';
  if (p.ambas === p.executou) return `contratou ${p.contratou} e executou ${p.executou} delas`;
  if (p.ambas === p.contratou) return `executou ${p.executou} e contratou ${p.contratou} delas`;
  return `contratou ${p.contratou} e executou ${p.executou}` + (p.ambas > 0 ? ` (${p.ambas} nas duas funções)` : '');
}

/** Nome pelo qual a empresa aparece como executora no mapa (mesma regra de obras_publicas). */
export const nomeNoMapa = (e: { nome_fantasia: string | null; razao_social: string }) =>
  e.nome_fantasia?.trim() || e.razao_social;
