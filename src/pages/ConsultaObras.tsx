import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import ConsultaObrasConteudo from './ConsultaObrasConteudo';
const MapaDestaque = lazy(() => import('../components/MapaDestaque'));

export default function ConsultaObras({ tela = 'padrao' }: { tela?: 'padrao' | 'tela-cheia' } = {}) {
  const [params] = useSearchParams();
  if (tela === 'tela-cheia' || params.has('obra')) return <ConsultaObrasConteudo tela={tela} />;
  return (
    <div className="min-h-svh bg-surface-muted">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="cadex-public-home">
        <section aria-labelledby="public-title" className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
          <h1 id="public-title" className="text-2xl font-bold text-ink sm:text-3xl">Obras nas vias de Niterói</h1>
          <p className="mt-2 text-sm text-ink-muted">Obras licenciadas, serviços e ocorrências na cidade.</p>
          <section id="mapa-destaque" aria-label="Mapa em destaque" className="mt-5">
            <Suspense fallback={<div className="h-[55svh] min-h-80 rounded-lg border border-line bg-surface" aria-busy="true" />}><MapaDestaque /></Suspense>
          </section>
          <a href="#obras-autorizadas" className="cadex-section-anchor">Obras e serviços em andamento <span aria-hidden="true">↓</span></a>
        </section>
        <div id="obras-autorizadas"><ConsultaObrasConteudo embutido /></div>
      </main>
      <Rodape />
    </div>
  );
}
