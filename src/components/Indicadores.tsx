import type { ReactNode } from 'react';

export interface Indicador { rotulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: 'alta' | 'atencao' | 'baixa' }

const TOM_VALOR = { alta: 'text-alta', atencao: 'text-atencao', baixa: 'text-baixa' } as const;
const GRADE = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' } as const;

/**
 * Indicadores compactos, sem ícone: o número em destaque, o rótulo abaixo e, se houver, o
 * detalhe por último. Duas colunas já no celular; com número ímpar de itens, o último ocupa a
 * linha inteira em vez de sobrar sozinho. No DOM vêm rótulo (`dt`), número (`dd`) e detalhe
 * (`dd`), como pede a lista de definições: leitor de tela ouve "Aptas, 4, podem atuar". A ordem
 * na tela é só visual: `flex-col-reverse` põe o número em cima e `order-first` mantém o detalhe
 * embaixo. `plano` tira o cartão, para indicadores que já estão dentro de um `Card`.
 */
export function Indicadores({ itens, colunas = 3, plano = false }: { itens: Indicador[]; colunas?: 2 | 3 | 4; plano?: boolean }) {
  return (
    <dl className={`grid grid-cols-2 ${plano ? 'gap-x-8 gap-y-5' : 'gap-3'} ${GRADE[colunas]}`}>
      {itens.map((k) => (
        <div key={k.rotulo} className={`flex flex-col-reverse justify-end gap-0.5 max-sm:last:odd:col-span-2 ${plano ? '' : 'rounded-lg border border-tinta-200 bg-white px-3.5 py-3 shadow-sm sm:px-4'}`}>
          <dt className="text-xs leading-snug text-tinta-500 text-pretty">{k.rotulo}</dt>
          <dd className={`tabular text-2xl font-bold leading-tight ${k.tom ? TOM_VALOR[k.tom] : 'text-tinta-900'}`}>{k.valor}</dd>
          {k.detalhe ? <dd className="order-first text-xs leading-snug text-tinta-400 text-pretty">{k.detalhe}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
