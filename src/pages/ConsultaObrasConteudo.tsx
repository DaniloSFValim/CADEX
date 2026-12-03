import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AbasConsulta } from '../components/AbasConsulta';
import FichaObra, { type DetalheObra } from '../components/FichaObra';
import FichaIntervencao, { COR_OBRA_PUBLICA } from '../components/FichaIntervencao';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { ErrorNote, Titulo, linkTexto } from '../components/ui';
import { dataBR } from '../components/Situacao';
import { caixaNome } from '../lib/caixaNome';
import { consultaPublica } from '../lib/empresas';
import { carregarBairrosGeo, chaveBairro } from '../lib/bairros';
import { DIAS_JANELA, buscarComunicacoesPublicas, filtrarComunicacoes, hojeNiteroi, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, filtrarIntervencoes, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { ORIGEM_LABEL, TIPO_INTERVENCAO_LABEL, origemPublica } from '../lib/licencas';
import { ATRIBUICAO_REDES, REDES_SIGEO, ZOOM_MINIMO_REDES } from '../lib/redesSigeo';
import { listarTipos, mapaRotulosTipos, rotuloDoTipo } from '../lib/tiposIntervencao';
import {
  COR_SITUACAO, SITUACAO_PUBLICA_LABEL, SITUACOES_NO_MAPA, baixarObrasGeojson, chaveNome, nomeNoMapa, buscarEstatisticasPublicas, buscarObrasPublicas, nomeLimpo, temLocalizacao,
  type EstatisticasPublicas,
  type ObraPublica,
} from '../lib/obras';

// O mapa (MapLibre) é pesado: só carrega nesta página.
const MapaObras = lazy(() => import('../components/MapaObras'));
/** Obras por lote na lista aberta da consulta pública. */

/** Categorias do mapa, pela origem do registro. "Todas" é o padrão. */
type Categoria = 'todas' | 'licenciadas' | 'sem_licenca' | 'emergencia' | 'manutencao';
const CATEGORIAS: { valor: Categoria; rotulo: string; cor?: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'licenciadas', rotulo: 'Licenciadas' },
  { valor: 'sem_licenca', rotulo: 'Obras públicas sem licença', cor: '#db2777' },
  { valor: 'emergencia', rotulo: 'Emergências', cor: '#b91c1c' },
  { valor: 'manutencao', rotulo: 'Manutenção de rotina', cor: '#eab308' },
];
/** Situações das licenciadas, pelas datas do cronograma no dia da consulta. */
type SituacaoFiltro = 'todas' | 'aguardando_inicio' | 'vigente' | 'encerrada';
const SITUACOES_FILTRO: { valor: SituacaoFiltro; rotulo: string; cor?: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'aguardando_inicio', rotulo: 'Programadas', cor: '#16a34a' },
  { valor: 'vigente', rotulo: 'Em execução', cor: '#16a34a' },
  { valor: 'encerrada', rotulo: 'Encerradas', cor: '#2563eb' },
];
/** Texto do estado vazio: diz o que significa e o que fazer, sem repetir o rótulo. */
const MENSAGEM_VAZIO: Record<Categoria, string> = {
  todas: 'Nenhum registro no mapa agora.',
  licenciadas: 'Nenhuma obra licenciada nesta situação. Escolha outra situação ou veja todas as obras.',
  sem_licenca: 'Nenhuma obra pública sem licença registrada agora.',
  emergencia: 'Nenhuma emergência registrada agora. Veja todas as obras para o restante do mapa.',
  manutencao: 'Nenhum serviço de manutenção de rotina registrado agora. Veja todas as obras para o restante do mapa.',
};

