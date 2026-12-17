import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import FichaObra, { type DetalheObra } from '../components/FichaObra';
import FichaIntervencao, { COR_OBRA_PUBLICA } from '../components/FichaIntervencao';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { Button, ErrorNote, Titulo, inputClass, linkTexto } from '../components/ui';
import { Indicadores } from '../components/Indicadores';
import { PublicIcon } from '../components/PublicIcon';
import { dataBR } from '../components/Situacao';
import { caixaNome } from '../lib/caixaNome';
import { consultaPublica } from '../lib/empresas';
import { carregarBairrosGeo, chaveBairro } from '../lib/bairros';
import { ROTULO_COMUNICACAO, acontecendoEm, buscarComunicacoesPublicas, hojeNiteroi, naJanela, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { CAMADAS, MAPAS, ORDEM_MAPAS, camadasIniciais, mapaDaUrl, type Camada, type MapaPublico } from '../lib/camadasPublicas';
import { Aviso } from '../components/Aviso';
import type { ItemLista } from '../lib/listaPublica';
import { CartaoRegistro, type DadosCartao } from '../components/obras/CartaoRegistro';
import { LegendaCamadas } from '../components/obras/LegendaCamadas';
import { ListaRegistros } from '../components/obras/ListaRegistros';
import { ORIGEM_LABEL, TIPO_INTERVENCAO_LABEL, origemPublica } from '../lib/licencas';
import { ATRIBUICAO_REDES, REDES_SIGEO, ZOOM_MINIMO_REDES } from '../lib/redesSigeo';
import { listarTipos, mapaRotulosTipos, rotuloDoTipo } from '../lib/tiposIntervencao';
import {
  COR_SITUACAO, PERIODOS_MAPA, SITUACAO_PUBLICA_LABEL, SITUACOES_NO_MAPA, baixarObrasGeojson, obraNoPeriodo, periodoDaUrl, chaveNome, nomeNoMapa, buscarEstatisticasPublicas, buscarObrasPublicas, nomeLimpo, temLocalizacao,
  type EstatisticasPublicas,
  type ObraPublica,
} from '../lib/obras';

// O mapa (MapLibre) é pesado: só carrega nesta página.
const MapaObras = lazy(() => import('../components/MapaObras'));
/** Obras por lote na lista aberta da consulta pública. */

/** Nenhuma rede: o mapa de serviços não mostra camadas de redes. */
const SEM_REDES: string[] = [];

/** Cor de cada camada, a mesma do mapa e da legenda. */
const COR_CAMADA = Object.fromEntries(CAMADAS.map((c) => [c.valor, c.cor])) as Record<Camada, string>;

/** Consulta pública: obras licenciadas pela SECONSER, no mapa e em lista. */
/** Modo "tela-cheia": a página do mapa sozinho, com controles e ficha em colunas laterais. */
export default function ConsultaObras({ tela = 'padrao', embutido = false }: { tela?: 'padrao' | 'tela-cheia'; embutido?: boolean } = {}) {
  // Com ?obra=, o link vindo da licença cai direto no mapa completo, onde a obra é destacada.
  const [paramsUrl, setParamsUrl] = useSearchParams();
  const cheia = tela === 'tela-cheia' || paramsUrl.has('obra');
  const [obras, setObras] = useState<ObraPublica[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [foco, setFoco] = useState<string | null>(null);
  // Obra ou serviço sem licença selecionado no mapa: cartão próprio, no mesmo canto da ficha da licença.
  const [intervencaoSel, setIntervencaoSel] = useState<Record<string, string> | null>(null);
  // Obra pública em destaque no mapa: continua destacada ao clicar numa obra licenciada.
  const [destaqueIntervencao, setDestaqueIntervencao] = useState<string | null>(null);
  const [destaque, setDestaque] = useState<string | null>(null);
  const [modo, setModo] = useState<'pontos' | 'calor'>('pontos');
  // Camadas de redes marcadas na caixa de camadas. Começa sem nenhuma: o mapa abre limpo.
  // Só o mapa de obras tem redes: no de serviços, a caixa nem aparece.
  const [redesMarcadas, setRedesAtivas] = useState<string[]>([]);
  // Qual mapa: serviços nas vias (o principal, padrão) ou obras (?mapa=obras, com período e histórico).
  const mapaPub = mapaDaUrl(paramsUrl);
  const categoriaUrl = paramsUrl.get('categoria');
  function mudarMapa(m: MapaPublico) {
    setParamsUrl((p) => { const n = new URLSearchParams(p); n.set('mapa', m); n.delete('categoria'); return n; }, { replace: true });
  }
  // Camadas marcadas na legenda: as do mapa aberto. ?categoria= (atalhos e links antigos) abre só
  // aquela camada. Acompanha o endereço mesmo com a página já aberta.
  const [camadasMarcadas, setCamadasMarcadas] = useState<Camada[]>(() => camadasIniciais(mapaDaUrl(paramsUrl), paramsUrl.get('categoria')));
  useEffect(() => { setCamadasMarcadas(camadasIniciais(mapaPub, categoriaUrl)); }, [mapaPub, categoriaUrl]);
  // Só as do mapa aberto contam, mesmo no instante da troca de mapa.
  const redesAtivas = mapaPub === 'obras' ? redesMarcadas : SEM_REDES;
  const marcadas = useMemo(() => camadasMarcadas.filter((c) => MAPAS[mapaPub].camadas.includes(c)), [camadasMarcadas, mapaPub]);
  // Mapa ou lista (?vista=lista): os mesmos dados, nas duas formas.
  const lista = paramsUrl.get('vista') === 'lista';
  function mudarVista(paraLista: boolean) {
    // Já no mapa: o toque em "Mapa" leva de volta a ele (no celular, a legenda fica abaixo do mapa).
    if (!paraLista && !lista) { irAoMapa(); return; }
    setParamsUrl((p) => { const n = new URLSearchParams(p); if (paraLista) n.set('vista', 'lista'); else n.delete('vista'); return n; }, { replace: true });
  }
  // No celular, o botão "Ver no mapa" só aparece quando o mapa saiu da tela (senão cobriria o aviso e a legenda).
  const [mapaNaTela, setMapaNaTela] = useState(true);
  useEffect(() => {
    const alvo = document.getElementById('mapa-tela-cheia');
    if (!alvo || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([e]) => setMapaNaTela(e.isIntersecting), { threshold: 0.1 });
    obs.observe(alvo);
    return () => { obs.disconnect(); setMapaNaTela(true); };
  }, [cheia, lista]);
  function irAoMapa() {
    const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('mapa-tela-cheia')?.scrollIntoView({ behavior: reduzir ? 'auto' : 'smooth', block: 'start' });
  }
  // Busca por bairro: ?bairro=CHAVE destaca o contorno e enquadra no mapa.
  useEffect(() => {
    const b = paramsUrl.get('bairro');
    if (b) setBairro(b);
  }, [paramsUrl]);
  // Período das obras licenciadas: últimos 12 meses por padrão; ?periodo=24|36|60 abre noutro.
  const [periodo, setPeriodo] = useState(() => periodoDaUrl(paramsUrl.get('periodo')));
  useEffect(() => { if (paramsUrl.has('periodo')) setPeriodo(periodoDaUrl(paramsUrl.get('periodo'))); }, [paramsUrl]);
  // Por padrão, a consulta mostra todas as obras licenciadas, inclusive as encerradas.
  // Bairro escolhido: destaca o contorno e enquadra no mapa, sem esconder as outras obras.
  const [bairro, setBairro] = useState<string | null>(null);
  // Obras de um agrupamento clicado no mapa: destacadas na lista, sem esconder as demais.
  const [, setGrupo] = useState<string[]>([]);
  // Bairros oficiais por chave: nome canônico e região. Vazio até carregar.
  const [baixando, setBaixando] = useState(false);
  const mapaRef = useRef<HTMLDivElement>(null);

  const [rotulos, setRotulos] = useState<Record<string, string>>({});
  useEffect(() => { buscarObrasPublicas().then(setObras).catch(setError); }, []);
  // Números gerais (contagens do banco). Se falhar, o mapa e a lista continuam.
  const [estat, setEstat] = useState<EstatisticasPublicas | null>(null);
  // Nome da empresa (como aparece nas obras) → código CADEX, para ligar o cartão à ficha da empresa.
  const [codigoPorNome, setCodigoPorNome] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    consultaPublica()
      .then((ls) => setCodigoPorNome(new Map(ls.flatMap((x) => [[chaveNome(nomeNoMapa(x)), x.codigo_cadex], [chaveNome(x.razao_social), x.codigo_cadex]] as [string, string][]))))
      .catch(() => setCodigoPorNome(new Map()));
  }, []);
  useEffect(() => { void buscarEstatisticasPublicas().then(setEstat); }, []);
  // Serviços programados e emergências no mapa. Se falhar, o mapa de obras continua sem elas.
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  useEffect(() => { buscarComunicacoesPublicas().then(setComunicacoes).catch(() => setComunicacoes([])); }, []);

  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
  useEffect(() => { buscarIntervencoesPublicas().then(setIntervencoes).catch(() => setIntervencoes([])); }, []);
  // Serviços na janela pública de cada tipo (programado: 15 dias antes a 7 depois; emergência: 15 dias),
  // a mesma da view; a legenda diz isso. Não seguem o período das obras: não há histórico público de serviços.
  const comunicacoesNaJanela = useMemo(() => comunicacoes.filter((c) => naJanela(c, hojeNiteroi())), [comunicacoes]);
  // ?obra=CÓDIGO abre o mapa já na obra (vem de "Localizar no mapa" na ficha da licença).
  const [params] = useSearchParams();
  const obraDaUrl = params.get('obra');
  useEffect(() => {
    if (obraDaUrl && obras?.some((o) => o.codigo === obraDaUrl)) setFoco(obraDaUrl);
  }, [obraDaUrl, obras]);
  useEffect(() => { listarTipos().then((t) => setRotulos(mapaRotulosTipos(t))).catch(() => setRotulos({})); }, []);

  async function baixarGeojson() {
    setError(null);
    setBaixando(true);
    try { await baixarObrasGeojson(); }
    catch (e) { setError(e); }
    finally { setBaixando(false); }
  }

  const [nomesBairros, setNomesBairros] = useState<string[]>([]);
  useEffect(() => {
    carregarBairrosGeo()
      .then((g) => setNomesBairros(((g as unknown as GeoJSON.FeatureCollection).features ?? []).map((f) => String(f.properties?.nome ?? '')).filter(Boolean)))
      .catch(() => setNomesBairros([]));
  }, []);
  const [buscaTexto, setBuscaTexto] = useState('');
  const [buscaMensagem, setBuscaMensagem] = useState('');
  const [proximas, setProximas] = useState<{ obra: ObraPublica; km: number }[] | null>(null);
  const [localizando, setLocalizando] = useState(false);
  const [erroLocal, setErroLocal] = useState('');
  const navegar = useNavigate();
  const todas = useMemo(() => obras ?? [], [obras]);
  // As que podem ir ao mapa, de qualquer época (a busca por rua acha também as antigas).
  const noMapa = useMemo(() => todas.filter((o) => SITUACOES_NO_MAPA.includes(o.situacao)), [todas]);
  // As do período escolhido. A obra aberta por link (?obra=, da licença ou da busca) aparece mesmo fora dele.
  const listadas = useMemo(() => {
    const hoje = hojeNiteroi();
    return noMapa.filter((o) => obraNoPeriodo(o, periodo, hoje) || o.codigo === obraDaUrl);
  }, [noMapa, periodo, obraDaUrl]);
  const selecionada = useMemo(() => (obras ?? []).find((o) => o.codigo === foco) ?? null, [obras, foco]);

  // Uma lista por camada. A legenda conta estas; o mapa e a lista mostram as das camadas marcadas.
  const porCamada = useMemo(() => ({
    obras_ativas: listadas.filter((o) => o.situacao !== 'encerrada'),
    obras_encerradas: listadas.filter((o) => o.situacao === 'encerrada'),
    programado: comunicacoesNaJanela.filter((c) => c.tipo === 'programado'),
    emergencia: comunicacoesNaJanela.filter((c) => c.tipo === 'emergencia'),
    // Obras públicas sem licença: as que cadastramos por conta própria. As de empresa sem licença não entram no público.
    publica: intervencoes.filter((i) => i.categoria === 'publica'),
  }), [listadas, comunicacoesNaJanela, intervencoes]);
  const contagens = Object.fromEntries(Object.entries(porCamada).map(([k, v]) => [k, v.length])) as Record<Camada, number>;
  // A entrada mostra o que acontece hoje: serviços do dia, além das obras em execução.
  const hoje = hojeNiteroi();
  const comunicacoesEmergencia = useMemo(() => porCamada.emergencia.filter((c) => acontecendoEm(c, hoje)), [porCamada, hoje]);
  const servicosHoje = useMemo(() => porCamada.programado.filter((c) => acontecendoEm(c, hoje)), [porCamada, hoje]);
  const obrasPublicasSemLicenca = porCamada.publica;

  // Entrada: tudo o que acontece agora, numa lista só. Categorias vazias não aparecem.
  const agora = useMemo<ItemAgora[]>(() => {
    const periodo = (ini: string | null, fim: string | null) =>
      ini || fim ? `${ini ? dataBR(ini) : '—'} a ${fim ? dataBR(fim) : '—'}` : 'Sem período informado';
    const emExecucao = listadas.filter((o) => o.situacao === 'vigente');
    const programadas = listadas.filter((o) => o.situacao === 'aguardando_inicio');
    const empresa = (nome: string | null | undefined, codigo?: string | null) => {
      if (!nome || !nomeLimpo(nome)) return undefined;
      return { nome: caixaNome(nomeLimpo(nome)), codigo: codigo ?? codigoPorNome.get(chaveNome(nome)) };
    };
    const daObra = (o: ObraPublica, categoria: string, cor: string): ItemAgora => ({
      chave: `o-${o.codigo}`, categoria, cor,
      local: o.trechos[0]?.logradouro ?? 'Local não informado',
      descricao: o.escopo,
      empresa: empresa(o.executora),
      meta: `Licença ${o.numero} · ${periodo(o.inicio_previsto, o.fim_previsto)}`,
      mapa: `/consulta/mapa?obra=${encodeURIComponent(o.codigo)}`,
      licenca: `/licenca/${o.codigo}`,
    });
    return [
      ...comunicacoesEmergencia.map((c): ItemAgora => ({
        chave: `c-${c.id}`, categoria: 'Emergência', cor: '#b3372c',
        local: c.local_servico, descricao: c.descricao, empresa: empresa(c.razao_social, c.codigo_cadex),
        meta: c.ocorrido_em ? `Ocorrida em ${dataBR(c.ocorrido_em.slice(0, 10))}` : `Prevista para ${dataBR(c.inicio_previsto.slice(0, 10))}`,
        mapa: '/consulta/mapa?categoria=emergencia',
      })),
      ...servicosHoje.map((c): ItemAgora => ({
        chave: `c-${c.id}`, categoria: c.tipo_servico ? `Serviço programado · ${c.tipo_servico}` : 'Serviço programado', cor: COR_CAMADA.programado,
        local: c.local_servico, descricao: c.descricao, empresa: empresa(c.razao_social, c.codigo_cadex),
        meta: periodo(c.inicio_previsto, c.fim_previsto),
        mapa: '/consulta/mapa?categoria=programado',
      })),
      ...emExecucao.map((o) => daObra(o, 'Obra licenciada em execução', COR_SITUACAO.vigente)),
      ...obrasPublicasSemLicenca.map((i): ItemAgora => ({
        chave: `i-${i.id}`, categoria: 'Obra da Prefeitura', cor: COR_OBRA_PUBLICA,
        local: [i.logradouro, i.bairro].filter(Boolean).join(', '), descricao: i.escopo,
        empresa: empresa(i.executora),
        meta: periodo(i.inicio_previsto, i.fim_previsto),
        mapa: '/consulta/mapa?categoria=sem_licenca',
      })),
      ...programadas.map((o) => daObra(o, 'Obra licenciada programada', '#0e7482')),
    ];
  }, [listadas, comunicacoesEmergencia, servicosHoje, obrasPublicasSemLicenca, codigoPorNome]);
  const resumoAgora = [
    { rotulo: 'em execução', valor: listadas.filter((o) => o.situacao === 'vigente').length },
    { rotulo: listadas.filter((o) => o.situacao === 'aguardando_inicio').length === 1 ? 'programada' : 'programadas', valor: listadas.filter((o) => o.situacao === 'aguardando_inicio').length },
    { rotulo: servicosHoje.length === 1 ? 'serviço programado' : 'serviços programados', valor: servicosHoje.length },
    { rotulo: comunicacoesEmergencia.length === 1 ? 'emergência' : 'emergências', valor: comunicacoesEmergencia.length },
    { rotulo: obrasPublicasSemLicenca.length === 1 ? 'obra da Prefeitura' : 'obras da Prefeitura', valor: obrasPublicasSemLicenca.length },
  ].filter((r) => r.valor > 0);
  // O que vai para o mapa e para a lista: as camadas marcadas na legenda.
  const obrasNoMapa = useMemo(() => [
    ...(marcadas.includes('obras_ativas') ? porCamada.obras_ativas : []),
    ...(marcadas.includes('obras_encerradas') ? porCamada.obras_encerradas : []),
  ], [porCamada, marcadas]);
  const comunicacoesNoMapa = useMemo(() => [
    ...(marcadas.includes('programado') ? porCamada.programado : []),
    ...(marcadas.includes('emergencia') ? porCamada.emergencia : []),
  ], [porCamada, marcadas]);
  const intervencoesNoMapa = useMemo(() => (marcadas.includes('publica') ? porCamada.publica : []), [porCamada, marcadas]);
  const totalNoMapa = obrasNoMapa.length + comunicacoesNoMapa.length + intervencoesNoMapa.length;
  const semRegistro = totalNoMapa === 0;

  // A lista: os mesmos registros do mapa, como cartões.
  const itensLista = useMemo<ItemLista[]>(() => {
    const periodo = (ini: string | null, fim: string | null) =>
      ini || fim ? `${ini ? dataBR(ini.slice(0, 10)) : '—'} a ${fim ? dataBR(fim.slice(0, 10)) : '—'}` : 'Sem período informado';
    const empresa = (nome: string | null | undefined, codigo?: string | null) => {
      if (!nome || !nomeLimpo(nome)) return undefined;
      return { nome: caixaNome(nomeLimpo(nome)), codigo: codigo ?? codigoPorNome.get(chaveNome(nome)) };
    };
    return [
      ...obrasNoMapa.map((o): ItemLista => ({
        chave: `o-${o.codigo}`, camada: o.situacao === 'encerrada' ? 'obras_encerradas' : 'obras_ativas',
        categoria: `Obra licenciada · ${SITUACAO_PUBLICA_LABEL[o.situacao].toLowerCase()}`, cor: COR_SITUACAO[o.situacao],
        local: o.trechos[0]?.logradouro ?? 'Local não informado', descricao: o.escopo, empresa: empresa(o.executora),
        meta: `Licença ${o.numero} · ${periodo(o.inicio_previsto, o.fim_previsto)}`,
        mapa: `/consulta/mapa?obra=${encodeURIComponent(o.codigo)}`, licenca: `/licenca/${o.codigo}`,
        inicio: o.inicio_previsto, fim: o.fim_previsto,
      })),
      ...comunicacoesNoMapa.map((c): ItemLista => ({
        chave: `c-${c.id}`, camada: c.tipo,
        categoria: c.tipo_servico ? `${ROTULO_COMUNICACAO[c.tipo]} · ${c.tipo_servico}` : ROTULO_COMUNICACAO[c.tipo], cor: COR_CAMADA[c.tipo],
        local: c.local_servico, descricao: c.descricao, empresa: empresa(c.razao_social, c.codigo_cadex),
        meta: c.tipo === 'emergencia' && c.ocorrido_em ? `Ocorrida em ${dataBR(c.ocorrido_em.slice(0, 10))}` : periodo(c.inicio_previsto, c.fim_previsto),
        mapa: `/consulta/mapa?categoria=${c.tipo}`,
        inicio: c.inicio_previsto, fim: c.fim_previsto,
      })),
      ...intervencoesNoMapa.map((i): ItemLista => ({
        chave: `i-${i.id}`, camada: 'publica', categoria: 'Obra da Prefeitura', cor: COR_CAMADA.publica,
        local: [i.logradouro, i.bairro].filter(Boolean).join(', '), descricao: i.escopo, empresa: empresa(i.executora),
        meta: periodo(i.inicio_previsto, i.fim_previsto), mapa: '/consulta/mapa?categoria=publica',
        inicio: i.inicio_previsto, fim: i.fim_previsto,
      })),
    ];
  }, [obrasNoMapa, comunicacoesNoMapa, intervencoesNoMapa, codigoPorNome]);

  const kpis = obras && estat ? (
    <Indicadores colunas={3} itens={[
      { rotulo: 'Licenças autorizadas nos últimos 12 meses', valor: estat.autorizadas_12m },
      { rotulo: 'Obras concluídas nos últimos 5 anos', valor: estat.concluidas_5a },
      { rotulo: estat.executoras === 1 ? 'Empresa executora' : 'Empresas executoras', valor: estat.executoras },
    ]} />
  ) : null;

  // Qual mapa; o período (só no de obras, onde vale); o que mostrar fica na legenda; mapa ou lista ao lado.
  const filtros = (
    <div className="flex flex-wrap items-end gap-3">
      {/* taste-skill-ignore: troca de mapa */}<div role="group" aria-label="Qual mapa" className="inline-flex rounded-lg border border-tinta-300 bg-white p-0.5 text-sm font-semibold">
        {ORDEM_MAPAS.map((m) => (
          <button key={m} type="button" aria-pressed={mapaPub === m} onClick={() => mudarMapa(m)}
                  className={`rounded-md px-3 py-1.5 ${mapaPub === m ? 'bg-marca-700 text-white' : 'text-tinta-700 hover:text-tinta-900'}`}>
            {MAPAS[m].rotulo}
          </button>
        ))}
      </div>
      {mapaPub === 'obras' && <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-tinta-600">
        Período das obras licenciadas
        <select value={periodo} className={`${inputClass} py-2! min-w-[11rem]`}
                onChange={(e) => setPeriodo(Number(e.target.value))}>
          {PERIODOS_MAPA.map((p) => <option key={p.meses} value={p.meses}>{p.rotulo}</option>)}
        </select>
      </label>}
      {/* taste-skill-ignore: alternância de visualização */}<div role="group" aria-label="Forma de ver" className="inline-flex rounded-lg border border-tinta-300 bg-white p-0.5 text-sm font-semibold">
        {([['Mapa', false, 'map'], ['Lista', true, 'menu']] as const).map(([rotulo, ehLista, icone]) => (
          <button key={rotulo} type="button" aria-pressed={lista === ehLista} onClick={() => mudarVista(ehLista)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${lista === ehLista ? 'bg-marca-700 text-white' : 'text-tinta-700 hover:text-tinta-900'}`}>
            <PublicIcon name={icone} width={16} height={16} />{rotulo}
          </button>
        ))}
      </div>
    </div>
  );

  const camadas = (
    <details className={'absolute left-3 top-14 z-10 max-h-[calc(100%-5rem)] max-w-[min(18rem,calc(100%-1.5rem))] overflow-y-auto rounded-lg border border-tinta-200 bg-white/95 text-xs text-tinta-800 shadow-sm'}>
      {/* Camadas de redes: caixa flutuante no canto do mapa, nas duas telas. */}
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold">
        Camadas de redes{redesAtivas.length > 0 ? ` (${redesAtivas.length})` : ''}
      </summary>
      <div className="space-y-1.5 border-t border-tinta-200 px-3 py-2">
        {REDES_SIGEO.map((r) => (
          <label key={r.id} className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="accent-marca-700"
                   checked={redesAtivas.includes(r.id)}
                   onChange={(e) => setRedesAtivas((atual) => e.target.checked
                     ? [...atual, r.id]
                     : atual.filter((x) => x !== r.id))} />
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: r.cor }} />
            {r.rotulo}
          </label>
        ))}
        <p className="pt-1 text-tinta-500">As redes aparecem a partir do zoom {ZOOM_MINIMO_REDES}. {ATRIBUICAO_REDES}.</p>
      </div>
    </details>
  );

  const mapa = (
    <Suspense fallback={<div className={`${cheia ? 'h-full' : 'h-[60vh] min-h-[360px] rounded-xl border border-tinta-200 bg-tinta-50'}`} />}>
      <div ref={mapaRef} className={`relative scroll-mt-4 overflow-hidden ${cheia ? 'h-full' : 'rounded-xl border border-tinta-200 shadow-xs'}`}>
        {/* Modo do mapa sobre o próprio mapa, para não ocupar uma linha acima dele. */}
        {/* taste-skill-ignore: controle flutuante sobre o mapa */}<div role="group" aria-label="Visualização do mapa" className="absolute left-3 top-3 z-10 inline-flex rounded-full border border-tinta-200 bg-white/95 p-0.5 text-xs font-semibold shadow-sm">
          {(['pontos', 'calor'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={modo === m} onClick={() => setModo(m)}
                    className={`rounded-full px-3 py-1 ${modo === m ? 'bg-marca-700 text-white' : 'text-tinta-600 hover:text-tinta-900'}`}>
              {m === 'pontos' ? 'Pontos' : 'Mapa de calor'}
            </button>
          ))}
        </div>
        {/* A caixa de camadas de redes flutua sobre o mapa, só no de obras. */}
        {mapaPub === 'obras' && camadas}
        <MapaObras obras={obrasNoMapa} comunicacoes={comunicacoesNoMapa} intervencoes={intervencoesNoMapa}
                   foco={foco} destaque={destaque} modo={modo} bairro={bairro} redesAtivas={redesAtivas}
                   onSelecionar={(c) => { setIntervencaoSel(null); setFoco(c); }}
                   onIntervencao={(d) => { setFoco(null); setIntervencaoSel(d); setDestaqueIntervencao(d.id ?? null); }}
                   intervencaoFoco={destaqueIntervencao}
                   onBairro={setBairro} onDestacar={setDestaque} onGrupo={setGrupo} cheia={cheia}
                   rotulo={mapaPub === 'servicos' ? 'Mapa dos serviços nas vias de Niterói' : 'Mapa das obras em Niterói'} />
        {!cheia && !selecionada && intervencaoSel && (
          <FichaIntervencao dados={intervencaoSel} onFechar={() => { setIntervencaoSel(null); setDestaqueIntervencao(null); }} />
        )}
        {!cheia && selecionada && (
          <FichaObra obra={selecionada} onFechar={() => setFoco(null)} detalhes={detalhesDaObra(selecionada, rotulos)} />
        )}
      </div>
    </Suspense>
  );

  const comPeriodo = mapaPub === 'obras' && marcadas.some((c) => c.startsWith('obras'));
  const avisoVazio = semRegistro && (
    <p role="status" className="text-sm text-tinta-600">
      Nada {lista ? 'na lista' : 'no mapa'} com as camadas marcadas{comPeriodo ? ' e o período escolhido' : ''}. Marque outras camadas na legenda{comPeriodo ? ' ou escolha um período maior' : ''}.
    </p>
  );

  const linkDados = (
    <p className="text-xs text-tinta-600">
      <button type="button" className={linkTexto} disabled={baixando} onClick={() => void baixarGeojson()}>
        {baixando ? 'Preparando…' : 'Dados abertos: baixar GeoJSON'}
      </button>
      <span className="text-tinta-400">. Todas as obras licenciadas, para uso livre.</span>
    </p>
  );

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    const termo = buscaTexto.trim();
    if (!termo) return;
    const chave = chaveBairro(termo);
    const bairroExato = nomesBairros.find((n) => chaveBairro(n) === chave);
    if (bairroExato) { setBuscaMensagem(''); navegar(`/consulta/mapa?bairro=${chaveBairro(bairroExato)}`); return; }
    const termoBaixo = termo.toLowerCase();
    const obra = listadas.find((o) => (o.trechos[0]?.logradouro ?? '').toLowerCase().includes(termoBaixo))
      ?? noMapa.find((o) => (o.trechos[0]?.logradouro ?? '').toLowerCase().includes(termoBaixo));
    if (obra) { setBuscaMensagem(''); navegar(`/consulta/mapa?obra=${encodeURIComponent(obra.codigo)}`); return; }
    setBuscaMensagem('Não encontramos esse bairro ou rua. Tente o nome do bairro ou parte do nome da rua.');
  }

  function localizar() {
    setErroLocal('');
    if (!navigator.geolocation) { setErroLocal('Seu navegador não informa a localização.'); return; }
    setLocalizando(true);
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude: lat, longitude: lng } = pos.coords;
      const dist = (lon: number, la: number) => {
        const R = 6371; const toRad = (x: number) => (x * Math.PI) / 180;
        const dLat = toRad(la - lat); const dLon = toRad(lon - lng);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(la)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(a));
      };
      const lista = listadas
        .filter((o) => o.trechos[0]?.inicio)
        .map((o) => ({ obra: o, km: dist(o.trechos[0].inicio[0], o.trechos[0].inicio[1]) }))
        .sort((x, y) => x.km - y.km)
        .slice(0, 5);
      setProximas(lista);
      setLocalizando(false);
    }, () => {
      setErroLocal('Não foi possível obter sua localização. Você pode buscar pelo bairro ou pela rua.');
      setLocalizando(false);
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  if (cheia) {
    // Tela cheia: controles à esquerda, mapa ao centro e a ficha da obra selecionada à direita.
    return (
      <div className="flex min-h-svh flex-col bg-tinta-50">
        <Cabecalho />
        <main id="conteudo" tabIndex={-1} className="flex min-h-0 w-full flex-1 flex-col">
          {/* Uma barra só acima do mapa: título, o que é cada coisa, contagem e filtros. */}
          <section aria-label="Controles do mapa" className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-tinta-200 bg-white px-4 py-3 lg:px-6">
            <div className="min-w-0 max-w-3xl">
              <h1 className="font-display text-xl font-bold text-tinta-900">{MAPAS[mapaPub].rotulo}</h1>
              <p className="text-xs text-tinta-600">{MAPAS[mapaPub].descricao}</p>
              <p className="text-xs text-tinta-500">
                {totalNoMapa} {totalNoMapa === 1 ? 'registro' : 'registros'} {lista ? 'na lista' : 'no mapa'}{lista ? '' : ' · clique num ponto para ver os detalhes'}
              </p>
            </div>
            {filtros}
          </section>
          <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100svh-11rem)] lg:flex-row">
            {lista ? (
              <section aria-label={`Lista: ${MAPAS[mapaPub].rotulo.toLowerCase()}`} className="min-w-0 flex-1 lg:overflow-y-auto">
                <ListaRegistros itens={itensLista} hoje={hoje} />
              </section>
            ) : (
              <section id="mapa-tela-cheia" aria-label="Mapa" className="relative flex h-[65svh] min-w-0 flex-1 scroll-mt-2 flex-col lg:h-auto">
                <div className="relative min-h-0 flex-1">{mapa}</div>
              </section>
            )}
            {/* Painel lateral: a ficha do que foi clicado, a legenda (que é o filtro) e os dados abertos.
                Na lista, no celular, a legenda vem antes, para o filtro não ficar no fim da página. */}
            <aside aria-label="Detalhes" className={`flex flex-col gap-4 border-t border-tinta-200 bg-tinta-50 p-4 lg:w-96 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-t-0 ${lista ? 'max-lg:order-first max-lg:border-b max-lg:border-t-0' : ''}`}>
              {!lista && selecionada && (
                <FichaObra obra={selecionada} onFechar={() => setFoco(null)} detalhes={detalhesDaObra(selecionada, rotulos)} lateral />
              )}
              {!lista && !selecionada && intervencaoSel && (
                <FichaIntervencao dados={intervencaoSel} onFechar={() => { setIntervencaoSel(null); setDestaqueIntervencao(null); }} lateral />
              )}
              {avisoVazio}
              {/* O mapa não mostra a emergência no instante em que ela acontece: quem fiscaliza precisa saber disso. */}
              {mapaPub === 'servicos' && (
                <Aviso titulo="Não encontrou a equipe no mapa?">
                  A manutenção programada precisa estar no CADEX antes de a equipe sair. A emergência é comunicada primeiro ao CISP (153) e pode entrar no CADEX até 72 horas depois do fato.
                </Aviso>
              )}
              <LegendaCamadas mapa={mapaPub} marcadas={marcadas} contagens={contagens} onMudar={setCamadasMarcadas} />
              {mapaPub === 'obras' && linkDados}
              {/* Celular: a legenda fica abaixo do mapa; o botão acompanha a rolagem para voltar a ele. */}
              {!lista && !mapaNaTela && (
                <button type="button" onClick={irAoMapa}
                        className="sticky bottom-3 z-10 inline-flex items-center justify-center gap-2 self-center rounded-full bg-marca-700 px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-marca-800 lg:hidden">
                  <PublicIcon name="map" width={16} height={16} />
                  Ver no mapa ({totalNoMapa} {totalNoMapa === 1 ? 'registro' : 'registros'})
                </button>
              )}
            </aside>
          </div>
        </main>
        <Rodape />
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col bg-tinta-50">
      {!embutido && <Cabecalho />}

      <div id={embutido ? undefined : 'conteudo'} role={embutido ? undefined : 'main'} tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-10 pt-6">
        {!embutido && <Titulo
          trilha="Consulta pública"
          titulo="Serviços e obras nas vias de Niterói"
          descricao="Quem executa obras e serviços nas vias da cidade, onde e até quando."
        />}

        <ErrorNote error={error} />
        {!obras && !error && (
          <div aria-busy="true" aria-label="Carregando as obras" className="mt-8 flex flex-col gap-10 motion-safe:animate-pulse">
            <div className="h-40 rounded-xl bg-tinta-200/60" />
            <div className="grid grid-cols-2 gap-px rounded-xl bg-tinta-200/60 lg:grid-cols-4"><div className="h-28 bg-white" /><div className="h-28 bg-white" /><div className="h-28 bg-white" /><div className="h-28 bg-white" /></div>
            <div className="h-48 rounded-xl bg-tinta-200/60" />
          </div>
        )}

        {obras && (
          <div className="mt-8 flex flex-col gap-10">
            {/* 1 e 3: a busca é o principal da página, sem caixa: um campo grande e a resposta logo abaixo. */}
            <section aria-labelledby="encontre-titulo" className="flex flex-col gap-4 border-b border-tinta-200 pb-8">
              <h2 id="encontre-titulo" className="font-display text-2xl font-bold tracking-normal text-tinta-900">O que está acontecendo na sua região?</h2>
              <form onSubmit={buscar} role="search" className="flex flex-col gap-3 sm:flex-row">
                <label htmlFor="busca-bairro" className="sr-only">Bairro ou rua</label>
                <input id="busca-bairro" list="bairros-lista" value={buscaTexto} onChange={(e) => setBuscaTexto(e.target.value)}
                       placeholder="Digite o bairro ou a rua" className="min-w-0 flex-1 rounded-lg border border-tinta-400 bg-white px-4 py-3 text-base text-tinta-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-700" />
                <datalist id="bairros-lista">
                  {nomesBairros.map((n) => <option key={n} value={n} />)}
                </datalist>
                <Button type="submit" className="px-6 py-3 text-base">Buscar no mapa</Button>
              </form>
              {buscaMensagem && <p role="status" className="text-sm text-baixa">{buscaMensagem}</p>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <button type="button" onClick={localizar} disabled={localizando}
                        className="font-semibold text-marca-700 underline decoration-marca-700/40 underline-offset-4 transition-colors hover:decoration-marca-700 disabled:opacity-60">
                  {localizando ? 'Localizando…' : 'Usar minha localização'}
                </button>
                {erroLocal && <span role="status" className="text-baixa">{erroLocal}</span>}
              </div>
              {proximas && (
                proximas.length === 0 ? (
                  <p className="text-sm text-tinta-600">Nenhuma obra licenciada com localização informada.</p>
                ) : (
                  <ul className="divide-y divide-tinta-200 rounded-lg border border-tinta-200 bg-white">
                    {proximas.map(({ obra, km }) => (
                      <li key={obra.codigo} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-tinta-900">{obra.trechos[0]?.logradouro ?? 'Local não informado'}</span>
                          <span className="text-tinta-600">a {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}</span>
                        </span>
                        <Link to={`/consulta/mapa?obra=${encodeURIComponent(obra.codigo)}`} className={`${linkTexto} shrink-0`}>Ver no mapa</Link>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </section>

            {/* O que está acontecendo agora, numa lista só: obras licenciadas, emergências e obras públicas sem licença.
                Categorias sem nada não ocupam espaço. */}
            <section aria-labelledby="agora-titulo" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="agora-titulo" className="font-display text-2xl font-bold tracking-normal text-tinta-900">Agora na cidade</h2>
                  <p className="mt-1 text-sm text-tinta-600">
                    {agora.length === 0
                      ? 'Nenhuma obra ou ocorrência registrada neste momento.'
                      : resumoAgora.map((r, i) => (
                          <span key={r.rotulo}>{i > 0 && <span className="mx-2 text-tinta-400">·</span>}<strong className="tabular font-semibold text-tinta-900">{r.valor}</strong> {r.rotulo}</span>
                        ))}
                  </p>
                </div>

              </div>
              {agora.length > 0 && (
                <ul className="grid gap-3 md:grid-cols-2">
                  {agora.slice(0, 8).map((a) => <CartaoRegistro key={a.chave} a={a} />)}
                </ul>
              )}
              {agora.length > 8 && (
                <p className="text-sm text-ink-muted">Exibindo 8 de {agora.length} ocorrências. A consulta completa está no mapa da cidade.</p>
              )}
            </section>

            {/* O histórico é o que dá dimensão ao cadastro: estes números ganham o tamanho grande. */}
            {estat && (
              <section aria-labelledby="historico-titulo" className="border-t border-tinta-200 pt-8">
                <h2 id="historico-titulo" className="text-sm font-semibold text-tinta-600">No registro do CADEX</h2>
                <div className="mt-4">{kpis}</div>
              </section>
            )}

            <p className="text-sm text-tinta-600">
              <button type="button" className={linkTexto} disabled={baixando} onClick={() => void baixarGeojson()}>
                {baixando ? 'Preparando…' : 'Baixar as obras licenciadas (GeoJSON)'}
              </button>
              <span className="mx-2 text-tinta-400">·</span>
              Só dados da empresa e das obras licenciadas, conforme a LGPD.
            </p>
          </div>
        )}
      </div>
      {!embutido && <Rodape />}
    </div>
  );
}

/** Obras vigentes (ou aguardando início) por setor, só os setores com alguma obra. */

/** Vigente ou aguardando início: as obras que a lista mostra por padrão. */
/** Posição da obra na lista inteira (bairros na ordem mostrada), ou -1 se não estiver nela. */
/** Cartão do "Agora na cidade" (mesmo da lista de obras e serviços). */
type ItemAgora = DadosCartao;

function detalhesDaObra(o: ObraPublica, rotulos: Record<string, string>): DetalheObra[] {
  const periodo = o.inicio_previsto || o.fim_previsto
    ? `${o.inicio_previsto ? dataBR(o.inicio_previsto) : '—'} a ${o.fim_previsto ? dataBR(o.fim_previsto) : '—'}`
    : 'Sem período informado';
  const tipo = `${rotuloTipos(o.tipos_obra, rotulos)} · ${TIPO_INTERVENCAO_LABEL[o.tipo_intervencao]}`
    + (origemPublica(o.origem) ? ` pública · ${ORIGEM_LABEL[o.origem].toLowerCase()}` : '');
  return [
    o.executora ? { rotulo: 'Executora', valor: caixaNome(nomeLimpo(o.executora)) } : null,
    o.contratante ? { rotulo: 'Contratante', valor: caixaNome(nomeLimpo(o.contratante)) } : null,
    { rotulo: 'Período', valor: periodo },
    { rotulo: 'Tipo', valor: tipo },
    temLocalizacao(o) ? null : { rotulo: 'Mapa', valor: 'Sem localização, não aparece no mapa' },
  ].filter((d): d is DetalheObra => d !== null);
}

function rotuloTipos(tipos: string[], rotulos: Record<string, string>) {
  return tipos.map((t) => rotuloDoTipo(t, rotulos).toLowerCase()).join(', ');
}
