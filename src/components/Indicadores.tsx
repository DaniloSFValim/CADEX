import type { ComponentProps, ReactNode } from 'react';
import { PublicIcon } from './PublicIcon';

type Icone = ComponentProps<typeof PublicIcon>['name'];
export interface Indicador { rotulo: string; valor: ReactNode; icone: Icone; tom?: 'alta' | 'atencao' | 'baixa' }

const TOM_ICONE = { alta: 'bg-alta/10 text-alta', atencao: 'bg-atencao/10 text-atencao', baixa: 'bg-baixa/10 text-baixa' } as const;

/** Indicadores em cartões com ícone: o mesmo padrão da consulta de empresas, do portal e da ficha. */
export function Indicadores({ itens, colunas = 3 }: { itens: Indicador[]; colunas?: 3 | 4 }) {
  return (
    <dl className={`grid gap-3 ${colunas === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {itens.map((k) => (
        <div key={k.rotulo} className="grid grid-cols-[2.5rem_1fr] items-center gap-x-3 rounded-lg border border-tinta-200 bg-white p-4 shadow-sm">
          <dt className="contents">
            <span className={`row-span-2 grid h-10 w-10 place-items-center rounded-md ${k.tom ? TOM_ICONE[k.tom] : 'bg-marca-50 text-marca-700'}`}><PublicIcon name={k.icone} /></span>
            <span className="col-start-2 text-xs font-medium text-tinta-500">{k.rotulo}</span>
          </dt>
          <dd className="tabular col-start-2 text-2xl font-bold text-tinta-900">{k.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
