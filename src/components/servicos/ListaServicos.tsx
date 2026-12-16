import { Link } from 'react-router-dom';
import { dataBR } from '../Situacao';
import { linkTexto } from '../ui';
import { PublicIcon } from '../PublicIcon';
import { caixaNome } from '../../lib/caixaNome';
import { ROTULO_COMUNICACAO, type ComunicacaoPublica } from '../../lib/comunicacoesPublicas';

/** Mesmas cores do mapa e da legenda. */
const COR: Record<ComunicacaoPublica['tipo'], string> = { emergencia: '#b3372c', programado: '#eab308' };

function quando(c: ComunicacaoPublica): string {
  if (c.tipo === 'emergencia' && c.ocorrido_em) return `Ocorrida em ${dataBR(c.ocorrido_em.slice(0, 10))}`;
  const ini = dataBR(c.inicio_previsto.slice(0, 10));
  const fim = dataBR(c.fim_previsto.slice(0, 10));
  return ini === fim ? `Em ${ini}` : `De ${ini} a ${fim}`;
}

/**
 * Um grupo da lista (hoje, próximos, encerrados). O cartão é o mesmo do "Agora na cidade" da
 * entrada (bolinha da cor do mapa, local, empresa, "Ver no mapa" cobrindo o cartão), sem placas
 * nem responsável.
 */
export function GrupoServicos({ id, icone, titulo, vazio, itens }: {
  id: string; icone: 'clock' | 'calendar' | 'check'; titulo: string; vazio: string; itens: ComunicacaoPublica[];
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="inline-flex items-center gap-2 font-display text-2xl font-bold tracking-normal text-tinta-900">
        <PublicIcon name={icone} width={22} height={22} className="flex-none text-marca-700" />
        {titulo} <span className="tabular text-base font-semibold text-tinta-500">({itens.length})</span>
      </h2>
      {itens.length === 0 ? (
        <p className="text-sm text-tinta-600">{vazio}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {itens.map((c) => (
            <li key={c.id} className="relative flex flex-col rounded-superficie border border-tinta-200 bg-white p-5 transition-colors hover:border-marca-500 hover:bg-marca-50/40 focus-within:border-marca-500">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-tinta-700">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COR[c.tipo] }} />
                {ROTULO_COMUNICACAO[c.tipo]}{c.tipo_servico ? ` · ${c.tipo_servico}` : ''}
              </span>
              <h3 className="mt-2 flex items-start gap-1.5 font-semibold leading-snug text-tinta-900">
                <PublicIcon name="pin" width={16} height={16} className="mt-0.5 flex-none text-marca-700" />{c.local_servico}
              </h3>
              <p className="mt-1 line-clamp-2 text-sm text-tinta-700">{c.descricao}</p>
              <p className="mt-2 flex items-center gap-1.5 text-sm text-tinta-700">
                <PublicIcon name="company" width={15} height={15} className="flex-none text-tinta-500" />
                <span className="sr-only">Empresa: </span>
                <Link to={`/consulta/empresa/${encodeURIComponent(c.codigo_cadex)}`} className={`${linkTexto} relative z-10`}>{caixaNome(c.razao_social)}</Link>
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 text-sm">
                <span className="tabular inline-flex items-center gap-1.5 text-xs text-tinta-500">
                  <PublicIcon name="calendar" width={14} height={14} className="flex-none" />{quando(c)}
                </span>
                {c.inicio_lat != null && (
                  <Link to={`/consulta/mapa?categoria=${c.tipo === 'emergencia' ? 'emergencia' : 'manutencao'}&ampliar=1`}
                        className={`${linkTexto} inline-flex items-center gap-1.5 font-semibold after:absolute after:inset-0 after:rounded-superficie after:content-['']`}>
                    <PublicIcon name="map" width={15} height={15} />Ver no mapa
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
