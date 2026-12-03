import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MapaObras from './MapaObras';
import { PublicIcon } from './PublicIcon';
import { Indicadores } from './Indicadores';
import { ErrorNote } from './ui';
import { buscarObrasPublicas, COR_SITUACAO, SITUACOES_NO_MAPA, type ObraPublica } from '../lib/obras';
import { buscarComunicacoesPublicas, filtrarComunicacoes, hojeNiteroi, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, filtrarIntervencoes, type IntervencaoPublica } from '../lib/intervencoesPublicas';

/** Categorias do mapa da entrada: os mesmos rótulos e cores do mapa completo. */
type Categoria = 'todas' | 'licenciadas' | 'emergencia' | 'manutencao' | 'sem_licenca';
const CATEGORIAS: { valor: Categoria; rotulo: string; cor?: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'licenciadas', rotulo: 'Licenciadas', cor: COR_SITUACAO.vigente },
  { valor: 'emergencia', rotulo: 'Emergências', cor: '#b91c1c' },
  { valor: 'manutencao', rotulo: 'Manutenção de rotina', cor: '#eab308' },
  { valor: 'sem_licenca', rotulo: 'Obras públicas sem licença', cor: '#db2777' },
];

/** Resumo público do mapa: indicadores, filtro em pílulas e o mapa. Os controles avançados ficam no mapa completo. */
export default function MapaDestaque() {
  const [obras, setObras] = useState<ObraPublica[]>([]);
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
  const [categoria, setCategoria] = useState<Categoria>('todas');
  const [erro, setErro] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  useEffect(() => {
    let ativo = true;
    Promise.allSettled([buscarObrasPublicas(), buscarComunicacoesPublicas(), buscarIntervencoesPublicas()]).then(([o, c, i]) => {
      if (!ativo) return;
      if (o.status === 'fulfilled') setObras(o.value.filter((x) => SITUACOES_NO_MAPA.includes(x.situacao)));
      if (c.status === 'fulfilled') setComunicacoes(filtrarComunicacoes(c.value, false, hojeNiteroi()));
      if (i.status === 'fulfilled') setIntervencoes(filtrarIntervencoes(i.value, false, hojeNiteroi()).filter((x) => x.categoria === 'publica'));
      const falha = [o, c, i].find((r) => r.status === 'rejected');
      if (falha?.status === 'rejected') setErro(falha.reason);
      setLoading(false);
    });
    return () => { ativo = false; };
  }, []);

  const emergencias = useMemo(() => comunicacoes.filter((c) => c.tipo === 'emergencia'), [comunicacoes]);
  const manutencoes = useMemo(() => comunicacoes.filter((c) => c.tipo === 'programado'), [comunicacoes]);
  const emExecucao = obras.filter((o) => o.situacao === 'vigente').length;

  const obrasNoMapa = categoria === 'todas' || categoria === 'licenciadas' ? obras : [];
  const comunicacoesNoMapa = categoria === 'todas' ? comunicacoes
    : categoria === 'emergencia' ? emergencias
      : categoria === 'manutencao' ? manutencoes : [];
  const intervencoesNoMapa = categoria === 'todas' || categoria === 'sem_licenca' ? intervencoes : [];

  return (
    <>
      <ErrorNote error={erro} />
      <div className="mb-5" aria-busy={loading}>
        <Indicadores itens={[
          { icone: 'works', rotulo: 'Em execução', valor: loading ? '—' : emExecucao, tom: 'alta' },
          { icone: 'alert', rotulo: 'Emergências', valor: loading ? '—' : emergencias.length, tom: 'baixa' },
          { icone: 'clock', rotulo: 'Manutenção de rotina', valor: loading ? '—' : manutencoes.length, tom: 'atencao' },
        ]} />
      </div>
      <div role="group" aria-label="Filtrar o mapa" className="mb-3 flex flex-wrap gap-2">
        {CATEGORIAS.map((c) => {
          const ativa = categoria === c.valor;
          return (
            <button key={c.valor} type="button" aria-pressed={ativa} onClick={() => setCategoria(c.valor)}
                    className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${ativa ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink hover:border-action hover:text-action'}`}>
              {c.cor && <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.cor }} />}
              {c.rotulo}
            </button>
          );
        })}
      </div>
      <p className="mb-3 text-sm text-ink-muted">
        {loading ? 'Carregando intervenções…' : `${obras.length} ${obras.length === 1 ? 'obra licenciada' : 'obras licenciadas'} no mapa`}
      </p>
      <div className="cadex-map-preview relative overflow-hidden rounded-lg border border-line bg-surface shadow-sm" aria-busy={loading}>
        <Link to="/consulta/mapa" className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm hover:text-action"><PublicIcon name="expand" />Tela cheia</Link>
        <MapaObras obras={obrasNoMapa} comunicacoes={comunicacoesNoMapa} intervencoes={intervencoesNoMapa}
          onSelecionar={(codigo) => navigate(`/consulta/mapa?obra=${encodeURIComponent(codigo)}`)}
          onIntervencao={(dados) => navigate(`/consulta/mapa?categoria=${dados.tipo === 'emergencia' ? 'emergencia' : 'sem_licenca'}`)} />
      </div>
    </>
  );
}
