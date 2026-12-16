import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MapaObras from './MapaObras';
import { PublicIcon } from './PublicIcon';
import { ErrorNote } from './ui';
import { buscarObrasPublicas, obraNoPeriodo, obrasSemLocalizacao, PERIODO_PADRAO, SITUACOES_NO_MAPA, type ObraPublica } from '../lib/obras';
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
      // Como o mapa completo ao abrir: obras licenciadas dos últimos 12 meses.
      if (o.status === 'fulfilled') setObras(o.value.filter((x) => SITUACOES_NO_MAPA.includes(x.situacao) && obraNoPeriodo(x, PERIODO_PADRAO, hojeNiteroi())));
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
        <span className="text-ink-muted">{loading ? 'Carregando intervenções…' : resumo(obras, comunicacoes, intervencoes)}</span>
      </div>
      <div className="cadex-map-preview relative overflow-hidden rounded-lg border border-line bg-surface shadow-sm" aria-busy={loading}>
        <Link to="/consulta/mapa" className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm hover:text-action"><PublicIcon name="expand" />Tela cheia</Link>
        <MapaObras obras={obras} comunicacoes={comunicacoes} intervencoes={intervencoes}
          onSelecionar={(codigo) => navigate(`/consulta/mapa?obra=${encodeURIComponent(codigo)}`)}
          onIntervencao={(dados) => navigate(`/consulta/mapa?categoria=${dados.tipo === 'emergencia' ? 'emergencia' : 'sem_licenca'}`)} />
      </div>
    </>
  );
}

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que o mapa mostra, camada a camada: obras dos últimos 12 meses e, se houver, serviços e obras sem licença. */
function resumo(obras: ObraPublica[], comunicacoes: ComunicacaoPublica[], intervencoes: IntervencaoPublica[]): string {
  const semLocal = obrasSemLocalizacao(obras);
  const programados = comunicacoes.filter((c) => c.tipo === 'programado').length;
  const emergencias = comunicacoes.filter((c) => c.tipo === 'emergencia').length;
  return [
    `${contar(obras.length, 'obra licenciada', 'obras licenciadas')} nos últimos 12 meses${semLocal ? ` (${semLocal} sem localização)` : ''}`,
    programados ? contar(programados, 'serviço programado', 'serviços programados') : '',
    emergencias ? contar(emergencias, 'emergência', 'emergências') : '',
    intervencoes.length ? contar(intervencoes.length, 'obra pública sem licença', 'obras públicas sem licença') : '',
  ].filter(Boolean).join(' · ');
}
