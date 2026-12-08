import type { ReactNode } from 'react';

export interface Indicador { rotulo: string; valor: ReactNode; tom?: 'alta' | 'atencao' | 'baixa' }

const TOM_VALOR = { alta: 'text-alta', atencao: 'text-atencao', baixa: 'text-baixa' } as const;

/**
 * Indicadores compactos, sem ícone: o número em destaque e o rótulo abaixo. Duas colunas
 * já no celular; com número ímpar de itens, o último ocupa a linha inteira em vez de
 * sobrar sozinho. No DOM o rótulo (`dt`) vem antes do número (`dd`), como pede a lista de
 * definições: leitor de tela ouve "Empresas registradas, 42"; a inversão é só visual.
 */
export function Indicadores({ itens, colunas = 3 }: { itens: Indicador[]; colunas?: 3 | 4 }) {
  return (
    <dl className={`grid grid-cols-2 gap-3 ${colunas === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {itens.map((k) => (
        <div key={k.rotulo} className="flex flex-col-reverse justify-end gap-0.5 rounded-lg border border-tinta-200 bg-white px-3.5 py-3 shadow-sm max-sm:last:odd:col-span-2 sm:px-4">
          <dt className="text-xs leading-snug text-tinta-500 text-pretty">{k.rotulo}</dt>
          <dd className={`tabular text-2xl font-bold leading-tight ${k.tom ? TOM_VALOR[k.tom] : 'text-tinta-900'}`}>{k.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
