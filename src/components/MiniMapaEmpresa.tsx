import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ObraPublica } from '../lib/obras';

const MapaObras = lazy(() => import('./MapaObras'));

/** Mini-mapa das obras ativas de uma empresa. O mapa só carrega quando a caixa aparece na tela. */
export default function MiniMapaEmpresa({ obras }: { obras: ObraPublica[] }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setVisivel(true); return; }
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisivel(true); obs.disconnect(); } }, { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div ref={caixa} className="cadex-map-mini h-72 bg-tinta-50">
      {visivel && (
        <Suspense fallback={<div className="h-72 motion-safe:animate-pulse bg-tinta-100" />}>
          <MapaObras obras={obras} onSelecionar={(codigo) => navigate(`/licenca/${codigo}`)} />
        </Suspense>
      )}
    </div>
  );
}
