import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MapaObras from './MapaObras';
import { PublicIcon } from './PublicIcon';
import { ErrorNote } from './ui';
import { buscarObrasPublicas, obraNoPeriodo, obrasSemLocalizacao, PERIODO_PADRAO, SITUACOES_NO_MAPA, type ObraPublica } from '../lib/obras';
import { acontecendoEm, buscarComunicacoesPublicas, hojeNiteroi, naJanela, type ComunicacaoPublica } from '../lib/comunicacoesPublicas';
import { buscarIntervencoesPublicas, filtrarIntervencoes, type IntervencaoPublica } from '../lib/intervencoesPublicas';
import { MAPAS, ORDEM_MAPAS, type MapaPublico } from '../lib/camadasPublicas';

/**
 * Mapa-resumo da entrada pública, com a mesma troca do mapa completo: serviços nas vias (padrão:
 * serviços programados e emergências na mesma janela do mapa completo, para os dois mostrarem o
 * mesmo) ou obras (últimos 12 meses, como o mapa completo abre, e as da Prefeitura). Os controles
 * avançados ficam no mapa completo.
 */
export default function MapaDestaque() {
  const [mapa, setMapa] = useState<MapaPublico>('servicos');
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
      if (o.status === 'fulfilled') setObras(o.value.filter((x) => SITUACOES_NO_MAPA.includes(x.situacao) && obraNoPeriodo(x, PERIODO_PADRAO, hojeNiteroi())));
      if (c.status === 'fulfilled') setComunicacoes(c.value.filter((x) => naJanela(x, hojeNiteroi())));
      if (i.status === 'fulfilled') setIntervencoes(filtrarIntervencoes(i.value, false, hojeNiteroi()).filter((x) => x.categoria === 'publica'));
      const falha = [o, c, i].find((r) => r.status === 'rejected');
      if (falha?.status === 'rejected') setErro(falha.reason);
      setLoading(false);
    });
    return () => { ativo = false; };
  }, []);
  const servicos = mapa === 'servicos';
  // Serviços num mapa, obras no outro.
  const obrasNoMapa = servicos ? [] : obras;
  const comunicacoesNoMapa = servicos ? comunicacoes : [];
  const intervencoesNoMapa = servicos ? [] : intervencoes;
  return (
    <>
      <ErrorNote error={erro} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        {/* taste-skill-ignore: troca de mapa */}<div role="group" aria-label="Qual mapa" className="inline-flex rounded-lg border border-tinta-300 bg-white p-0.5 font-semibold">
          {ORDEM_MAPAS.map((m) => (
            <button key={m} type="button" aria-pressed={mapa === m} onClick={() => setMapa(m)}
                    className={`rounded-md px-3 py-1.5 ${mapa === m ? 'bg-marca-700 text-white' : 'text-tinta-700 hover:text-tinta-900'}`}>
              {MAPAS[m].rotulo}
            </button>
          ))}
        </div>
        <span className="text-ink-muted">
          {loading ? 'Carregando…' : servicos ? resumoServicos(comunicacoes) : resumoObras(obras, intervencoes)}
        </span>
      </div>
      <div className="cadex-map-preview relative overflow-hidden rounded-lg border border-line bg-surface shadow-sm" aria-busy={loading}>
        <Link to={servicos ? '/consulta/mapa' : '/consulta/mapa?mapa=obras'} className="absolute left-3 top-3 z-10 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm hover:text-action"><PublicIcon name="expand" />Tela cheia</Link>
        <MapaObras obras={obrasNoMapa} comunicacoes={comunicacoesNoMapa} intervencoes={intervencoesNoMapa}
          rotulo={servicos ? 'Mapa dos serviços nas vias de Niterói' : 'Mapa das obras em Niterói'}
          onSelecionar={(codigo) => navigate(`/consulta/mapa?obra=${encodeURIComponent(codigo)}`)}
          onIntervencao={(dados) => navigate(`/consulta/mapa?categoria=${dados.tipo === 'emergencia' ? 'emergencia' : dados.tipo === 'programado' ? 'programado' : 'sem_licenca'}`)} />
      </div>
      {servicos && (
        <p className="mt-2 text-xs text-ink-muted">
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
function resumoServicos(comunicacoes: ComunicacaoPublica[]): string {
  const programados = comunicacoes.filter((c) => c.tipo === 'programado').length;
  const emergencias = comunicacoes.filter((c) => c.tipo === 'emergencia').length;
  const hoje = comunicacoes.filter((c) => acontecendoEm(c, hojeNiteroi())).length;
  return [
    contar(programados, 'serviço programado', 'serviços programados'),
    contar(emergencias, 'emergência', 'emergências'),
    hoje === 0 ? 'nenhum hoje' : `${hoje} hoje`,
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
