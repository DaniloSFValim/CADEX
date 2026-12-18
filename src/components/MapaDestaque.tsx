import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MapaObras from './MapaObras';
import FichaIntervencao from './FichaIntervencao';
import { PublicIcon } from './PublicIcon';
import { Button, ErrorNote } from './ui';
import { RelacaoMapa } from './obras/RelacaoMapa';
import { buscarObrasPublicas, chaveNome, nomeLimpo, nomeNoMapa, obraNoPeriodo, obrasSemLocalizacao, PERIODO_PADRAO, SITUACOES_NO_MAPA, type ObraPublica } from '../lib/obras';
import { acontecendoEm, buscarComunicacoesPublicas, hojeNiteroi, naJanela, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, filtrarIntervencoes, intervencoesParaGeoJSON, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { MAPAS, ORDEM_MAPAS, type MapaPublico } from '../lib/camadasPublicas';
import { itemDeComunicacao, itemDeIntervencao, itemDeObra, semAcento, type EmpresaDoItem } from '../lib/itensPublicos';
import type { ItemLista } from '../lib/listaPublica';
import { carregarBairrosGeo, chaveBairro } from '../lib/bairros';
import { consultaPublica } from '../lib/empresas';
import { caixaNome } from '../lib/caixaNome';

/**
 * A entrada pública numa ferramenta só: qual mapa, a busca por bairro ou rua (que age neste mapa),
 * o mapa e, abaixo dele, a relação do que ele mostra. Serviços nas vias (padrão: serviços programados
 * e emergências na janela do mapa completo) ou obras (últimos 12 meses, como o mapa completo abre, e as
 * da Prefeitura). "Ver no mapa" e a busca movem este mapa; os controles avançados ficam no mapa completo.
 */
export default function MapaDestaque() {
  const [mapa, setMapa] = useState<MapaPublico>('servicos');
  const [obras, setObras] = useState<ObraPublica[]>([]);
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
  const [codigoPorNome, setCodigoPorNome] = useState<Map<string, string>>(new Map());
  const [nomesBairros, setNomesBairros] = useState<string[]>([]);
  const [erro, setErro] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  // O que "Ver no mapa" ou a busca escolheram neste mapa.
  const [foco, setFoco] = useState<string | null>(null);
  const [servicoFoco, setServicoFoco] = useState<{ id: string; vez: number } | null>(null);
  const [intervencaoSel, setIntervencaoSel] = useState<Record<string, string> | null>(null);
  const [bairro, setBairro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [buscaMensagem, setBuscaMensagem] = useState('');
  const navigate = useNavigate();
  const hoje = hojeNiteroi();
  useEffect(() => {
    let ativo = true;
    Promise.allSettled([buscarObrasPublicas(), buscarComunicacoesPublicas(), buscarIntervencoesPublicas()]).then(([o, c, i]) => {
      if (!ativo) return;
      if (o.status === 'fulfilled') setObras(o.value.filter((x) => SITUACOES_NO_MAPA.includes(x.situacao) && obraNoPeriodo(x, PERIODO_PADRAO, hojeNiteroi())));
      if (c.status === 'fulfilled') setComunicacoes(c.value.filter((x) => naJanela(x, hojeNiteroi())));
      if (i.status === 'fulfilled') setIntervencoes(filtrarIntervencoes(i.value, false, hojeNiteroi()).filter((x) => x.categoria === 'publica'));
      const falha = [o, c, i].find((r) => r.status === 'rejected');
      if (falha?.status === 'rejected') setErro(falha.reason);
      setLoading(false);
    });
    // Nome da executora (como está na obra) → código CADEX, para a relação ligar à ficha da empresa.
    consultaPublica()
      .then((ls) => { if (ativo) setCodigoPorNome(new Map(ls.flatMap((x) => [[chaveNome(nomeNoMapa(x)), x.codigo_cadex], [chaveNome(x.razao_social), x.codigo_cadex]] as [string, string][]))); })
      .catch(() => undefined);
    carregarBairrosGeo()
      .then((g) => { if (ativo) setNomesBairros(((g as unknown as GeoJSON.FeatureCollection).features ?? []).map((f) => String(f.properties?.nome ?? '')).filter(Boolean)); })
      .catch(() => undefined);
    return () => { ativo = false; };
  }, []);
  const servicos = mapa === 'servicos';
  // Serviços num mapa, obras no outro.
  const obrasNoMapa = servicos ? [] : obras;
  const comunicacoesNoMapa = servicos ? comunicacoes : [];
  const intervencoesNoMapa = servicos ? [] : intervencoes;

  const itens = useMemo<ItemLista[]>(() => {
    const empresa: EmpresaDoItem = (nome, codigo) => {
      if (!nome || !nomeLimpo(nome)) return undefined;
      return { nome: caixaNome(nomeLimpo(nome)), codigo: codigo ?? codigoPorNome.get(chaveNome(nome)) };
    };
    return servicos
      ? comunicacoes.map((c) => itemDeComunicacao(c, empresa))
      : [...obras.map((o) => itemDeObra(o, empresa)), ...intervencoes.map((i) => itemDeIntervencao(i, empresa))];
  }, [servicos, comunicacoes, obras, intervencoes, codigoPorNome]);

  function trocarMapa(m: MapaPublico) {
    setMapa(m);
    setFoco(null); setServicoFoco(null); setIntervencaoSel(null); setBairro(null); setBuscaMensagem('');
  }

  /** Leva este mapa ao registro, sem sair da página; no celular, rola de volta ao mapa. */
  function ver(item: ItemLista) {
    if (!item.alvo) return;
    setBairro(null);
    const { tipo, id } = item.alvo;
    if (tipo === 'servico') { setServicoFoco((f) => ({ id, vez: (f?.vez ?? 0) + 1 })); setFoco(null); setIntervencaoSel(null); }
    if (tipo === 'obra') { setFoco(id); setIntervencaoSel(null); }
    if (tipo === 'publica') {
      const i = intervencoes.find((x) => x.id === id);
      const dados = i ? intervencoesParaGeoJSON([i]).features[0]?.properties as Record<string, string> | undefined : undefined;
      setFoco(null);
      setIntervencaoSel(dados ?? null);
    }
    const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('mapa-destaque-mapa')?.scrollIntoView({ behavior: reduzir ? 'auto' : 'smooth', block: 'start' });
  }

  // Bairro: destaca e enquadra o contorno. Rua: o primeiro registro deste mapa naquele endereço.
  function buscar(e: React.FormEvent) {
    e.preventDefault();
    const termo = busca.trim();
    if (!termo) return;
    const exato = nomesBairros.find((n) => chaveBairro(n) === chaveBairro(termo));
    if (exato) { setBuscaMensagem(''); setFoco(null); setIntervencaoSel(null); setBairro(exato); return; }
    const achado = itens.find((i) => semAcento(i.local).includes(semAcento(termo)));
    if (achado) { setBuscaMensagem(''); ver(achado); return; }
    setBuscaMensagem(`Nada ${servicos ? 'no mapa dos serviços' : 'no mapa das obras'} em “${termo}”. Tente o nome do bairro.`);
  }

  return (
    <>
      <ErrorNote error={erro} />
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        {/* taste-skill-ignore: troca de mapa */}<div role="group" aria-label="Qual mapa" className="inline-flex self-start rounded-lg border border-tinta-300 bg-white p-0.5 text-sm font-semibold">
          {ORDEM_MAPAS.map((m) => (
            <button key={m} type="button" aria-pressed={mapa === m} onClick={() => trocarMapa(m)}
                    className={`rounded-md px-3 py-1.5 ${mapa === m ? 'bg-marca-700 text-white' : 'text-tinta-700 hover:text-tinta-900'}`}>
              {MAPAS[m].rotulo}
            </button>
          ))}
        </div>
        <form onSubmit={buscar} role="search" aria-label="Buscar no mapa" className="flex min-w-0 flex-1 gap-2 lg:max-w-xl">
          <label htmlFor="busca-mapa" className="sr-only">Bairro ou rua</label>
          <input id="busca-mapa" list="bairros-mapa" value={busca} onChange={(e) => { setBusca(e.target.value); setBuscaMensagem(''); }}
                 placeholder="Bairro ou rua" autoComplete="off"
                 className="min-w-0 flex-1 rounded-lg border border-tinta-400 bg-white px-3 py-2 text-sm text-tinta-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-700" />
          <datalist id="bairros-mapa">{nomesBairros.map((n) => <option key={n} value={n} />)}</datalist>
          <Button type="submit">Buscar</Button>
        </form>
        <span className="text-sm text-ink-muted lg:ml-auto">
          {loading ? 'Carregando…' : servicos ? resumoServicos(comunicacoes, hoje) : resumoObras(obras, intervencoes)}
        </span>
      </div>
      {buscaMensagem && <p role="status" className="mb-3 text-sm text-baixa">{buscaMensagem}</p>}
      <div id="mapa-destaque-mapa" className="cadex-map-preview relative scroll-mt-4 overflow-hidden rounded-lg border border-line bg-surface shadow-sm" aria-busy={loading}>
        <Link to={servicos ? '/consulta/mapa' : '/consulta/mapa?mapa=obras'} className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm hover:text-action"><PublicIcon name="expand" />Tela cheia</Link>
        <MapaObras obras={obrasNoMapa} comunicacoes={comunicacoesNoMapa} intervencoes={intervencoesNoMapa}
          rotulo={servicos ? 'Mapa dos serviços nas vias de Niterói' : 'Mapa das obras em Niterói'}
          foco={foco} bairro={bairro} servicoFoco={servicoFoco}
          intervencaoFoco={intervencaoSel?.id ?? null}
          // Obra licenciada: a ficha completa (com a licença) abre no mapa em tela cheia, já nela.
          onSelecionar={(codigo) => navigate(`/consulta/mapa?obra=${encodeURIComponent(codigo)}`)}
          onIntervencao={(dados) => { setFoco(null); setIntervencaoSel(dados); }} />
        {intervencaoSel && <FichaIntervencao dados={intervencaoSel} onFechar={() => setIntervencaoSel(null)} />}
      </div>
      <div className="mt-6">
        <RelacaoMapa
          titulo={servicos ? 'Serviços no mapa' : 'Obras no mapa'}
          itens={itens} hoje={hoje} onVer={ver}
          vazio={servicos ? 'Nenhum serviço programado ou emergência no mapa agora.' : 'Nenhuma obra no mapa nos últimos 12 meses.'}
          verTodos={{ href: servicos ? '/consulta/mapa?vista=lista' : '/consulta/mapa?mapa=obras&vista=lista' }} />
      </div>
      {/* Nota de pé, depois da relação: o mapa e o que está nele vêm primeiro. */}
      {servicos && (
        <p className="mt-3 text-xs text-ink-muted">
          Não encontrou a equipe? A emergência é comunicada primeiro ao CISP (153) e pode entrar no CADEX até 72 horas depois do fato.
        </p>
      )}
    </>
  );
}

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * O que está no mapa (como na legenda do mapa completo) e quantos acontecem hoje, sempre com o
 * número: zero também diz algo a quem fiscaliza.
 */
function resumoServicos(comunicacoes: ComunicacaoPublica[], hoje: string): string {
  const programados = comunicacoes.filter((c) => c.tipo === 'programado').length;
  const emergencias = comunicacoes.filter((c) => c.tipo === 'emergencia').length;
  const deHoje = comunicacoes.filter((c) => acontecendoEm(c, hoje)).length;
  return [
    contar(programados, 'serviço programado', 'serviços programados'),
    contar(emergencias, 'emergência', 'emergências'),
    deHoje === 0 ? 'nenhum hoje' : `${deHoje} hoje`,
  ].join(' · ');
}

/** Obras dos últimos 12 meses e, se houver, as da Prefeitura. */
function resumoObras(obras: ObraPublica[], intervencoes: IntervencaoPublica[]): string {
  const semLocal = obrasSemLocalizacao(obras);
  return [
    `${contar(obras.length, 'obra licenciada', 'obras licenciadas')} nos últimos 12 meses${semLocal ? ` (${semLocal} sem localização)` : ''}`,
    intervencoes.length ? contar(intervencoes.length, 'obra da Prefeitura', 'obras da Prefeitura') : '',
  ].filter(Boolean).join(' · ');
}
