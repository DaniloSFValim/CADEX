import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cabecalho } from '../components/Cabecalho';
import { Rodape } from '../components/Rodape';
import ConsultaObrasConteudo from './ConsultaObrasConteudo';
import BannerAvisos from '../components/BannerAvisos';
import { RegistroCadex } from '../components/obras/RegistroCadex';
const MapaDestaque = lazy(() => import('../components/MapaDestaque'));

/**
 * Entrada pública: um mapa com a relação do que ele mostra logo abaixo, e o tamanho do cadastro no pé.
 * Tudo o que é mais avançado (legenda-filtro, período, lista completa, dados abertos) fica no mapa em tela cheia.
 */
export default function ConsultaObras({ tela = 'padrao' }: { tela?: 'padrao' | 'tela-cheia' } = {}) {
  const [params] = useSearchParams();
  if (tela === 'tela-cheia' || params.has('obra')) return <ConsultaObrasConteudo />;
  return (
    <div className="min-h-svh bg-surface-muted">
      <Cabecalho />
      <main id="conteudo" tabIndex={-1} className="cadex-public-home">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
          <BannerAvisos />
          <h1 id="public-title" className="text-2xl font-bold text-ink sm:text-3xl">Serviços e obras nas vias de Niterói</h1>
          <p className="mt-2 text-sm text-ink-muted">Quem está trabalhando nas vias da cidade: serviços das empresas, emergências e obras.</p>
          <section id="mapa-destaque" aria-labelledby="public-title" className="mt-5">
            <Suspense fallback={<div className="h-[55svh] min-h-80 rounded-lg border border-line bg-surface" aria-busy="true" />}><MapaDestaque /></Suspense>
          </section>
          <RegistroCadex />
        </div>
      </main>
      <Rodape />
    </div>
  );
}
