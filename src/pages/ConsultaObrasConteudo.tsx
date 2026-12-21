import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import FichaObra, { type DetalheObra } from '../components/FichaObra';
import FichaIntervencao from '../components/FichaIntervencao';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { ErrorNote, inputClass, linkTexto } from '../components/ui';
import { PublicIcon } from '../components/PublicIcon';
import { dataBR } from '../components/Situacao';
import { caixaNome } from '../lib/caixaNome';
import { consultaPublica } from '../lib/empresas';
import { buscarComunicacoesPublicas, hojeNiteroi, naJanela, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, intervencoesParaGeoJSON, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { MAPAS, ORDEM_MAPAS, camadasIniciais, mapaDaUrl, type Camada, type MapaPublico } from '../lib/camadasPublicas';
import type { ItemLista } from '../lib/listaPublica';
import { RelacaoMapa } from '../components/obras/RelacaoMapa';
import { itemDeComunicacao, itemDeIntervencao, itemDeObra, type EmpresaDoItem } from '../lib/itensPublicos';
import { LegendaCamadas } from '../components/obras/LegendaCamadas';
import { ListaRegistros } from '../components/obras/ListaRegistros';
import { ORIGEM_LABEL, TIPO_INTERVENCAO_LABEL, origemPublica } from '../lib/licencas';
import { ATRIBUICAO_REDES, REDES_SIGEO, ZOOM_MINIMO_REDES } from '../lib/redesSigeo';
import { listarTipos, mapaRotulosTipos, rotuloDoTipo } from '../lib/tiposIntervencao';
import {
  PERIODOS_MAPA, SITUACOES_NO_MAPA, baixarObrasGeojson, obraNoPeriodo, periodoDaUrl, chaveNome, nomeNoMapa, buscarObrasPublicas, nomeLimpo, temLocalizacao,
  type ObraPublica,
} from '../lib/obras';

// O mapa (MapLibre) é pesado: só carrega nesta página.
const MapaObras = lazy(() => import('../components/MapaObras'));
/** Obras por lote na lista aberta da consulta pública. */

/** Nenhuma rede: o mapa de serviços não mostra camadas de redes. */
const SEM_REDES: string[] = [];


/** Consulta pública: obras licenciadas pela SECONSER, no mapa e em lista. */
/** O mapa em tela cheia: controles numa barra acima, o mapa (ou a lista) e um painel lateral com ficha, relação e legenda. */
export default function ConsultaObras() {
  // Com ?obra=, o link vindo da licença cai direto no mapa completo, onde a obra é destacada.
  const [paramsUrl, setParamsUrl] = useSearchParams();
  const [obras, setObras] = useState<ObraPublica[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [foco, setFoco] = useState<string | null>(null);
  // Obra ou serviço sem licença selecionado no mapa: cartão próprio, no mesmo canto da ficha da licença.
  const [intervencaoSel, setIntervencaoSel] = useState<Record<string, string> | null>(null);
  // Obra pública em destaque no mapa: continua destacada ao clicar numa obra licenciada.
  const [destaqueIntervencao, setDestaqueIntervencao] = useState<string | null>(null);
  // Serviço escolhido na relação do painel: o mapa vai até ele e abre o cartão.
  const [servicoFoco, setServicoFoco] = useState<{ id: string; vez: number } | null>(null);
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
  }, [lista]);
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

  const [rotulos, setRotulos] = useState<Record<string, string>>({});
  useEffect(() => { buscarObrasPublicas().then(setObras).catch(setError); }, []);
  // Nome da empresa (como aparece nas obras) → código CADEX, para ligar o cartão à ficha da empresa.
  const [codigoPorNome, setCodigoPorNome] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    consultaPublica()
      .then((ls) => setCodigoPorNome(new Map(ls.flatMap((x) => [[chaveNome(nomeNoMapa(x)), x.codigo_cadex], [chaveNome(x.razao_social), x.codigo_cadex]] as [string, string][]))))
      .catch(() => setCodigoPorNome(new Map()));
  }, []);
  // Serviços programados e emergências no mapa. Se falhar, o mapa de obras continua sem elas.
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  useEffect(() => { buscarComunicacoesPublicas().then(setComunicacoes).catch(() => setComunicacoes([])); }, []);

  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
  useEffect(() => { buscarIntervencoesPublicas().then(setIntervencoes).catch(() => setIntervencoes([])); }, []);
  // Serviços na janela pública de cada tipo (programado: 15 dias antes até o dia seguinte ao fim;
  // emergência: 24 horas do registro), a mesma da view; a legenda diz isso. Não seguem o período das obras: não há histórico público de serviços.
  const comunicacoesNaJanela = useMemo(() => comunicacoes.filter((c) => naJanela(c, hojeNiteroi())), [comunicacoes]);
  const hoje = hojeNiteroi();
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
    const empresa: EmpresaDoItem = (nome, codigo) => {
      if (!nome || !nomeLimpo(nome)) return undefined;
      return { nome: caixaNome(nomeLimpo(nome)), codigo: codigo ?? codigoPorNome.get(chaveNome(nome)) };
    };
    return [
      ...obrasNoMapa.map((o) => itemDeObra(o, empresa)),
      ...comunicacoesNoMapa.map((c) => itemDeComunicacao(c, empresa)),
      ...intervencoesNoMapa.map((i) => itemDeIntervencao(i, empresa)),
    ];
  }, [obrasNoMapa, comunicacoesNoMapa, intervencoesNoMapa, codigoPorNome]);

  // Qual mapa; o período (só no de obras, onde vale); o que mostrar fica na legenda; mapa ou lista ao lado.
  const filtros = (
    <div className="flex flex-wrap items-end gap-2 sm:gap-3">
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
            {/* No celular, sem ícone: as duas trocas cabem numa linha só, e o mapa sobe. */}
            <PublicIcon name={icone} width={16} height={16} className="max-sm:hidden" />{rotulo}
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
    <Suspense fallback={<div className="h-full" />}>
      <div className="relative h-full overflow-hidden">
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
                   intervencaoFoco={destaqueIntervencao} servicoFoco={servicoFoco}
                   onBairro={setBairro} onDestacar={setDestaque} onGrupo={setGrupo} cheia
                   rotulo={mapaPub === 'servicos' ? 'Mapa dos serviços nas vias de Niterói' : 'Mapa das obras em Niterói'} />
      </div>
    </Suspense>
  );

  /** "Ver no mapa" da relação: leva o mapa ao registro e abre a ficha ou o cartão dele, sem sair da página. */
  function verNoMapa(item: ItemLista) {
    if (!item.alvo) return;
    const { tipo, id } = item.alvo;
    if (tipo === 'servico') { setFoco(null); setIntervencaoSel(null); setDestaqueIntervencao(null); setServicoFoco((f) => ({ id, vez: (f?.vez ?? 0) + 1 })); }
    if (tipo === 'obra') { setIntervencaoSel(null); setDestaqueIntervencao(null); setFoco(id); }
    if (tipo === 'publica') {
      const i = intervencoes.find((x) => x.id === id);
      const dados = i ? intervencoesParaGeoJSON([i]).features[0]?.properties as Record<string, string> | undefined : undefined;
      setFoco(null);
      setIntervencaoSel(dados ?? null);
      setDestaqueIntervencao(id);
    }
    irAoMapa();
  }

  const comPeriodo = mapaPub === 'obras' && marcadas.some((c) => c.startsWith('obras'));
  // Só depois de carregar: antes disso, "nada no mapa" piscava acima da legenda e a empurrava.
  const avisoVazio = obras !== null && semRegistro && (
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
              {totalNoMapa} {totalNoMapa === 1 ? 'registro' : 'registros'} {lista ? 'na lista' : 'no mapa'}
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
          {/* Painel lateral: a ficha do que foi clicado, a legenda (que é o filtro), a relação do que está
              no mapa, os dados abertos e, no pé, o aviso para quem fiscaliza. No celular o painel fica abaixo
              do mapa, então a legenda vem logo depois dele. Na lista, o painel vem antes, para o filtro não
              ficar no fim da página. */}
          <aside aria-label="Detalhes" className={`flex flex-col gap-4 border-t border-tinta-200 bg-tinta-50 p-4 lg:w-96 lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-t-0 ${lista ? 'max-lg:order-first max-lg:border-b max-lg:border-t-0' : ''}`}>
            {!lista && selecionada && (
              <FichaObra obra={selecionada} onFechar={() => setFoco(null)} detalhes={detalhesDaObra(selecionada, rotulos)} lateral />
            )}
            {!lista && !selecionada && intervencaoSel && (
              <FichaIntervencao dados={intervencaoSel} onFechar={() => { setIntervencaoSel(null); setDestaqueIntervencao(null); }} lateral />
            )}
            <ErrorNote error={error} />
            {avisoVazio}
            <LegendaCamadas mapa={mapaPub} marcadas={marcadas} contagens={contagens} onMudar={setCamadasMarcadas} />
            {!lista && !semRegistro && (
              <RelacaoMapa titulo={mapaPub === 'servicos' ? 'Serviços no mapa' : 'Obras no mapa'}
                           itens={itensLista} hoje={hoje} onVer={verNoMapa} vazio=""
                           verTodos={{ onClick: () => mudarVista(true) }} />
            )}
            {mapaPub === 'obras' && linkDados}
            {/* O mapa não mostra a emergência no instante em que ela acontece: quem fiscaliza precisa saber
                disso, mas como nota de pé, sem disputar com a legenda e a relação. */}
            {mapaPub === 'servicos' && (
              <p className="text-xs text-tinta-600">
                <strong className="font-semibold text-tinta-700">Não encontrou a equipe no mapa?</strong>{' '}
                A manutenção programada precisa estar no CADEX antes de a equipe sair. A emergência é comunicada primeiro ao CISP (153) e pode entrar no CADEX até 72 horas depois do fato.
              </p>
            )}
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

/** Obras vigentes (ou aguardando início) por setor, só os setores com alguma obra. */

/** Vigente ou aguardando início: as obras que a lista mostra por padrão. */
/** Posição da obra na lista inteira (bairros na ordem mostrada), ou -1 se não estiver nela. */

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
