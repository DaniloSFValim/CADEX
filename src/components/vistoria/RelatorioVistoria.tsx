import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card } from '../ui';
import { linkFoto, TIPO_VISTORIA_LABEL, type VistoriaIa } from '../../lib/vistoriaIa';

import { AcoesVistoria } from './AcoesVistoria';

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Relatório fotográfico de uma vistoria: identificação, fatos e fotos legendadas. */
export function RelatorioVistoria({ vistoria, onAtualizada }: { vistoria: VistoriaIa; onAtualizada: () => void }) {
  const [links, setLinks] = useState<(string | null)[]>([]);
  useEffect(() => {
    let vivo = true;
    void Promise.all(vistoria.fotos.map(linkFoto)).then((l) => { if (vivo) setLinks(l); });
    return () => { vivo = false; };
  }, [vistoria.fotos]);

  return (
    <Card
      title={`${TIPO_VISTORIA_LABEL[vistoria.tipo] ?? 'Vistoria'} · ${dataHora(vistoria.criado_em)}`}
      action={vistoria.numero !== null ? <Badge>RVC nº {vistoria.numero}</Badge> : undefined}
    >
      <article className="cadex-vistoria space-y-5 text-sm">
        <AcoesVistoria vistoria={vistoria} onAtualizada={onAtualizada}/>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt>Empresa</dt><dd>{vistoria.empresa_nome || 'Não informada'}</dd></div>
          <div><dt>Processo SEI / Protocolo</dt><dd>{vistoria.processo_sei || 'Não informado'}</dd></div>
          <div><dt>Gravidade percebida</dt><dd>{vistoria.gravidade}</dd></div>
          <div><dt>GPS</dt><dd>{vistoria.latitude !== null && vistoria.longitude !== null ? `${vistoria.latitude}, ${vistoria.longitude} (±${Math.round(vistoria.precisao_gps ?? 0)} m)` : 'Não capturado'}</dd></div>
        </dl>
        {(vistoria.local || vistoria.licenca_id) && (
          <p className="text-tinta-700">
            {vistoria.local && <><span className="font-semibold">Local:</span> {vistoria.local}</>}
            {vistoria.local && vistoria.licenca_id && ' · '}
            {vistoria.licenca_id && <Link to={`/obras/${vistoria.licenca_id}`} className="font-semibold text-marca-700 hover:underline">Ver licença</Link>}
          </p>
        )}
        <section>
          <h3 className="mb-1 font-semibold text-tinta-700">Fatos verificados</h3>
          <p className="whitespace-pre-wrap text-tinta-800">{vistoria.descricao}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {vistoria.fotos.map((f, i) => { const link = links[i]; return (
              <li key={f} className="w-24">
                {link
                  ? <a href={link} target="_blank" rel="noreferrer"><img src={link} alt={vistoria.legendas[i] || `Foto ${i + 1}`} className="h-24 w-24 rounded-md object-cover ring-1 ring-tinta-200" /></a>
                  : <span className="grid h-24 w-24 place-items-center rounded-md bg-tinta-100 text-xs text-tinta-500">Foto {i + 1}</span>}
                <p className="mt-1 text-xs text-tinta-600">{i + 1}. {vistoria.legendas[i] || 'Sem legenda'}</p>
              </li>
            ); })}
          </ul>
        </section>

      </article>
    </Card>
  );
}