/** Consulta pública: obras licenciadas pela SECONSER, no mapa e em lista. */
/** Modo "tela-cheia": a página do mapa sozinho, com controles e ficha em colunas laterais. */
export default function ConsultaObras({ tela = 'padrao' }: { tela?: 'padrao' | 'tela-cheia' } = {}) {
  // Com ?obra=, o link vindo da licença cai direto no mapa completo, onde a obra é destacada.
  const [paramsUrl] = useSearchParams();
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
  const [redesAtivas, setRedesAtivas] = useState<string[]>([]);
  // Categoria inicial vinda do atalho da entrada (?categoria=...). Valor desconhecido cai em "todas".
  const [categoria, setCategoria] = useState<Categoria>('todas');
  // Atalho da entrada: a categoria acompanha o ?categoria= mesmo quando a página já estava aberta.
  // Busca por bairro: ?bairro=CHAVE destaca o contorno e enquadra no mapa.
  useEffect(() => {
    const b = paramsUrl.get('bairro');
    if (b) setBairro(b);
  }, [paramsUrl]);
  useEffect(() => {
    const valor = paramsUrl.get('categoria');
    if (CATEGORIAS.some((c) => c.valor === valor)) { setCategoria(valor as Categoria); setSituacaoFiltro('todas'); }
  }, [paramsUrl]);
  const [situacaoFiltro, setSituacaoFiltro] = useState<SituacaoFiltro>('todas');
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
  // Comunicações ao CISP no mapa. Se falhar, o mapa de obras continua sem elas.
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  useEffect(() => { buscarComunicacoesPublicas().then(setComunicacoes).catch(() => setComunicacoes([])); }, []);

  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
  useEffect(() => { buscarIntervencoesPublicas().then(setIntervencoes).catch(() => setIntervencoes([])); }, []);
  // Por padrão, o mapa mostra só o que acontece hoje. O filtro amplia para a janela de 15 dias.
  const [ampliarComunicacoes, setAmpliarComunicacoes] = useState(false);
  const comunicacoesVisiveis = useMemo(
    () => filtrarComunicacoes(comunicacoes, ampliarComunicacoes, hojeNiteroi()),
    [comunicacoes, ampliarComunicacoes],
  );
  const intervencoesVisiveis = useMemo(
    () => filtrarIntervencoes(intervencoes, ampliarComunicacoes, hojeNiteroi()),
    [intervencoes, ampliarComunicacoes],
  );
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
  const listadas = useMemo(() => todas.filter((o) => SITUACOES_NO_MAPA.includes(o.situacao)), [todas]);
  const selecionada = useMemo(() => (obras ?? []).find((o) => o.codigo === foco) ?? null, [obras, foco]);

  // Faixa de contadores e filtros: contam o que o mapa mostra com os filtros atuais de janela.
  const comunicacoesEmergencia = useMemo(() => comunicacoesVisiveis.filter((c) => c.tipo === 'emergencia'), [comunicacoesVisiveis]);
  const comunicacoesManutencao = useMemo(() => comunicacoesVisiveis.filter((c) => c.tipo === 'programado'), [comunicacoesVisiveis]);
  // Obras públicas sem licença: as que cadastramos por conta própria. As de empresa sem licença não entram no público.
  const obrasPublicasSemLicenca = useMemo(() => intervencoesVisiveis.filter((i) => i.categoria === 'publica'), [intervencoesVisiveis]);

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
      ...emExecucao.map((o) => daObra(o, 'Obra licenciada em execução', COR_SITUACAO.vigente)),
      ...obrasPublicasSemLicenca.map((i): ItemAgora => ({
        chave: `i-${i.id}`, categoria: 'Obra pública sem licença', cor: COR_OBRA_PUBLICA,
        local: [i.logradouro, i.bairro].filter(Boolean).join(', '), descricao: i.escopo,
        empresa: empresa(i.executora),
        meta: periodo(i.inicio_previsto, i.fim_previsto),
        mapa: '/consulta/mapa?categoria=sem_licenca',
      })),
      ...programadas.map((o) => daObra(o, 'Obra licenciada programada', '#0e7482')),
    ];
  }, [listadas, comunicacoesEmergencia, obrasPublicasSemLicenca, codigoPorNome]);
  const resumoAgora = [
    { rotulo: 'em execução', valor: listadas.filter((o) => o.situacao === 'vigente').length },
    { rotulo: listadas.filter((o) => o.situacao === 'aguardando_inicio').length === 1 ? 'programada' : 'programadas', valor: listadas.filter((o) => o.situacao === 'aguardando_inicio').length },
    { rotulo: comunicacoesEmergencia.length === 1 ? 'emergência' : 'emergências', valor: comunicacoesEmergencia.length },
    { rotulo: obrasPublicasSemLicenca.length === 1 ? 'obra pública sem licença' : 'obras públicas sem licença', valor: obrasPublicasSemLicenca.length },
  ].filter((r) => r.valor > 0);
  // O que vai para o mapa. "Todas" mantém o comportamento de sempre.
  const licenciadasNoMapa = categoria === 'todas' || categoria === 'licenciadas';
  const obrasNoMapa = !licenciadasNoMapa ? []
    : categoria === 'licenciadas' && situacaoFiltro !== 'todas' ? listadas.filter((o) => o.situacao === situacaoFiltro)
      : listadas;
  const comunicacoesNoMapa = categoria === 'todas' ? comunicacoesVisiveis
    : categoria === 'emergencia' ? comunicacoesEmergencia
      : categoria === 'manutencao' ? comunicacoesManutencao : [];
  const intervencoesNoMapa = categoria === 'todas' || categoria === 'sem_licenca' ? obrasPublicasSemLicenca : [];
  const semRegistro = obrasNoMapa.length + comunicacoesNoMapa.length + intervencoesNoMapa.length === 0;

  const kpis = obras && estat ? (
    <dl className="grid grid-cols-3 gap-3 sm:gap-8 lg:grid-cols-1 lg:gap-3">
      {[
        { rotulo: 'Licenças autorizadas nos últimos 12 meses', valor: estat.autorizadas_12m },
        { rotulo: 'Obras concluídas nos últimos 5 anos', valor: estat.concluidas_5a },
        { rotulo: estat.executoras === 1 ? 'Empresa executora' : 'Empresas executoras', valor: estat.executoras },
      ].map((k) => (
        <div key={k.rotulo} className="pt-2 sm:pt-3 lg:flex lg:items-baseline lg:justify-between lg:gap-3 lg:pt-0">
          <dt className="flex min-h-[3lh] items-start text-xs font-medium leading-snug text-tinta-600 sm:min-h-0 sm:text-sm lg:min-h-0">{k.rotulo}</dt>
          <dd className="tabular mt-1 text-xl font-semibold tracking-[-0.02em] text-tinta-900 sm:text-3xl lg:mt-0 lg:text-2xl">{k.valor}</dd>
        </div>
      ))}
    </dl>
  ) : null;

  // Categoria primeiro; as situações das licenciadas aparecem só quando "Licenciadas" está escolhida.
  const filtros = (
    <>
      <div role="group" aria-label="Categoria no mapa" className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 lg:mx-0 lg:flex-wrap lg:px-0">
        {CATEGORIAS.map((c) => (
          <button key={c.valor} type="button" aria-pressed={categoria === c.valor}
                  onClick={() => { setCategoria(c.valor); setSituacaoFiltro('todas'); }}
                  className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium ${categoria === c.valor
                    ? 'border-tinta-900 bg-tinta-900 text-white'
                    : 'border-tinta-300 bg-white text-tinta-800 hover:border-tinta-500'}`}>
            {c.cor && <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} />}
            {c.rotulo}
          </button>
        ))}
      </div>
      {categoria === 'licenciadas' && (
        <div role="group" aria-label="Situação das licenciadas" className="mt-3 flex flex-wrap items-center gap-2">
          {SITUACOES_FILTRO.map((t) => (
            <button key={t.valor} type="button" aria-pressed={situacaoFiltro === t.valor} onClick={() => setSituacaoFiltro(t.valor)}
                    className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${situacaoFiltro === t.valor
                      ? 'border-tinta-700 bg-tinta-700 text-white'
                      : 'border-tinta-300 bg-white text-tinta-700 hover:border-tinta-500'}`}>
              {t.cor && <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: t.cor }} />}
              {t.rotulo}
            </button>
          ))}
        </div>
      )}
    </>
  );

  const camadas = (
    <details className={cheia
      ? 'rounded-lg border border-tinta-200 bg-white text-xs text-tinta-800'
      : 'absolute left-3 top-16 z-10 max-h-[calc(100%-5rem)] max-w-[min(18rem,calc(100%-1.5rem))] overflow-y-auto lg:left-auto lg:right-3 lg:top-16 lg:max-w-[16rem] lg:max-h-[calc(100%-5rem)] lg:overflow-y-auto rounded-lg border border-tinta-200 bg-white/95 text-xs text-tinta-800 shadow-sm'}>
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
        {/* taste-skill-ignore: controle flutuante sobre o mapa */}<div role="group" aria-label="Visualização do mapa" className="absolute left-3 top-3 z-10 inline-flex lg:left-auto lg:right-16 rounded-full border border-tinta-200 bg-white/95 p-0.5 text-xs font-semibold shadow-sm">
          {(['pontos', 'calor'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={modo === m} onClick={() => setModo(m)}
                    className={`rounded-full px-3 py-1 ${modo === m ? 'bg-marca-700 text-white' : 'text-tinta-600 hover:text-tinta-900'}`}>
              {m === 'pontos' ? 'Obras' : 'Mapa de calor'}
            </button>
          ))}
        </div>
        {/* Na página padrão, a caixa de camadas flutua sobre o mapa; na tela cheia ela fica na barra lateral. */}
        {!cheia && camadas}
        <MapaObras obras={obrasNoMapa} comunicacoes={comunicacoesNoMapa} intervencoes={intervencoesNoMapa}
                   foco={foco} destaque={destaque} modo={modo} bairro={bairro} redesAtivas={redesAtivas}
                   onSelecionar={(c) => { setIntervencaoSel(null); setFoco(c); }}
                   onIntervencao={(d) => { setFoco(null); setIntervencaoSel(d); setDestaqueIntervencao(d.id ?? null); }}
                   intervencaoFoco={destaqueIntervencao}
                   onBairro={setBairro} onDestacar={setDestaque} onGrupo={setGrupo} cheia={cheia} />
        {!cheia && !selecionada && intervencaoSel && (
          <FichaIntervencao dados={intervencaoSel} onFechar={() => { setIntervencaoSel(null); setDestaqueIntervencao(null); }} />
        )}
        {!cheia && selecionada && (
          <FichaObra obra={selecionada} onFechar={() => setFoco(null)} detalhes={detalhesDaObra(selecionada, rotulos)} />
        )}
      </div>
    </Suspense>
  );

  const avisoVazio = semRegistro && (
    <p role="status" className="mb-3 text-sm text-tinta-600">
      {MENSAGEM_VAZIO[categoria]}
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
    const obra = listadas.find((o) => (o.trechos[0]?.logradouro ?? '').toLowerCase().includes(termoBaixo));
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
        <main id="conteudo" tabIndex={-1} className="flex min-h-0 w-full flex-1 flex-col lg:h-[calc(100svh-6rem)] lg:flex-row">
          <aside aria-label="Controles do mapa" className="order-2 flex flex-col gap-5 border-t border-tinta-200 bg-white p-4 lg:order-none lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-t-0">
            <Link to="/consulta/obras" className={`${linkTexto} text-sm`}>← Consulta pública</Link>
            {kpis}
            {filtros}
            {avisoVazio}
            {camadas}
            <div className="flex flex-col gap-2">
              <Legenda />
              <LegendaComunicacoes />
            </div>
            {comunicacoes.length > 0 && (
              <FiltroComunicacoes ampliado={ampliarComunicacoes} onMudar={setAmpliarComunicacoes}
                                  visiveis={comunicacoesVisiveis.length} total={comunicacoes.length} />
            )}
            {linkDados}
          </aside>
          <section aria-label="Mapa" className="relative order-1 flex h-[70svh] min-w-0 flex-1 flex-col lg:h-auto lg:shrink">
            <div className="relative min-h-0 flex-1">{mapa}</div>
            {/* A ficha da seleção fica embaixo do mapa, em largura total, para os campos caberem. Sem seleção, não aparece nada. */}
            {selecionada && (
              <FichaObra obra={selecionada} onFechar={() => setFoco(null)} detalhes={detalhesDaObra(selecionada, rotulos)} lateral />
            )}
            {!selecionada && intervencaoSel && (
              <FichaIntervencao dados={intervencaoSel} onFechar={() => { setIntervencaoSel(null); setDestaqueIntervencao(null); }} lateral />
            )}
          </section>
        </main>
        <Rodape />
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col bg-tinta-50">
      <Cabecalho />

      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-12">
        <Titulo
          trilha="Consulta pública"
          titulo="Obras nas vias de Niterói"
          descricao="Quem executa obras nas vias da cidade, onde e até quando."
        />

        <AbasConsulta />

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
              <h2 id="encontre-titulo" className="font-display text-2xl font-bold tracking-tight text-tinta-900">O que está acontecendo na sua região?</h2>
              <form onSubmit={buscar} role="search" className="flex flex-col gap-3 sm:flex-row">
                <label htmlFor="busca-bairro" className="sr-only">Bairro ou rua</label>
                <input id="busca-bairro" list="bairros-lista" value={buscaTexto} onChange={(e) => setBuscaTexto(e.target.value)}
                       placeholder="Digite o bairro ou a rua" className="min-w-0 flex-1 rounded-lg border border-tinta-300 bg-white px-4 py-3 text-base text-tinta-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-700" />
                <datalist id="bairros-lista">
                  {nomesBairros.map((n) => <option key={n} value={n} />)}
                </datalist>
                <button type="submit" className="rounded-lg bg-marca-700 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-marca-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-700">Buscar no mapa</button>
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
                  <h2 id="agora-titulo" className="font-display text-2xl font-bold tracking-tight text-tinta-900">Agora na cidade</h2>
                  <p className="mt-1 text-sm text-tinta-600">
                    {agora.length === 0
                      ? 'Nenhuma obra ou ocorrência registrada neste momento.'
                      : resumoAgora.map((r, i) => (
                          <span key={r.rotulo}>{i > 0 && <span className="mx-2 text-tinta-400">·</span>}<strong className="tabular font-semibold text-tinta-900">{r.valor}</strong> {r.rotulo}</span>
                        ))}
                  </p>
                </div>
                <Link to="/consulta/mapa"
                      className="inline-flex items-center justify-center rounded-lg bg-marca-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-marca-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-700">
                  Abrir o mapa
                </Link>
              </div>
              {agora.length > 0 && (
                <ul className="grid gap-3 md:grid-cols-2">
                  {agora.slice(0, 8).map((a) => (
                    <li key={a.chave} className="relative flex flex-col rounded-superficie border border-tinta-200 bg-white p-5 transition-colors hover:border-marca-500 hover:bg-marca-50/40 focus-within:border-marca-500">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-tinta-700">
                        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: a.cor }} />
                        {a.categoria}
                      </span>
                      <p className="mt-2 font-semibold leading-snug text-tinta-900">{a.local}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-tinta-700">{a.descricao}</p>
                      {a.empresa && (
                        <p className="mt-2 text-sm text-tinta-700">
                          <span className="text-tinta-500">Empresa: </span>
                          {a.empresa.codigo
                            ? <Link to={`/consulta/empresa/${encodeURIComponent(a.empresa.codigo)}`} className={`${linkTexto} relative z-10`}>{a.empresa.nome}</Link>
                            : <span className="font-medium text-tinta-900">{a.empresa.nome}</span>}
                        </p>
                      )}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 text-sm">
                        <span className="text-xs text-tinta-500">{a.meta}</span>
                        <span className="flex gap-4 font-semibold">
                          <Link to={a.mapa} className={`${linkTexto} after:absolute after:inset-0 after:rounded-superficie after:content-['']`}>Ver no mapa</Link>
                          {a.licenca && <Link to={a.licenca} className="relative z-10 text-tinta-700 hover:underline">Ver licença</Link>}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {agora.length > 8 && (
                <Link to="/consulta/mapa" className={`${linkTexto} self-start text-sm`}>Ver as {agora.length} no mapa</Link>
              )}
            </section>

            {/* O histórico é o que dá dimensão ao cadastro: estes números ganham o tamanho grande. */}
            {estat && (
              <section aria-labelledby="historico-titulo" className="border-t border-tinta-200 pt-8">
                <h2 id="historico-titulo" className="text-sm font-semibold text-tinta-600">No registro do CADEX</h2>
                <dl className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-3">
                  {[
                    { rotulo: 'Licenças autorizadas nos últimos 12 meses', valor: estat.autorizadas_12m },
                    { rotulo: 'Obras concluídas nos últimos 5 anos', valor: estat.concluidas_5a },
                    { rotulo: estat.executoras === 1 ? 'Empresa executora' : 'Empresas executoras', valor: estat.executoras },
                  ].map((k) => (
                    <div key={k.rotulo} className="flex flex-col gap-1">
                      <dt className="text-sm text-tinta-600">{k.rotulo}</dt>
                      <dd className="order-first tabular font-display text-5xl font-bold tracking-[-0.03em] text-tinta-900">{k.valor}</dd>
                    </div>
                  ))}
                </dl>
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
      </main>
      <Rodape />
    </div>
  );
}

/** Obras vigentes (ou aguardando início) por setor, só os setores com alguma obra. */

/** Vigente ou aguardando início: as obras que a lista mostra por padrão. */
/** Posição da obra na lista inteira (bairros na ordem mostrada), ou -1 se não estiver nela. */
interface ItemAgora {
  chave: string; categoria: string; cor: string; local: string; descricao: string; meta: string; mapa: string; licenca?: string;
  /** Executora (ou quem comunicou a emergência); com código, liga à ficha pública da empresa. */
  empresa?: { nome: string; codigo?: string };
}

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


function Legenda() {
  const itens: { cor: string; rotulo: string }[] = [
    { cor: COR_SITUACAO.vigente, rotulo: 'Em execução ou programada' },
    { cor: COR_SITUACAO.encerrada, rotulo: SITUACAO_PUBLICA_LABEL.encerrada },
  ];
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-tinta-800" aria-label="Legenda">
      {itens.map((s) => (
        <li key={s.rotulo} className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-5 rounded-full" style={{ background: s.cor }} aria-hidden />
          {s.rotulo}
        </li>
      ))}
    </ul>
  );
}

/** Filtro das comunicações: por padrão, só o que acontece hoje. */
function FiltroComunicacoes({ ampliado, onMudar, visiveis, total }: {
  ampliado: boolean; onMudar: (ampliado: boolean) => void; visiveis: number; total: number;
}) {
  return (
    <section aria-label="Filtro das comunicações ao CISP" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-tinta-600">
      <label className="inline-flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="h-4 w-4 accent-tinta-800" checked={ampliado}
               onChange={(e) => onMudar(e.target.checked)} />
        Mostrar os próximos {DIAS_JANELA} dias (programados e obras sem licença) e os {DIAS_JANELA} dias anteriores (emergências)
      </label>
      <span className="text-tinta-500">
        {visiveis} de {total}
      </span>
    </section>
  );
}

/** Comunicações ao CISP e obras sem licença: cada forma e cor do mapa. */
function LegendaComunicacoes() {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-tinta-600" aria-label="Legenda das comunicações ao CISP e das obras públicas sem licença">
      <li className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0 w-4 border-t-[5px] border-[#b91c1c]" aria-hidden />
        <span className="inline-block h-2.5 w-2.5 bg-[#b91c1c]" style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }} aria-hidden />
        Emergência (ligação ao CISP antes de agir)
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0 w-4 border-t-[5px] border-dashed border-[#eab308]" aria-hidden />
        <span className="inline-block h-2.5 w-2.5 bg-[#eab308]" aria-hidden />
        Serviço programado (comunicado antes)
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0 w-4 border-t-[5px] border-[#db2777]" aria-hidden />
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#db2777]" aria-hidden />
        Obra pública sem licença
      </li>
    </ul>
  );
}

