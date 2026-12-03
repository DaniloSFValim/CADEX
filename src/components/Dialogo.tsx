import { useEffect, useRef, type ReactNode } from 'react';
import { PublicIcon } from './PublicIcon';

/**
 * Janela focada (modal) com o `<dialog>` nativo: prende o foco, fecha com Esc ou clique fora
 * e devolve o foco a quem abriu. Entrada suave com fundo escurecido e desfocado.
 */
export function Dialogo({ aberto, onFechar, titulo, descricao, children, largura = 'max-w-3xl' }: {
  aberto: boolean; onFechar: () => void; titulo: ReactNode; descricao?: ReactNode; children: ReactNode; largura?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal?.();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  if (!aberto) return null;
  return (
    <dialog ref={ref} aria-label={typeof titulo === 'string' ? titulo : undefined}
            onCancel={(e) => { e.preventDefault(); onFechar(); }}
            onClick={(e) => { if (e.target === ref.current) onFechar(); }}
            className={`cadex-dialogo m-auto max-h-[92svh] w-[calc(100%-2rem)] ${largura} overflow-hidden rounded-xl border border-tinta-200 bg-white p-0 text-tinta-900 shadow-2xl`}>
      <div className="flex max-h-[92svh] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-tinta-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold">{titulo}</h2>
            {descricao && <p className="mt-0.5 text-sm text-tinta-500">{descricao}</p>}
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar janela" className="rounded-md p-1.5 text-tinta-500 hover:bg-tinta-100 hover:text-tinta-800">
            <PublicIcon name="close" />
          </button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}
