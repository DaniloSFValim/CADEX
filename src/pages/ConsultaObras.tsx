import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import { PublicIcon } from '../components/PublicIcon';
import ConsultaObrasConteudo from './ConsultaObrasConteudo';
const MapaDestaque = lazy(() => import('../components/MapaDestaque'));

const botaoPrimario = 'inline-flex min-h-11 items-center gap-2 rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-on-action shadow-sm transition-colors hover:bg-action-hover';
const botaoSecundario = 'inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink shadow-sm transition-colors hover:border-action hover:text-action';

export default function ConsultaObras({ tela = 'padrao' }: { tela?: 'padrao' | 'tela-cheia' } = {}) {
  const [params] = useSearchParams();
  if (tela === 'tela-cheia' || params.has('obra')) return <ConsultaObrasConteudo tela={tela} />;
  return (
    <div className="min-h-svh bg-surface-muted">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="cadex-public-home">
        <section aria-labelledby="public-title" className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
          <p className="inline-flex items-center gap-2 rounded-full bg-action-soft px-3 py-1 text-xs font-semibold text-action">
            <PublicIcon name="check" width={14} height={14} />CADEX · Prefeitura de Niterói
          </p>
          <h1 id="public-title" className="mt-4 max-w-3xl font-display text-3xl font-bold leading-tight text-ink sm:text-5xl text-balance">
            Obras nas vias de <span className="text-action">Niterói</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base text-ink-muted sm:text-lg">
            Acompanhe obras licenciadas, manutenções de rotina e emergências nas vias públicas do município.
          </p>
          <nav aria-label="Atalhos da consulta pública" className="mt-6 flex flex-wrap gap-3">
            <Link to="/consulta/mapa" className={botaoPrimario}><PublicIcon name="map" />Ver mapa ao vivo</Link>
            <a href="#obras-autorizadas" className={botaoSecundario}><PublicIcon name="works" />Obras licenciadas</a>
            <Link to="/consulta" className={botaoSecundario}><PublicIcon name="company" />Empresas registradas</Link>
          </nav>
          <section id="mapa-destaque" aria-label="Mapa em destaque" className="mt-8">
            <Suspense fallback={<div className="h-[55svh] min-h-80 rounded-lg border border-line bg-surface" aria-busy="true" />}><MapaDestaque /></Suspense>
          </section>
        </section>
        <div id="obras-autorizadas" className="scroll-mt-4"><ConsultaObrasConteudo embutido /></div>
      </main>
      <Rodape />
    </div>
  );
}
