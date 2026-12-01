import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { COR_SITUACAO, SITUACAO_PUBLICA_LABEL, type ObraPublica } from '../lib/obras';

export type DetalheObra = { rotulo: string; valor: string };

/**
 * Ficha da obra selecionada, sobre o mapa: é aqui que ficam os detalhes (executora, contratante,
 * período, tipo, localização). A lista ao lado mostra só endereço, número e situação.
 */
export default function FichaObra({ obra, onFechar, detalhes, lateral = false }: {
  obra: ObraPublica; onFechar: () => void; detalhes: DetalheObra[]; lateral?: boolean;
}) {
  const cor = COR_SITUACAO[obra.situacao];
  const t = obra.trechos[0];
  const extras = obra.trechos.length - 1;
  return (
    <article
      aria-label="Ficha da obra selecionada"
      className={lateral
        ? "w-full border-t border-tinta-200 bg-white p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] lg:items-start lg:gap-x-6"
        : "absolute inset-x-3 bottom-3 z-10 rounded-xl border border-tinta-200 bg-white p-4 shadow-lg sm:inset-x-auto sm:left-3 sm:w-96 lg:bottom-12 lg:left-[19rem] lg:right-3 lg:w-auto lg:p-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] lg:items-start lg:gap-x-6"} /* taste-skill-ignore: faixa flutuante sobre o mapa */
    >
      <div className="flex items-start justify-between gap-3 lg:col-span-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: cor }}>
          <span className="h-2 w-2 rounded-full" style={{ background: cor }} aria-hidden />
          {SITUACAO_PUBLICA_LABEL[obra.situacao]}
        </span>
        <button type="button" onClick={onFechar} className="text-sm font-semibold text-tinta-500 hover:text-tinta-900">
          Fechar
        </button>
      </div>
      <div className="min-w-0">
        <h3 className="mt-2 font-display text-lg font-bold leading-snug text-tinta-900">
          {t?.logradouro ?? 'Local não informado'}
        </h3>
        {extras > 0 && <p className="text-xs text-tinta-500">e mais {extras} {extras === 1 ? 'trecho' : 'trechos'}</p>}
        <p className="mt-1 line-clamp-2 text-sm text-tinta-700">{obra.escopo}</p>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm lg:mt-0">
        {detalhes.map((d) => (
          <Fragment key={d.rotulo}>
            <dt className="text-tinta-500">{d.rotulo}</dt>
            <dd className="min-w-0 text-tinta-800">{d.valor}</dd>
          </Fragment>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-sm font-semibold lg:mt-0 lg:self-center">
        <Link to={`/licenca/${obra.codigo}`} className="text-marca-600 hover:underline">
          Ver licença <span className="font-normal text-tinta-500">nº {obra.numero}</span>
        </Link>
      </div>
    </article>
  );
}
