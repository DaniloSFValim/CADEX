import { Link } from 'react-router-dom';
import { Button } from './ui';
import { PublicIcon } from './PublicIcon';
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
        ? "cadex-work-sheet cadex-work-sheet-side w-full border-t border-line bg-surface p-4"
        : "cadex-work-sheet absolute inset-x-3 bottom-3 z-10 max-h-[70%] overflow-y-auto rounded-lg border border-line bg-surface p-4 shadow-panel sm:inset-x-auto sm:left-3 sm:w-96 lg:bottom-12 lg:left-[19rem] lg:right-3 lg:w-auto"} /* taste-skill-ignore: faixa flutuante sobre o mapa */
    >
      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: cor }}>
          <span className="h-2 w-2 rounded-full" style={{ background: cor }} aria-hidden />
          {SITUACAO_PUBLICA_LABEL[obra.situacao]}
        </span>
        <Button variant="secondary" onClick={onFechar} aria-label="Fechar ficha da obra" title="Fechar ficha da obra" className="shrink-0 px-2! py-1!">
          <PublicIcon name="close" />
        </Button>
      </div>
      <div className="min-w-0">
        <h3 className="mt-2 font-display text-lg font-bold leading-snug text-tinta-900">
          {t?.logradouro ?? 'Local não informado'}
        </h3>
        {extras > 0 && <p className="text-xs text-tinta-500">e mais {extras} {extras === 1 ? 'trecho' : 'trechos'}</p>}
        <p className="mt-2 text-sm text-tinta-700">{obra.escopo}</p>
      </div>
      <dl className="cadex-work-details mt-4 grid gap-3 border-t border-line pt-4 text-sm">
        {detalhes.map((d) => (
          <div key={d.rotulo} className="min-w-0">
            <dt className="text-xs font-medium text-ink-muted">{d.rotulo}</dt>
            <dd className="mt-1 text-ink">{d.valor}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 border-t border-line pt-3 text-sm font-semibold">
        <Link to={`/licenca/${obra.codigo}`} className="inline-flex flex-wrap items-baseline gap-x-1 text-action underline underline-offset-4">
          Ver licença <span className="font-normal text-tinta-500">nº {obra.numero}</span>
        </Link>
      </div>
    </article>
  );
}
