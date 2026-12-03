import type { ReactNode } from 'react';
import { PublicIcon } from './PublicIcon';

export type TomAviso = 'info' | 'atencao' | 'erro' | 'sucesso';

const ESTILO: Record<TomAviso, { caixa: string; icone: 'info' | 'alert' | 'check' }> = {
  info: { caixa: 'border-marca-500/25 bg-marca-50 text-marca-900', icone: 'info' },
  atencao: { caixa: 'border-atencao/30 bg-atencao/10 text-tinta-900', icone: 'alert' },
  erro: { caixa: 'border-baixa/30 bg-baixa/10 text-tinta-900', icone: 'alert' },
  sucesso: { caixa: 'border-alta/30 bg-alta/10 text-tinta-900', icone: 'check' },
};
const COR_ICONE: Record<TomAviso, string> = { info: 'text-marca-700', atencao: 'text-atencao', erro: 'text-baixa', sucesso: 'text-alta' };

/** Aviso único do sistema: ícone, título opcional e texto, em cor suave conforme o tom. */
export function Aviso({ tom = 'info', titulo, children, role }: { tom?: TomAviso; titulo?: ReactNode; children?: ReactNode; role?: 'status' | 'alert' | 'note' }) {
  const e = ESTILO[tom];
  return (
    <div role={role} className={`flex items-start gap-3 rounded-lg border p-4 text-sm ${e.caixa}`}>
      <PublicIcon name={e.icone} className={`mt-0.5 flex-none ${COR_ICONE[tom]}`} />
      <div className="min-w-0">
        {titulo && <p className="font-semibold">{titulo}</p>}
        {children && <div className={titulo ? 'mt-0.5 text-tinta-700' : ''}>{children}</div>}
      </div>
    </div>
  );
}
