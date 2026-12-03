import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import ConsultaObrasConteudo from './ConsultaObrasConteudo';

const MapaDestaque = lazy(() => import('../components/MapaDestaque'));

/** Map-first entry; the existing detailed consultation remains intact below it. */
export default function ConsultaObras({ tela = 'padrao' }: { tela?: 'padrao' | 'tela-cheia' } = {}) {
  const [params] = useSearchParams();
  if (tela === 'tela-cheia' || params.has('obra')) return <ConsultaObrasConteudo tela={tela} />;
  return (
    <div className="min-h-svh bg-surface-muted">
      <Cabecalho />
      <section aria-label="Visão geral das intervenções" className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">Obras nas vias de Niterói</h1>
        <p className="mt-2 text-sm text-ink-muted">Acompanhe as intervenções e consulte quem executa os serviços na cidade.</p>
        <nav aria-label="Atalhos da consulta" className="my-5 flex flex-wrap gap-3 text-sm">
          <a href="#mapa-destaque" className="cadex-access">Ver mapa</a>
          <a href="#obras-autorizadas" className="inline-flex min-h-11 items-center rounded-md border border-line bg-surface px-4 font-semibold text-action">Obras e serviços</a>
          <Link to="/consulta" className="inline-flex min-h-11 items-center rounded-md border border-line bg-surface px-4 font-semibold text-action">Empresas executoras</Link>
        </nav>
        <section id="mapa-destaque" aria-label="Mapa em destaque">
          <Suspense fallback={<div className="h-[55svh] min-h-80 rounded-lg border border-line bg-surface" aria-busy="true" />}><MapaDestaque /></Suspense>
        </section>
      </section>
      <div id="obras-autorizadas" className="cadex-public-details"><ConsultaObrasConteudo /></div>
      <Rodape />
    </div>
  );
}
