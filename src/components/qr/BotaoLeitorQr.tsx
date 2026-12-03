import { lazy, Suspense, useCallback, useState } from 'react';
import { Button } from '../ui';
import { PublicIcon } from '../PublicIcon';
const LeitorQr = lazy(() => import('./LeitorQr'));

/** O decodificador e a câmera só entram quando a pessoa abre o leitor. */
export function BotaoLeitorQr({ compacto = true }: { compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const fechar = useCallback(() => setAberto(false), []);
  return <>
    <Button variant="secondary" aria-label="Escanear QR Code" title="Escanear QR Code" className={compacto ? 'h-10 w-10 flex-none p-2!' : 'w-full justify-start!'} onClick={() => setAberto(true)}><PublicIcon name="qr" />{!compacto && 'Escanear QR Code'}</Button>
    {aberto && <Suspense fallback={<span role="status" className="sr-only">Abrindo leitor…</span>}><LeitorQr onFechar={fechar} /></Suspense>}
  </>;
}
