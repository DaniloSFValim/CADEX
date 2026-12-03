import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { PublicIcon } from './PublicIcon';

/**
 * Confirmação de ação em aviso flutuante no canto da tela: não empurra o conteúdo e some sozinha.
 * Mantém `role="status"` para leitores de tela. Avisos de contexto (regras, situação) continuam em `Aviso`.
 */
export function AvisoFlutuante({ mensagem, onFechar, duracao = 8000, tom = 'sucesso' }: {
  mensagem: string | null | undefined; onFechar: () => void; duracao?: number; tom?: 'sucesso' | 'erro';
}) {
  useEffect(() => {
    if (!mensagem) return;
    const t = window.setTimeout(onFechar, duracao);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mensagem, duracao]);
  if (!mensagem || typeof document === 'undefined') return null;
  const cor = tom === 'sucesso' ? 'text-alta' : 'text-baixa';
  return createPortal(
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6">
      <div role="status" className="cadex-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-tinta-200 bg-white p-4 text-sm text-tinta-800 shadow-lg">
        <PublicIcon name={tom === 'sucesso' ? 'check' : 'alert'} className={`mt-0.5 flex-none ${cor}`} />
        <span className="min-w-0 flex-1">{mensagem}</span>
        <button type="button" onClick={onFechar} aria-label="Fechar aviso" className="-m-1 rounded-md p-1 text-tinta-500 hover:bg-tinta-100 hover:text-tinta-800">
          <PublicIcon name="close" width={16} height={16} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
