import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../ui';
import { dataBR } from '../Situacao';
import { buscarConflitos, type Conflito } from '../../lib/licencas';

export function Conflitos({ licencaId }: { licencaId: string }) {
  const [conflitos, setConflitos] = useState<Conflito[]>([]);
  useEffect(() => { buscarConflitos(licencaId).then(setConflitos).catch(() => setConflitos([])); }, [licencaId]);
  if (conflitos.length === 0) return null;
  return (
    <section className="mb-8 rounded-sm border-l-4 border-atencao bg-atencao/6 px-4 py-3" role="status">
      <h2 className="text-sm font-semibold text-tinta-900">
        Atenção: {conflitos.length} obra{conflitos.length > 1 ? 's' : ''} próxima{conflitos.length > 1 ? 's' : ''} (até 15 m)
      </h2>
      <ul className="mt-2 space-y-1.5 text-sm text-tinta-700">
        {conflitos.map((c) => (
          <li key={c.licenca_id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Badge tom={c.tipo === 'recomposicao' ? 'ruim' : 'alerta'}>
              {c.tipo === 'recomposicao' ? 'Via recém-recomposta' : 'Obra vigente'}
            </Badge>
            <Link to={`/obras/${c.licenca_id}`} className="font-medium hover:text-marca-700 hover:underline">
              {c.numero ? `Licença ${c.numero}` : c.processo_sei}
            </Link>
            <span className="text-tinta-500">
              {c.logradouro ? `${c.logradouro} · ` : ''}~{c.distancia_m} m
              {c.executora ? ` · ${c.executora}` : ''}
              {c.ate ? (c.tipo === 'recomposicao' ? ` · garantia até ${dataBR(c.ate)}` : ` · até ${dataBR(c.ate)}`) : ''}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-tinta-500">
        Aviso de coordenação — não impede o deferimento. Confira se a intervenção se justifica no mesmo local e período.
      </p>
    </section>
  );
}

/** QR Code da placa do canteiro (art. 14) e atalho para imprimir. */
/** Validade da licença: 30 dias a partir do início, prorrogável, para qualquer licença. */
