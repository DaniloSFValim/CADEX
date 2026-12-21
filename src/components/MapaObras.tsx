import { layers, namedFlavor } from '@protomaps/basemaps';
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
// O MapLibre 6 roda o processamento num worker separado. O Vite empacota esse
// worker num arquivo próprio e o endereço é informado aqui; sem isso o mapa
// procura o arquivo ao lado do código empacotado e não o encontra.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(workerUrl);
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { useEffect, useRef, useState } from 'react';
import { COR_SITUACAO, anosDasObras, obrasParaGeoJSON, obrasParaMapa, pontosDeCalor, type ObraPublica } from '../lib/obras';
import { comunicacoesParaGeoJSON, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { intervencoesParaGeoJSON, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { carregarBairrosGeo, chaveBairro } from '../lib/bairros';
import type { SituacaoPublica } from '../lib/licencas';
import { MAPA_LOCALE } from '../lib/mapaLocale';
import { REDES_SIGEO, ZOOM_MINIMO_REDES, urlConsultaRede } from '../lib/redesSigeo';
import { MAPAS_BASE, lerMapaBase, type CamadaBase } from '../lib/mapaBase';

/** Niterói, com folga. */
const NITEROI: maplibregl.LngLatBoundsLike = [[-43.135, -22.995], [-42.955, -22.865]];
// Caixa envolvente dos bairros de Niterói (com folga de 0,002°): o mapa não sai dela.
const LIMITE_CIDADE: maplibregl.LngLatBoundsLike = [[-43.1405, -22.9917], [-42.9411, -22.8523]];
// Área fora do contorno da cidade: o mapa é coberto por ela, de modo que só o município aparece nítido.
const RETANGULO_EXTERNO: [number, number][] = [[-43.5, -23.2], [-42.6, -23.2], [-42.6, -22.6], [-43.5, -22.6], [-43.5, -23.2]];
const ATRIBUICAO = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© colaboradores do OpenStreetMap</a>';

let protocoloRegistrado = false;

/**
 * Cores do padrão OpenStreetMap (Standard) aplicadas sobre a base própria: o mapa fica com a leitura
 * do OSM sem depender dos blocos públicos dele.
 */
const CORES_OSM = {
  background: '#f2efe9', earth: '#f2efe9', water: '#aad3df', buildings: '#d9d0c9',
  park_a: '#c8facc', park_b: '#c8facc', wood_a: '#add19e', wood_b: '#add19e', scrub_a: '#c8d7ab', scrub_b: '#c8d7ab',
  highway: '#e892a2', major: '#fcd6a4', link: '#fcd6a4', minor_a: '#ffffff', minor_b: '#ffffff', minor_service: '#ffffff',
  highway_casing_early: '#c97a8a', highway_casing_late: '#c97a8a', major_casing_early: '#c9a478', major_casing_late: '#c9a478',
  minor_casing: '#cfcfcf', minor_service_casing: '#cfcfcf', link_casing: '#c9a478',
  railway: '#bbbbbb', boundaries: '#9e9cab',
} as const;

/**
 * Base própria (public/mapa, gerada pela automação "Base do mapa"), servida
 * pelo próprio site. Enquanto ela não existir, usa os blocos públicos do
 * OpenStreetMap, sem garantia de disponibilidade: só para a fase piloto.
 */
/**
 * Mapa-base do SIGEO (ArcGIS World Topographic Map), usado pela Prefeitura na própria página pública.
 * Os rótulos dos agrupamentos e os ícones continuam vindo dos glifos e sprites da CADEX.
 */
const ATRIBUICAO_TOPO = 'Sources: Esri, HERE, Garmin, Intermap, increment P Corp., GEBCO, USGS, FAO, NPS, NRCAN, GeoBase, IGN, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), © OpenStreetMap contributors, and the GIS User Community';

export async function estiloBase(camada: CamadaBase = 'topo'): Promise<StyleSpecification> {
  const origem = window.location.origin;
  return {
    version: 8,
    glyphs: `${origem}/mapa/fontes/{fontstack}/{range}.pbf`,
    sprite: `${origem}/mapa/sprites/light`,
    sources: { base: { type: 'raster', tiles: [MAPAS_BASE[camada].url], tileSize: 256, maxzoom: 19, attribution: ATRIBUICAO_TOPO } },
    layers: [{ id: 'base', type: 'raster', source: 'base' }],
  };
}

/** Mapa-base anterior (Protomaps/OpenStreetMap, pmtiles próprio). Mantido para voltar atrás se preciso. */
export async function estiloBaseProtomaps(): Promise<StyleSpecification> {
  const origem = window.location.origin;
  const arquivo = `${origem}/mapa/niteroi.pmtiles`;
  let temBase = false;
  try {
    const r = await fetch(arquivo, { method: 'HEAD' });
    // O site devolve a página (text/html) para endereço inexistente.
    temBase = r.ok && !(r.headers.get('content-type') ?? '').includes('text/html');
  } catch { temBase = false; }

  if (temBase) {
    if (!protocoloRegistrado) {
      maplibregl.addProtocol('pmtiles', new Protocol().tile);
      protocoloRegistrado = true;
    }
    return {
      version: 8,
      glyphs: `${origem}/mapa/fontes/{fontstack}/{range}.pbf`,
      sprite: `${origem}/mapa/sprites/light`,
      sources: { base: { type: 'vector', url: `pmtiles://${arquivo}`, attribution: ATRIBUICAO } },
      layers: layers('base', { ...namedFlavor('light'), ...CORES_OSM }, { lang: 'pt' }),
    };
  }
  return {
    version: 8,
    sources: {
      base: {
        type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256,
        maxzoom: 19, attribution: ATRIBUICAO,
      },
    },
    layers: [{ id: 'base', type: 'raster', source: 'base' }],
  };
}

/** Raio do calor em pixels, igual à expressão do mapa de calor. Usado para contar o que está sob o cursor. */
const RAIO_CALOR = ['interpolate', ['linear'], ['zoom'], 11, 26, 16, 48] as unknown as maplibregl.ExpressionSpecification;
const raioCalorPx = (zoom: number) => Math.min(48, Math.max(26, 26 + ((zoom - 11) * 22) / 5));

/** Raio dos agrupamentos por quantidade de obras. */
const RAIO_AGRUPAMENTO = ['step', ['get', 'licencas'], 16, 10, 20, 50, 26] as unknown as maplibregl.ExpressionSpecification;

/** Cresce os agrupamentos de zero ao tamanho final, em cerca de 0,9 s. Não roda com "reduzir movimento" ativado. */
function crescerAgrupamentos(m: maplibregl.Map) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const inicio = performance.now();
  const passo = (agora: number) => {
    const f = Math.min(1, (agora - inicio) / 900);
    const suave = 1 - Math.pow(1 - f, 3);
    if (!m.getLayer('obras-agrupamentos')) return;
    m.setPaintProperty('obras-agrupamentos', 'circle-radius', ['*', suave, RAIO_AGRUPAMENTO] as unknown as maplibregl.ExpressionSpecification);
    if (f < 1) requestAnimationFrame(passo);
  };
  passo(inicio);
  requestAnimationFrame(passo);
}

const corPorSituacao = [
  'match', ['get', 'situacao'],
  ...(Object.entries(COR_SITUACAO) as [SituacaoPublica, string][]).flat(),
  '#6b7280',
] as unknown as maplibregl.ExpressionSpecification;

/** Marca de 22 px desenhada no canvas: triângulo ou quadrado, com contorno branco para ler sobre o mapa. */
function desenhaMarca(forma: 'triangulo' | 'quadrado' | 'circulo', cor: string): ImageData {
  const c = document.createElement('canvas');
  c.width = 22; c.height = 22;
  const g = c.getContext('2d');
  if (!g) return new ImageData(22, 22);
  g.fillStyle = cor;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.5;
  g.beginPath();
  if (forma === 'triangulo') {
    g.moveTo(11, 2); g.lineTo(20, 19); g.lineTo(2, 19); g.closePath();
  } else if (forma === 'circulo') {
    g.arc(11, 11, 8, 0, 2 * Math.PI);
  } else {
    g.rect(3, 3, 16, 16);
  }
  g.fill();
  g.stroke();
  return g.getImageData(0, 0, 22, 22);
}

/** Mapa das obras. Clicar numa obra avisa quem chamou (a ficha aparece ao lado), sem balão. */
const SEM_COMUNICACOES: ComunicacaoPublica[] = [];
const SEM_REDES: string[] = [];
const SEM_INTERVENCOES: IntervencaoPublica[] = [];

/** Cartão do serviço, no mesmo desenho dos cartões do sistema: selo de tipo no topo e dados em lista. */
function cartaoServico(p: Record<string, string>): HTMLElement {
  const corpo = document.createElement('div');
  corpo.className = 'cadex-popup';
  const topo = document.createElement('div');
  topo.className = 'cadex-popup-topo';
  const selo = document.createElement('span');
  const emergencia = p.tipo === 'emergencia';
  selo.className = `cadex-popup-selo ${emergencia ? 'bg-baixa/10 text-baixa' : 'bg-atencao/10 text-atencao'}`;
  selo.textContent = p.rotulo ?? 'Comunicação';
  topo.appendChild(selo);
  corpo.appendChild(topo);
  const lista = document.createElement('dl');
  const linhas: [string, string][] = [
    ['Empresa', p.empresa], ['Serviço', p.servico], ['Local', p.local], ['Descrição', p.descricao], ['Quando', p.quando],
  ];
  for (const [rotulo, valor] of linhas) {
    if (!valor) continue;
    const item = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = rotulo;
    const dd = document.createElement('dd');
    dd.textContent = valor;
    item.append(dt, dd);
    lista.appendChild(item);
  }
  corpo.appendChild(lista);
  return corpo;
}

export default function MapaObras({ obras, comunicacoes = SEM_COMUNICACOES, intervencoes = SEM_INTERVENCOES, foco, destaque, modo = 'pontos', bairro, onSelecionar, onBairro, onDestacar, onGrupo, onIntervencao, intervencaoFoco = null, servicoFoco = null, redesAtivas = SEM_REDES, cheia = false, rotulo = 'Mapa das obras licenciadas em Niterói' }: {
  /** Nome do mapa para leitores de tela. */
  rotulo?: string;
  obras: ObraPublica[]; comunicacoes?: ComunicacaoPublica[]; intervencoes?: IntervencaoPublica[]; foco?: string | null; destaque?: string | null; modo?: 'pontos' | 'calor';
  /** Camadas de redes do SIGEO marcadas na caixa de camadas (ids de REDES_SIGEO). */
  redesAtivas?: string[];
  cheia?: boolean;
  bairro?: string | null; onSelecionar?: (codigo: string) => void; onBairro?: (bairro: string) => void;
  onDestacar?: (codigo: string | null) => void;
  /** Clique num agrupamento: códigos das obras dentro dele. Quem recebe destaca essas obras, sem esconder as outras. */
  onGrupo?: (codigos: string[]) => void;
  /** Clique numa obra ou serviço sem licença: quem recebe mostra o cartão dela. */
  onIntervencao?: (dados: Record<string, string>) => void;
  /** Id da obra ou serviço sem licença aberto no cartão: o mapa dá zoom nela e destaca o trecho. */
  intervencaoFoco?: string | null;
  /**
   * Serviço escolhido fora do mapa (na relação abaixo dele): o mapa vai até o ponto e abre o cartão.
   * `vez` muda a cada pedido, para o mesmo serviço poder ser aberto de novo.
   */
  servicoFoco?: { id: string; vez: number } | null;
}) {
  // Um cartão de serviço aberto por vez: abrir outro fecha o anterior.
  const cartaoRef = useRef<maplibregl.Popup | null>(null);
  const onGrupoRef = useRef(onGrupo);
  onGrupoRef.current = onGrupo;
  const onIntervencaoRef = useRef(onIntervencao);
  onIntervencaoRef.current = onIntervencao;
  const intervencoesRef = useRef(intervencoes);
  intervencoesRef.current = intervencoes;
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const [pronto, setPronto] = useState(false);
  // Ano do início previsto no calor; vazio mostra todos os anos.
  const [ano, setAno] = useState('');
  const [erro, setErro] = useState('');
  // O evento de clique é registrado uma vez; a referência garante que ele use a função atual.
  const onSelecionarRef = useRef(onSelecionar);
  onSelecionarRef.current = onSelecionar;
  const onBairroRef = useRef(onBairro);
  // Contornos dos bairros, carregados uma vez: o destaque e o enquadramento usam esta cópia.
  const bairrosRef = useRef<GeoJSON.FeatureCollection | null>(null);
  onBairroRef.current = onBairro;
  const onDestacarRef = useRef(onDestacar);
  onDestacarRef.current = onDestacar;
  // Quem está no mapa, para os balões de informação lerem sempre o valor atual.
  const obrasRef = useRef(obras);
  obrasRef.current = obras;

  useEffect(() => {
    let vivo = true;
    lerMapaBase().then((camada) => estiloBase(camada)).then((base) => {
      if (!vivo || !caixa.current) return;
      // As obras já entram no estilo inicial: não dependem do evento "load",
      // que espera todos os blocos do mapa-base e pode não chegar se algum falhar.
      const style: StyleSpecification = {
        ...base,
        // Pontos próximos viram um agrupamento com a contagem; só as linhas não agrupam.
        sources: {
          ...base.sources,
          obras: {
            type: 'geojson', data: obrasParaMapa([]), cluster: true, clusterRadius: 28, clusterMaxZoom: 16,
            // Quantas obras do grupo estão em execução ou programadas: o agrupamento pisca se for maior que zero.
            clusterProperties: {
              licencas: ['+', ['get', 'licenca']],
              emAndamento: ['+', ['*', ['get', 'licenca'], ['match', ['get', 'situacao'], ['vigente', 'aguardando_inicio'], 1, 0]]],
            },
          },
          // Calor e área de toque usam cada obra, sem agrupar: a densidade precisa contar obra por obra.
          brutas: { type: 'geojson', data: obrasParaGeoJSON([]) },
          // Pontos do calor: linhas viram pontos ao longo do traçado, e cada obra soma um peso pela situação.
          'calor-pontos': { type: 'geojson', data: pontosDeCalor([]) },
          // Limites oficiais dos bairros (desenhados por baixo das obras).
          bairros: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Máscara do que está fora da cidade: o retângulo externo com os contornos dos bairros como buracos.
          'fora-cidade': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Anel sobre a obra escolhida (o ponto de destaque ao voar até ela). Vazio sem obra escolhida.
          'foco-obra': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Obra sem licença aberta no cartão: trecho destacado e ponto que pulsa.
          'intervencao-foco': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Serviços sem licença: emergência (triângulo, vermelho) e serviço programado (quadrado, amarelo).
          comunicacoes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Obras sem licença: de empresa cadastrada (amarelas) e do próprio órgão público (violeta).
          intervencoes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Anel que pulsa sobre a área de calor sob o cursor. Vazio quando o cursor não está no calor.
          'calor-foco': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        },
        layers: [
          ...base.layers,
          { id: 'fora-cidade-mascara', type: 'fill', source: 'fora-cidade', paint: { 'fill-color': '#eef2f3', 'fill-opacity': 0.92 } },
          { id: 'bairros-area', type: 'fill', source: 'bairros', paint: { 'fill-color': '#0f766e', 'fill-opacity': 0.035 } },
          { id: 'bairros-linha', type: 'line', source: 'bairros', paint: { 'line-color': '#0f766e', 'line-width': 1, 'line-opacity': 0.5 } },
          { id: 'bairros-escolhido', type: 'fill', source: 'bairros', filter: ['==', ['get', 'nome'], '__nenhum__'], paint: { 'fill-color': '#0f766e', 'fill-opacity': 0.2 } },
          {
            id: 'obras-linhas', type: 'line', source: 'obras', filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': corPorSituacao, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 17, 7] },
          },
          // Agrupamento com obra em execução ou programada: anel que pisca em volta do círculo.
          {
            id: 'obras-agrupamentos-pulso', type: 'circle', source: 'obras',
            filter: ['all', ['has', 'point_count'], ['>', ['get', 'emAndamento'], 0]],
            paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': RAIO_AGRUPAMENTO, 'circle-stroke-color': '#0e7482',
              'circle-stroke-width': 3, 'circle-stroke-opacity': 0.8 },
          },
          {
            id: 'obras-agrupamentos', type: 'circle', source: 'obras', filter: ['has', 'point_count'],
            paint: {
              'circle-color': '#0e7482', 'circle-opacity': 0.95,
              'circle-radius': RAIO_AGRUPAMENTO,
              'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3,
            },
          },
          {
            id: 'obras-agrupamentos-contagem', type: 'symbol', source: 'obras', filter: ['has', 'point_count'],
            layout: {
              'text-field': ['to-string', ['max', ['get', 'licencas'], 1]], 'text-font': ['Noto Sans Medium'],
              'text-size': 13, 'text-allow-overlap': true,
            },
            paint: { 'text-color': '#ffffff' },
          },
          {
            // Área da intervenção (polígono desenhado): preenchimento e contorno na cor da situação.
            id: 'obras-areas', type: 'fill', source: 'obras', filter: ['==', ['geometry-type'], 'Polygon'],
            paint: { 'fill-color': corPorSituacao, 'fill-opacity': 0.28 },
          },
          {
            id: 'obras-areas-contorno', type: 'line', source: 'obras', filter: ['==', ['geometry-type'], 'Polygon'],
            paint: { 'line-color': corPorSituacao, 'line-width': 2 },
          },
          {
            // Halo pulsante atrás das obras vigentes: mostra quais trechos estão autorizados agora.
            id: 'obras-vigentes-halo', type: 'circle', source: 'obras',
            filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']], ['!', ['has', 'marco']], ['==', ['get', 'situacao'], 'vigente']],
            paint: { 'circle-color': '#1e7b4c', 'circle-radius': 8, 'circle-opacity': 0 },
          },
          {
            // Visão de densidade: onde há mais intervenções. Ligada pelo botão "Mapa de calor".
            id: 'obras-calor', type: 'heatmap', source: 'calor-pontos',
            layout: { visibility: 'none' },
            paint: {
              'heatmap-weight': ['get', 'peso'] as unknown as maplibregl.ExpressionSpecification,
              'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 1.4, 16, 3.5],
              'heatmap-radius': RAIO_CALOR,
              'heatmap-opacity': 0.85,
              'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
                0, 'rgba(14,116,130,0)', 0.25, '#67c1cf', 0.55, '#f5b841', 1, '#c2410c'] as unknown as maplibregl.ExpressionSpecification,
            },
          },
          {
            // Destaque da obra apontada na lista: contorno escuro por cima do trecho.
            id: 'obras-destaque-linha', type: 'line', source: 'obras', filter: ['==', ['get', 'codigo'], '__nenhum__'],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#0b2530', 'line-width': 9, 'line-opacity': 0.9 },
          },
          {
            id: 'obras-destaque-ponto', type: 'circle', source: 'obras', filter: ['==', ['get', 'codigo'], '__nenhum__'],
            paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 14, 'circle-stroke-color': '#0b2530', 'circle-stroke-width': 3 },
          },
          {
            // Área de toque sobre o calor: invisível, só para clicar e passar o mouse num bairro.
            id: 'obras-calor-toque', type: 'circle', source: 'brutas',
            filter: ['==', ['geometry-type'], 'Point'],
            layout: { visibility: 'none' },
            paint: { 'circle-color': '#000000', 'circle-opacity': 0, 'circle-radius': RAIO_CALOR },
          },
          {
            id: 'obras-calor-foco', type: 'circle', source: 'calor-foco',
            paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 18, 'circle-stroke-color': '#0b2530', 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.8 },
          },
          // Traçado da obra pública em destaque: abaixo dos pontos licenciados, para não cobri-los.
          {
            id: 'intervencao-foco-trecho-contorno', type: 'line', source: 'intervencao-foco',
            filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
            layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 11, 'line-opacity': 0.95 },
          },
          {
            id: 'intervencao-foco-trecho', type: 'line', source: 'intervencao-foco',
            filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': ['match', ['get', 'categoria'], 'publica', '#db2777', '#eab308'], 'line-width': 6 },
          },
          // Obras em execução ou programadas: anel que pisca, para chamar a atenção. Fica abaixo dos pontos.
          {
            id: 'obras-pulso', type: 'circle', source: 'obras',
            filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']], ['!', ['has', 'marco']],
              ['match', ['get', 'situacao'], ['vigente', 'aguardando_inicio'], true, false]],
            paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 12, 'circle-stroke-color': corPorSituacao,
              'circle-stroke-width': 3, 'circle-stroke-opacity': 0.9 },
          },
          {
            id: 'obras-pontos', type: 'circle', source: 'obras',
            filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']], ['!', ['has', 'marco']]],
            paint: {
              'circle-color': corPorSituacao, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 8],
              'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
            },
          },
          // Trechos de comunicação: emergência em linha contínua; programado tracejado.
          {
            id: 'comunicacoes-trechos-emergencia', type: 'line', source: 'comunicacoes',
            filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'tipo'], 'emergencia']],
            layout: { 'line-cap': 'round' }, paint: { 'line-color': '#b91c1c', 'line-width': 5, 'line-opacity': 0.9 },
          },
          {
            id: 'comunicacoes-trechos-programado', type: 'line', source: 'comunicacoes',
            filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'tipo'], 'programado']],
            layout: { 'line-cap': 'butt' },
            paint: { 'line-color': '#eab308', 'line-width': 5, 'line-opacity': 0.9, 'line-dasharray': [1.5, 1.2] },
          },
          {
            // Marca do ponto de início: triângulo para emergência, quadrado para serviço programado.
            id: 'comunicacoes-marcas', type: 'symbol', source: 'comunicacoes',
            filter: ['==', ['geometry-type'], 'Point'],
            layout: {
              'icon-image': ['match', ['get', 'tipo'], 'emergencia', 'marca-emergencia', 'marca-programado'],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 17, 1.1],
              'icon-allow-overlap': true,
            },
          },
          // O traçado das obras sem licença não fica sempre visível: aparece só quando o ponto é clicado
          // (camada 'intervencao-foco'). Aqui fica só o ponto.
          // Obra pública em vigor (em execução): anel violeta que pisca, abaixo do ponto.
          {
            id: 'intervencoes-publicas-halo', type: 'circle', source: 'intervencoes',
            filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'categoria'], 'publica'], ['==', ['get', 'em_execucao'], 1]],
            paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 12, 'circle-stroke-color': '#db2777',
              'circle-stroke-width': 3, 'circle-stroke-opacity': 0.8 },
          },
          {
            id: 'intervencoes-marcas', type: 'symbol', source: 'intervencoes',
            filter: ['==', ['geometry-type'], 'Point'],
            layout: {
              'icon-image': ['match', ['get', 'categoria'], 'publica', 'marca-publica', 'marca-obra'],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 17, 1.1],
              'icon-allow-overlap': true,
            },
          },
          {
            id: 'intervencao-foco-ponto', type: 'circle', source: 'intervencao-foco',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 12,
              'circle-color': ['match', ['get', 'categoria'], 'publica', '#db2777', '#eab308'],
              'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3,
            },
          },
        ],
      };
      const m = new maplibregl.Map({
        container: caixa.current, style, bounds: NITEROI, maxBounds: LIMITE_CIDADE,
        attributionControl: { compact: true }, cooperativeGestures: true, locale: MAPA_LOCALE,
      });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      // Localização: o botão mostra a posição do usuário. Ao abrir, centraliza sozinho, mas só se o
      // ponto estiver em Niterói; fora da cidade (ou sem permissão) o mapa fica como está.
      const localizacao = new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
        showUserLocation: true, trackUserLocation: false, showAccuracyCircle: true,
      });
      m.addControl(localizacao, 'top-right');
      // Créditos do mapa-base recolhidos no "i": abertos, cobriam quatro linhas do mapa no celular.
      // O MapLibre os abre uma vez, quando chegam os créditos do mapa-base, e só os fecha no primeiro
      // arrasto; fechamos nessa primeira abertura, e o "i" continua abrindo os créditos inteiros.
      const creditos = m.getContainer().querySelector('.maplibregl-ctrl-attrib');
      if (creditos) {
        const fechar = () => {
          if (!creditos.classList.contains('maplibregl-compact-show')) return false;
          creditos.classList.remove('maplibregl-compact-show');
          return true;
        };
        const observador = new MutationObserver(() => { if (fechar()) observador.disconnect(); });
        if (!fechar()) observador.observe(creditos, { attributes: true, attributeFilter: ['class'] });
        // Depois de mexer no mapa, o "i" é de quem usa: o observador para de agir.
        m.once('movestart', () => observador.disconnect());
      }
      m.once('load', () => {
        if (!vivo || !navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition((p) => {
          if (!vivo) return;
          const [[oeste, sul], [leste, norte]] = NITEROI as [[number, number], [number, number]];
          const { latitude: lat, longitude: lng } = p.coords;
          if (lng >= oeste && lng <= leste && lat >= sul && lat <= norte) localizacao.trigger();
        }, () => { /* sem permissão ou sem sinal: o mapa segue na visão padrão */ },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
      });
      // Bloco do mapa-base que falha não impede o uso; só avisa se o estilo nem carregou.
      m.on('error', (e: maplibregl.ErrorEvent) => {
        if (vivo && !m.isStyleLoaded()) setErro(e.error?.message ?? 'Falha ao carregar o mapa.');
      });
      // Obras sem licença: o clique voa até a obra (zoom máximo, trecho inteiro) e só então abre o cartão.
      for (const camada of ['intervencoes-marcas']) m.on('click', camada, (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        abrirIntervencao(m, f.properties as Record<string, string>);
      });
      for (const camada of ['comunicacoes-marcas']) m.on('click', camada, (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        abrirCartaoServico(m, f.properties as Record<string, string>, (f.geometry as GeoJSON.Point).coordinates as [number, number]);
      });
      for (const camada of ['obras-linhas', 'obras-pontos', 'obras-areas']) {
        m.on('click', camada, (e: maplibregl.MapLayerMouseEvent) => {
          const codigo = e.features?.[0]?.properties?.codigo;
          if (typeof codigo === 'string') onSelecionarRef.current?.(codigo);
        });
        m.on('mouseenter', camada, () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', camada, () => { m.getCanvas().style.cursor = ''; });
      }
      // Clique num agrupamento: abre o grupo no mapa.
      m.on('click', 'obras-agrupamentos', (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        const id = f?.properties?.cluster_id;
        const geom = f?.geometry;
        if (typeof id !== 'number' || geom?.type !== 'Point') return;
        const centro = geom.coordinates as [number, number];
        const fonte = m.getSource('obras') as maplibregl.GeoJSONSource;
        // Um clique aproxima o mapa até o grupo se separar nos pontos (ou em grupos menores).
        void fonte.getClusterExpansionZoom(id).then((zoom) => {
          m.easeTo({ center: centro, zoom });
        }).catch(() => undefined);
        // As obras do grupo são destacadas na lista; as demais continuam visíveis.
        void fonte.getClusterLeaves(id, 500, 0).then((folhas) => {
          onGrupoRef.current?.(folhas.map((f) => String(f.properties?.codigo ?? '')).filter(Boolean));
        }).catch(() => undefined);
      });
      m.on('mouseenter', 'obras-agrupamentos', () => { m.getCanvas().style.cursor = 'pointer'; });
      // Balão de informação ao passar o mouse: obra, grupo ou área de calor.
      const balao = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'balao-obras' });
      const mostrarObra = (e: maplibregl.MapLayerMouseEvent) => {
        const pr = e.features?.[0]?.properties;
        if (!pr) return;
        const local = [pr.logradouro, pr.bairro].filter((x) => typeof x === 'string' && x).join(', ');
        balao.setLngLat(e.lngLat).setText(`${local || 'Obra'} · nº ${String(pr.numero ?? '')}`).addTo(m);
        // Marca a obra na lista ao lado; ao sair do mapa, a marcação some.
        onDestacarRef.current?.(typeof pr.codigo === 'string' ? pr.codigo : null);
      };
      const sairDaObra = () => { balao.remove(); onDestacarRef.current?.(null); };
      m.on('mousemove', 'obras-pontos', mostrarObra);
      m.on('mousemove', 'obras-linhas', mostrarObra);
      m.on('mouseleave', 'obras-pontos', () => { m.getCanvas().style.cursor = ''; sairDaObra(); });
      m.on('mouseleave', 'obras-linhas', () => { m.getCanvas().style.cursor = ''; sairDaObra(); });
      m.on('mousemove', 'obras-agrupamentos', (e: maplibregl.MapLayerMouseEvent) => {
        const n = Math.max(1, Number(e.features?.[0]?.properties?.licencas ?? 0));
        balao.setLngLat(e.lngLat).setText(`${n} obras neste grupo · clique para abrir`).addTo(m);
      });
      m.on('mouseleave', 'obras-agrupamentos', () => { m.getCanvas().style.cursor = ''; balao.remove(); });
      // Anel sobre o calor: pulsa enquanto o cursor estiver na área; com "reduzir movimento", fica parado.
      const reduzidoFoco = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const fonteFoco = () => m.getSource('calor-foco') as maplibregl.GeoJSONSource;
      let quadroFoco = 0;
      let codigoFoco = '';
      const iniciaAnel = () => {
        if (quadroFoco || reduzidoFoco) return;
        const t0 = performance.now();
        const passo = (agora: number) => {
          const fase = ((agora - t0) % 1200) / 1200;
          m.setPaintProperty('obras-calor-foco', 'circle-radius', 12 + 14 * fase);
          m.setPaintProperty('obras-calor-foco', 'circle-stroke-opacity', 0.8 * (1 - fase));
          quadroFoco = requestAnimationFrame(passo);
        };
        quadroFoco = requestAnimationFrame(passo);
      };
      const paraAnel = () => {
        cancelAnimationFrame(quadroFoco);
        quadroFoco = 0;
        codigoFoco = '';
        fonteFoco().setData({ type: 'FeatureCollection', features: [] });
      };
      m.on('mousemove', 'obras-calor-toque', (e: maplibregl.MapLayerMouseEvent) => {
        // Conta as obras dentro do mesmo raio que pinta a mancha, não o total do bairro.
        const R = raioCalorPx(m.getZoom());
        const p = e.point;
        const proximas = m.queryRenderedFeatures([[p.x - R, p.y - R], [p.x + R, p.y + R]], { layers: ['obras-calor-toque'] })
          .map((f) => {
            const q = m.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
            return { f, d: Math.hypot(q.x - p.x, q.y - p.y) };
          })
          .filter((x) => x.d <= R)
          .sort((a, b) => a.d - b.d);
        const codigos = new Set(proximas.map((x) => String(x.f.properties?.codigo ?? '')).filter(Boolean));
        const bairroDoPonto = String(proximas[0]?.f.properties?.bairro ?? '').trim() || 'Sem bairro';
        const n = codigos.size;
        // O anel só é redesenhado quando a obra mais próxima muda, não a cada movimento do mouse.
        const codigoMaisProximo = String(proximas[0]?.f.properties?.codigo ?? '');
        if (proximas[0] && codigoMaisProximo !== codigoFoco) {
          codigoFoco = codigoMaisProximo;
          fonteFoco().setData({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: proximas[0].f.geometry }],
          });
        }
        iniciaAnel();
        m.getCanvas().style.cursor = 'pointer';
        balao.setLngLat(e.lngLat).setText(`${bairroDoPonto} · ${n} ${n === 1 ? 'obra nesta área' : 'obras nesta área'} · clique para ampliar`).addTo(m);
      });
      m.on('mouseleave', 'obras-calor-toque', () => { m.getCanvas().style.cursor = ''; balao.remove(); paraAnel(); });
      // No calor, o clique aproxima o mapa da área. Não filtra a lista: isso fica com o bairro escolhido na lista.
      m.on('click', 'obras-calor-toque', (e: maplibregl.MapLayerMouseEvent) => {
        m.easeTo({ center: e.lngLat, zoom: Math.min(m.getZoom() + 2, 16) });
      });
      m.on('click', 'bairros-area', (e: maplibregl.MapLayerMouseEvent) => {
        const nome = String(e.features?.[0]?.properties?.nome ?? '').trim();
        if (nome) onBairroRef.current?.(nome);
      });
      m.on('mouseenter', 'bairros-area', () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', 'bairros-area', () => { m.getCanvas().style.cursor = ''; });
      m.once('style.load', () => {
        carregarBairrosGeo().then((g) => {
          if (!vivo) return;
          const fc = g as unknown as GeoJSON.FeatureCollection;
          bairrosRef.current = fc;
          (m.getSource('bairros') as maplibregl.GeoJSONSource | undefined)?.setData(fc);
          const buracos: GeoJSON.Position[][] = [];
          for (const f of fc.features) {
            const g = f.geometry;
            if (g.type === 'Polygon') buracos.push(g.coordinates[0]);
            else if (g.type === 'MultiPolygon') for (const p of g.coordinates) buracos.push(p[0]);
          }
          (m.getSource('fora-cidade') as maplibregl.GeoJSONSource | undefined)?.setData({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [RETANGULO_EXTERNO, ...buracos] } }],
          });
        }).catch(() => { /* sem os limites, o mapa segue só com as obras */ });
      });
      // Se uma parte do mapa falhou no começo e o mapa carregou depois, o aviso de erro sai.
      const marcarPronto = () => { if (vivo && m.getSource('obras')) { setErro(''); setPronto(true); } };
      m.once('style.load', marcarPronto);
      m.once('idle', marcarPronto);
      mapa.current = m;
    }).catch((e) => { if (vivo) setErro(String(e)); });
    return () => { vivo = false; mapa.current?.remove(); mapa.current = null; };
  }, []);

  // Atualiza as obras sem recriar o mapa. Cada mudança de obras faz os agrupamentos crescerem de novo.
  // A troca é suave: o mapa esmaece, recebe os novos dados e reaparece. Com movimento reduzido, troca direto.
  const primeiraCarga = useRef(true);
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    const aplica = () => {
      (m.getSource('obras') as maplibregl.GeoJSONSource).setData(obrasParaMapa(obras));
      (m.getSource('brutas') as maplibregl.GeoJSONSource).setData(obrasParaGeoJSON(obras));
      if (obras.length > 0) crescerAgrupamentos(m);
    };
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (primeiraCarga.current || reduzir) {
      primeiraCarga.current = false;
      aplica();
      return;
    }
    const tela = m.getCanvasContainer();
    tela.style.transition = 'opacity 220ms ease';
    tela.style.opacity = '0.2';
    const t = window.setTimeout(() => { aplica(); tela.style.opacity = '1'; }, 230);
    return () => window.clearTimeout(t);
  }, [obras, pronto]);

  // Serviços programados, emergências e obras sem licença: as marcas entram uma vez; os dados atualizam quando mudam.
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    if (!m.hasImage('marca-emergencia')) m.addImage('marca-emergencia', desenhaMarca('triangulo', '#b91c1c'));
    if (!m.hasImage('marca-programado')) m.addImage('marca-programado', desenhaMarca('quadrado', '#eab308'));
    if (!m.hasImage('marca-obra')) m.addImage('marca-obra', desenhaMarca('circulo', '#eab308'));
    if (!m.hasImage('marca-publica')) m.addImage('marca-publica', desenhaMarca('circulo', '#db2777'));
    (m.getSource('comunicacoes') as maplibregl.GeoJSONSource | undefined)?.setData(comunicacoesParaGeoJSON(comunicacoes));
    (m.getSource('intervencoes') as maplibregl.GeoJSONSource | undefined)?.setData(intervencoesParaGeoJSON(intervencoes));
  }, [comunicacoes, intervencoes, pronto]);

  // Obra sem licença aberta: o mapa vai até ela e destaca o trecho (ou o ponto, se não há trecho).
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    const fonte = m.getSource('intervencao-foco') as maplibregl.GeoJSONSource | undefined;
    if (!fonte) return;
    const achados = intervencaoFoco
      ? intervencoesParaGeoJSON(intervencoes).features.filter((f) => f.properties?.id === intervencaoFoco)
      : [];
    fonte.setData({ type: 'FeatureCollection', features: achados as GeoJSON.Feature[] });
    if (achados.length === 0) return;
    const limites = new maplibregl.LngLatBounds();
    const somar = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === 'number') limites.extend(c as [number, number]);
      else if (Array.isArray(c)) c.forEach(somar);
    };
    for (const f of achados) somar((f.geometry as GeoJSON.Geometry & { coordinates?: unknown }).coordinates);
    if (limites.isEmpty()) return;
    m.fitBounds(limites, {
      padding: { top: 80, bottom: 80, left: 80, right: 80 }, maxZoom: 18, duration: 900,
    });
  }, [intervencaoFoco, intervencoes, pronto]);

  function abrirCartaoServico(m: maplibregl.Map, props: Record<string, string>, ponto: [number, number]) {
    cartaoRef.current?.remove();
    cartaoRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: '300px', offset: 10 })
      .setLngLat(ponto)
      .setDOMContent(cartaoServico(props))
      .addTo(m);
  }

  // Serviço escolhido na relação abaixo do mapa: voa até o ponto de início e abre o cartão quando a câmera para.
  useEffect(() => {
    if (!pronto || !mapa.current || !servicoFoco) return;
    const m = mapa.current;
    const alvo = comunicacoesParaGeoJSON(comunicacoes).features
      .find((f) => f.properties?.id === servicoFoco.id && f.geometry.type === 'Point');
    if (!alvo) return;
    const ponto = (alvo.geometry as GeoJSON.Point).coordinates as [number, number];
    const abrir = () => abrirCartaoServico(m, alvo.properties as Record<string, string>, ponto);
    m.once('moveend', abrir);
    m.easeTo({ center: ponto, zoom: Math.max(m.getZoom(), 16), duration: 900 });
    return () => { m.off('moveend', abrir); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só um novo pedido move a câmera, não a troca da lista
  }, [servicoFoco, pronto]);

  /**
   * Leva a câmera à obra no zoom máximo (ponto) ou enquadra o trecho inteiro, e abre o cartão
   * quando a câmera para. Se a câmera já está ali, abre na hora.
   */
  function abrirIntervencao(m: maplibregl.Map, props: Record<string, string>) {
    const abrir = () => onIntervencaoRef.current?.(props);
    const alvo = intervencoesParaGeoJSON(intervencoesRef.current).features.find((f) => f.properties?.id === props.id);
    if (!alvo) { abrir(); return; }
    const limites = new maplibregl.LngLatBounds();
    const somar = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === 'number') limites.extend(c as [number, number]);
      else if (Array.isArray(c)) c.forEach(somar);
    };
    somar((alvo.geometry as GeoJSON.Geometry & { coordinates?: unknown }).coordinates);
    if (limites.isEmpty()) { abrir(); return; }
    const padding = { top: 80, bottom: 80, left: 80, right: 80 };
    const cam = m.cameraForBounds(limites, { padding, maxZoom: 18 });
    if (!cam || !cam.center) { abrir(); return; }
    const centro = m.getCenter();
    const alvoCentro = maplibregl.LngLat.convert(cam.center);
    const ja = Math.abs((cam.zoom ?? 0) - m.getZoom()) < 0.01
      && Math.abs(alvoCentro.lng - centro.lng) < 1e-6 && Math.abs(alvoCentro.lat - centro.lat) < 1e-6;
    if (ja) { abrir(); return; }
    m.once('moveend', abrir);
    m.fitBounds(limites, { padding, maxZoom: 18, duration: 1000 });
  }

  // Obras em execução ou programadas piscam. Com "reduzir movimento", o anel fica parado.
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let quadro = 0;
    const t0 = performance.now();
    const passo = (agora: number) => {
      const fase = (((agora - t0) % 1600) + 1600) % 1600 / 1600;
      const pulso = (1 - Math.cos(fase * 2 * Math.PI)) / 2; // 0 → 1 → 0, suave
      if (m.getLayer('obras-pulso')) {
        m.setPaintProperty('obras-pulso', 'circle-radius', 10 + 10 * pulso);
        m.setPaintProperty('obras-pulso', 'circle-stroke-opacity', 0.9 - 0.8 * pulso);
      }
      if (m.getLayer('obras-agrupamentos-pulso')) {
        m.setPaintProperty('obras-agrupamentos-pulso', 'circle-radius', ['+', RAIO_AGRUPAMENTO, 4 + 10 * pulso] as unknown as maplibregl.ExpressionSpecification);
        m.setPaintProperty('obras-agrupamentos-pulso', 'circle-stroke-opacity', 0.8 - 0.7 * pulso);
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [pronto]);

  // Ponto da obra aberta pulsa; com "reduzir movimento", fica parado num tamanho fixo.
  useEffect(() => {
    if (!pronto || !mapa.current || !intervencaoFoco) return;
    const m = mapa.current;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let quadro = 0;
    const t0 = performance.now();
    const passo = (agora: number) => {
      // A fase fica entre 0 e 1: o primeiro quadro pode vir com um tempo anterior a t0, e o resto negativo
      // levaria a opacidade acima de 1, o que o MapLibre recusa.
      const fase = (((agora - t0) % 1400) + 1400) % 1400 / 1400;
      if (m.getLayer('intervencao-foco-ponto')) {
        m.setPaintProperty('intervencao-foco-ponto', 'circle-radius', 9 + 9 * Math.sin(fase * Math.PI));
        m.setPaintProperty('intervencao-foco-ponto', 'circle-stroke-opacity', 1 - 0.6 * fase);
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [intervencaoFoco, pronto]);

  // Mapa de calor: refaz os pontos quando muda a lista ou o ano escolhido.
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    (mapa.current.getSource('calor-pontos') as maplibregl.GeoJSONSource).setData(pontosDeCalor(obras, ano || undefined));
  }, [obras, ano, pronto]);

  // Halo pulsante das obras vigentes. Com "reduzir movimento", fica parado, em tamanho fixo.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const PERIODO = 1800;
    let quadro = 0;
    // "zoom" precisa ser a expressão de topo; a escala entra dentro de cada valor do interpolate.
    const raio = (escala: number) => ['interpolate', ['linear'], ['zoom'], 12, 8 * escala, 17, 14 * escala] as unknown as maplibregl.ExpressionSpecification;
    const pintar = (escala: number, opacidade: number) => {
      if (m.getLayer('obras-vigentes-halo')) {
        m.setPaintProperty('obras-vigentes-halo', 'circle-radius', raio(escala));
        m.setPaintProperty('obras-vigentes-halo', 'circle-opacity', opacidade);
      }
      if (m.getLayer('intervencoes-publicas-halo')) {
        m.setPaintProperty('intervencoes-publicas-halo', 'circle-radius', 10 + 10 * (escala - 1) / 1.6);
        m.setPaintProperty('intervencoes-publicas-halo', 'circle-stroke-opacity', opacidade * 1.6);
      }
    };
    if (reduzido) { pintar(1.2, 0.3); return; }
    const passo = (agora: number) => {
      const fase = (agora % PERIODO) / PERIODO;
      pintar(1 + fase * 1.6, 0.5 * (1 - fase));
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [pronto]);

  // Destaque da obra apontada na lista: contorno escuro sobre o trecho dela.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const filtro = ['==', ['get', 'codigo'], destaque ?? '__nenhum__'] as unknown as maplibregl.ExpressionSpecification;
    for (const camada of ['obras-destaque-linha', 'obras-destaque-ponto']) {
      if (m.getLayer(camada)) m.setFilter(camada, filtro);
    }
  }, [destaque, pronto]);

  // Pontos ou mapa de calor: a visão de calor esconde os pontos e os agrupamentos.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const calor = modo === 'calor';
    const visivel = (ligado: boolean) => (ligado ? 'visible' : 'none') as maplibregl.VisibilitySpecification;
    m.setLayoutProperty('obras-calor', 'visibility', visivel(calor));
    if (!calor) (m.getSource('calor-foco') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
    m.setLayoutProperty('obras-calor-toque', 'visibility', visivel(calor));
    for (const camada of ['obras-linhas', 'obras-pontos', 'obras-vigentes-halo', 'obras-agrupamentos',
      'obras-agrupamentos-contagem', 'obras-areas', 'obras-areas-contorno']) {
      if (m.getLayer(camada)) m.setLayoutProperty(camada, 'visibility', visivel(!calor));
    }
  }, [modo, pronto]);

  // Mapa de calor: ao entrar, a mancha cresce até a intensidade final e depois pulsa em ciclo contínuo.
  // A pulsação é uma senoide (sem saltos), recalculada a cerca de 30 quadros por segundo para não pesar o mapa.
  // Com "reduzir movimento", fica parada na intensidade final.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || modo !== 'calor' || !m.getLayer('obras-calor')) return;
    // Intensidade na escala do zoom: "zoom" tem de ser a expressão de topo, por isso o fator entra dentro de cada valor.
    const intensidade = (k: number) => ['interpolate', ['linear'], ['zoom'], 11, 1.4 * k, 16, 3.5 * k] as unknown as maplibregl.ExpressionSpecification;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      m.setPaintProperty('obras-calor', 'heatmap-intensity', intensidade(1));
      return;
    }
    const ENTRADA = 1000;
    const CICLO = 5000;
    const AMPLITUDE = 0.12;
    const INTERVALO = 1000 / 30;
    const inicio = performance.now();
    let ultimo = -INTERVALO;
    let quadro = 0;
    const passo = (agora: number) => {
      quadro = requestAnimationFrame(passo);
      if (agora - ultimo < INTERVALO) return;
      ultimo = agora;
      const t = agora - inicio;
      const entrada = Math.min(1, t / ENTRADA);
      const suave = 1 - Math.pow(1 - entrada, 3);
      const pulso = 1 + AMPLITUDE * Math.sin((t / CICLO) * 2 * Math.PI);
      if (m.getLayer('obras-calor')) m.setPaintProperty('obras-calor', 'heatmap-intensity', intensidade(suave * pulso));
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [modo, pronto]);

  // Bairro escolhido (na lista, no mapa ou pelo contorno): destaca o contorno e enquadra o bairro.
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    const alvo = bairro ? chaveBairro(bairro) : null;
    const contorno = alvo ? bairrosRef.current?.features.find((f) => chaveBairro(String(f.properties?.nome ?? '')) === alvo) : undefined;
    m.setFilter('bairros-escolhido', ['==', ['get', 'nome'], contorno ? String(contorno.properties?.nome) : '__nenhum__']);
    if (!bairro) return;
    if (contorno) {
      const b = new maplibregl.LngLatBounds();
      const pontos = (c: unknown): void => {
        if (Array.isArray(c) && typeof c[0] === 'number') b.extend(c as [number, number]);
        else if (Array.isArray(c)) c.forEach(pontos);
      };
      pontos((contorno.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon).coordinates);
      m.fitBounds(b, { padding: 60, maxZoom: 16, duration: 700 });
      return;
    }
    const pts: [number, number][] = [];
    for (const o of obras) {
      if (chaveBairro(o.trechos[0]?.bairro?.trim() || 'Sem bairro') !== alvo) continue;
      for (const t of o.trechos) pts.push(t.inicio, ...(t.fim ? [t.fim] : []));
    }
    if (pts.length === 0) return;
    const b = pts.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    m.fitBounds(b, { padding: 70, maxZoom: 16, duration: 700 });
  }, [bairro, pronto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Destaque da obra escolhida: um anel no ponto dela, que some quando a ficha fecha.
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    if (!m.getLayer('foco-obra-anel')) {
      m.addLayer({
        id: 'foco-obra-anel', type: 'circle', source: 'foco-obra',
        paint: { 'circle-radius': 13, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3, 'circle-stroke-color': '#0f766e', 'circle-stroke-opacity': 0.95 },
      });
    }
    const o = foco ? obras.find((x) => x.codigo === foco) : undefined;
    const t = o?.trechos.find((tr) => tr.inicio);
    const features = t ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: t.inicio } }] : [];
    (m.getSource('foco-obra') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features });
  }, [foco, obras, pronto]);

  // Redes do SIGEO: cada camada é criada uma vez, escondida até ser marcada. Ao mover o mapa, as ativas
  // são consultadas de novo pela área visível, a partir do zoom mínimo. Respostas antigas são descartadas.
  const versaoRedes = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!pronto || !mapa.current) return;
    const m = mapa.current;
    const antes = m.getLayer('bairros-area') ? 'bairros-area' : undefined;
    for (const rede of REDES_SIGEO) {
      if (!m.getSource(rede.id)) {
        m.addSource(rede.id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      }
      if (!m.getLayer(rede.id)) {
        const camada: maplibregl.LayerSpecification = rede.tipo === 'poligono'
          ? { id: rede.id, type: 'fill', source: rede.id, paint: { 'fill-color': rede.cor, 'fill-opacity': 0.25 } }
          : { id: rede.id, type: 'line', source: rede.id, layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: { 'line-color': rede.cor, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 17, 3] } };
        m.addLayer(camada, antes);
      }
      m.setLayoutProperty(rede.id, 'visibility', redesAtivas.includes(rede.id) ? 'visible' : 'none');
    }
    const carregar = () => {
      if (m.getZoom() < ZOOM_MINIMO_REDES) return;
      const b = m.getBounds();
      for (const rede of REDES_SIGEO) {
        if (!redesAtivas.includes(rede.id)) continue;
        const versao = (versaoRedes.current[rede.id] ?? 0) + 1;
        versaoRedes.current[rede.id] = versao;
        const src = m.getSource(rede.id) as maplibregl.GeoJSONSource | undefined;
        if (!src) continue;
        fetch(urlConsultaRede(rede, b.getWest(), b.getSouth(), b.getEast(), b.getNorth()))
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
          .then((geo: GeoJSON.FeatureCollection) => {
            if (versaoRedes.current[rede.id] !== versao) return;
            (m.getSource(rede.id) as maplibregl.GeoJSONSource | undefined)?.setData(geo);
          })
          .catch(() => { /* a rede some; o mapa segue com as obras */ });
      }
    };
    carregar();
    m.on('moveend', carregar);
    return () => { m.off('moveend', carregar); };
  }, [redesAtivas, pronto]);

  // Leva o mapa até a obra escolhida na lista.
  useEffect(() => {
    if (!pronto || !mapa.current || !foco) return;
    const o = obras.find((x) => x.codigo === foco);
    if (!o || o.trechos.length === 0) return;
    const pts = o.trechos.flatMap((t) => (t.fim ? [t.inicio, t.fim] : [t.inicio]));
    // Uma obra só: voo até ela, com a câmera subindo e descendo. Trecho longo: enquadra o trecho todo.
    if (pts.length === 1) {
      mapa.current.flyTo({ center: pts[0], zoom: 16.5, speed: 0.9, curve: 1.6, essential: false });
      return;
    }
    const b = pts.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    mapa.current.fitBounds(b, { padding: 80, maxZoom: 17, duration: 1000 });
  }, [foco, obras, pronto]);

  // Quantos trechos o mapa recebeu. Também serve de ponto de verificação para os testes de tela.
  const desenhados = obrasParaGeoJSON(obras).features.length;

  return (
    <div className={cheia ? 'relative h-full' : 'relative'} data-trechos={desenhados} data-servicos={comunicacoes.length}>
      <div ref={caixa} className={`${cheia ? "h-full min-h-[420px]" : "h-[calc(100svh-12rem)] min-h-[420px]"} w-full overflow-hidden rounded-sm border border-tinta-200 bg-tinta-50`}
           role="region" aria-label={rotulo} />
      {modo === 'calor' && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-tinta-600">
          <div className="flex items-center gap-2">
            <span>Menos</span>
            <span aria-hidden className="h-2 w-32 rounded-full"
                  style={{ background: 'linear-gradient(to right, #67c1cf, #f5b841, #c2410c)' }} />
            <span>Mais intervenções</span>
          </div>
          <p className="text-tinta-500">Obras vigentes pesam mais que as concluídas.</p>
          <label className="flex items-center gap-2">
            Ano de início
            <select value={ano} onChange={(e) => setAno(e.target.value)}
                    className="rounded-sm border border-tinta-400 bg-white px-2 py-1 text-tinta-900">
              <option value="">Todos</option>
              {anosDasObras(obras).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        </div>
      )}
      {erro && (
        <p role="alert" className="absolute inset-x-3 bottom-3 rounded-sm bg-white/95 px-3 py-2 text-sm text-baixa shadow-sm">
          O mapa não carregou ({erro}). A lista abaixo continua com todas as obras.
        </p>
      )}
    </div>
  );
}
