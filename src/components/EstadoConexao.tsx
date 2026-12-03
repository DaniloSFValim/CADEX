import { useEffect, useState } from 'react';
import { PublicIcon } from './PublicIcon';

/** Mesmo uma tela já aberta perde validade operacional ao cair a conexão. */
export function EstadoConexao() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const atualizar = () => setOnline(navigator.onLine);
    atualizar();
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', atualizar);
    return () => { window.removeEventListener('online', atualizar); window.removeEventListener('offline', atualizar); };
  }, []);
  if (online) return null;
  return <div role="alert" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-atencao px-4 py-3 text-sm font-semibold text-tinta-900"><PublicIcon name="alert" className="flex-none" />Sem conexão. A situação atual de licenças e empresas só pode ser confirmada com internet.</div>;
}
