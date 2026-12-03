import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MapaObras from './MapaObras';
import { PublicIcon } from './PublicIcon';
import { ErrorNote } from './ui';
import { buscarObrasPublicas, SITUACOES_NO_MAPA, type ObraPublica } from '../lib/obras';
import { buscarComunicacoesPublicas, filtrarComunicacoes, hojeNiteroi, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, filtrarIntervencoes, type IntervencaoPublica } from '../lib/intervencoesPublicas';

/** Public-only map summary; all advanced controls stay in the existing full map. */
export default function MapaDestaque() {
  const [obras, setObras] = useState<ObraPublica[]>([]);
  const [comunicacoes, setComunicacoes] = useState<ComunicacaoPublica[]>([]);
  const [intervencoes, setIntervencoes] = useState<IntervencaoPublica[]>([]);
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
  return (
    <>
      <ErrorNote error={erro} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-ink-muted">{loading ? 'Carregando intervenções…' : `${obras.length} ${obras.length === 1 ? 'obra licenciada' : 'obras licenciadas'} no mapa`}</span>
        <Link to="/consulta/mapa" className="inline-flex items-center gap-2 font-semibold text-action underline underline-offset-4"><PublicIcon name="arrow" />Abrir mapa completo</Link>
      </div>
      <div className="cadex-map-preview overflow-hidden rounded-lg border border-line bg-surface" aria-busy={loading}>
        <MapaObras obras={obras} comunicacoes={comunicacoes} intervencoes={intervencoes}
          onSelecionar={(codigo) => navigate(`/consulta/mapa?obra=${encodeURIComponent(codigo)}`)}
          onIntervencao={(dados) => navigate(`/consulta/mapa?categoria=${dados.tipo === 'emergencia' ? 'emergencia' : 'sem_licenca'}`)} />
      </div>
    </>
  );
}
