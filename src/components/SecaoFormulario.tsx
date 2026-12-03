import type { ComponentProps, ReactNode } from 'react';
import { PublicIcon } from './PublicIcon';

/** Seção da área restrita em cartão: ícone, título e descrição no topo, conteúdo abaixo. */
export function SecaoFormulario({ id, icone, titulo, descricao, acoes, children }: {
  id?: string; icone: ComponentProps<typeof PublicIcon>['name']; titulo: string; descricao?: ReactNode; acoes?: ReactNode; children: ReactNode;
}) {
  return (
    <section id={id} aria-label={titulo} className="scroll-mt-20 rounded-lg border border-tinta-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-tinta-100 px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-md bg-marca-50 text-marca-700"><PublicIcon name={icone} /></span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-tinta-900">{titulo}</h2>
            {descricao && <p className="mt-0.5 text-sm text-tinta-500">{descricao}</p>}
          </div>
        </div>
        {acoes}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}
