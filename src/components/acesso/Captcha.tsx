import { useEffect, useRef, useState } from 'react';
import { Aviso } from '../Aviso';

/**
 * Verificação contra robôs do pedido público de acesso (Cloudflare Turnstile). O token vale uma vez e
 * é conferido pela Edge Function pedido-acesso; para pedir outro, o componente é montado de novo
 * (troque a `key`). Sem a chave do site configurada, o pedido fica indisponível: não há fallback
 * sem verificação.
 */
interface Turnstile {
  render(el: HTMLElement, opcoes: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global {
  interface Window { turnstile?: Turnstile }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let carregando: Promise<Turnstile> | null = null;

function carregarTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  carregando ??= new Promise<Turnstile>((ok, falha) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? ok(window.turnstile) : falha(new Error('verificação indisponível')));
    s.onerror = () => { carregando = null; falha(new Error('verificação indisponível')); };
    document.head.appendChild(s);
  });
  return carregando;
}

export const CHAVE_CAPTCHA = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '';

export function Captcha({ onToken }: { onToken: (token: string | null) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const aoToken = useRef(onToken);
  aoToken.current = onToken;
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (!CHAVE_CAPTCHA || !caixa.current) return;
    let id: string | null = null;
    let vivo = true;
    carregarTurnstile().then((t) => {
      if (!vivo || !caixa.current) return;
      id = t.render(caixa.current, {
        sitekey: CHAVE_CAPTCHA,
        action: 'pedido-acesso',
        language: 'pt-br',
        theme: 'light',
        size: 'flexible',
        callback: (token: string) => { setFalhou(false); aoToken.current(token); },
        'expired-callback': () => aoToken.current(null),
        'error-callback': () => { setFalhou(true); aoToken.current(null); },
      });
    }).catch(() => { if (vivo) setFalhou(true); });
    return () => {
      vivo = false;
      aoToken.current(null);
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, []);

  if (!CHAVE_CAPTCHA) {
    return (
      <Aviso tom="atencao" titulo="Pedido indisponível">
        A verificação contra robôs não está configurada. Fale com a SECONSER para pedir o acesso.
      </Aviso>
    );
  }
  return (
    <div role="group" aria-label="Verificação contra robôs">
      <p className="mb-1.5 text-sm font-medium text-tinta-800">Verificação contra robôs</p>
      <div ref={caixa} className="min-h-[65px]" />
      {falhou && (
        <p className="mt-1.5 text-sm text-baixa">
          A verificação não carregou. Confira a conexão e recarregue a página.
        </p>
      )}
    </div>
  );
}
