import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../Aviso';
import { Badge, Card, type Tom } from '../ui';
import {
  CONFORMIDADE_LABEL, GRAVIDADE_LABEL, PRIORIDADE_LABEL, linkFoto, ordenarInconsistencias, ordenarPrioridades,
  TIPO_VISTORIA_LABEL, type Conformidade, type Gravidade, type Prioridade, type VistoriaIa,
} from '../../lib/vistoriaIa';

import { AcoesVistoria } from './AcoesVistoria';

const TOM_CONFORMIDADE: Record<Conformidade, Tom> = { conforme: 'bom', conforme_com_ressalvas: 'alerta', nao_conforme: 'ruim', inconclusivo: 'neutro' };
const TOM_PRIORIDADE: Record<Prioridade, Tom> = { imediata: 'ruim', alta: 'ruim', media: 'alerta', baixa: 'neutro' };
const TOM_GRAVIDADE: Record<Gravidade, Tom> = { alta: 'ruim', media: 'alerta', baixa: 'neutro' };

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Relatório de uma vistoria: fotos, inconsistências e prioridades de ação. */
export function RelatorioVistoria({ vistoria, onAtualizada }: { vistoria: VistoriaIa; onAtualizada: () => void }) {
  const [links, setLinks] = useState<(string | null)[]>([]);
  useEffect(() => {
    let vivo = true;
    void Promise.all(vistoria.fotos.map(linkFoto)).then((l) => { if (vivo) setLinks(l); });
    return () => { vivo = false; };
  }, [vistoria.fotos]);

  const r = vistoria.relatorio;
  return (
    <Card
      title={`${TIPO_VISTORIA_LABEL[vistoria.tipo] ?? 'Vistoria'} · ${dataHora(vistoria.criado_em)}`}
      action={r ? <Badge tom={TOM_CONFORMIDADE[r.conformidade]}>{CONFORMIDADE_LABEL[r.conformidade]}</Badge>
        : vistoria.status === 'falhou' ? <Badge tom="ruim">Falhou</Badge> : <Badge>Em análise</Badge>}
    >
      <article className="cadex-vistoria space-y-5 text-sm">
        <AcoesVistoria vistoria={vistoria} onAtualizada={onAtualizada}/>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt>Empresa</dt><dd>{vistoria.empresa_nome || 'Não informada'}</dd></div>
          <div><dt>Processo SEI / Protocolo</dt><dd>{vistoria.processo_sei || 'Não informado'}</dd></div>
          <div><dt>Gravidade percebida</dt><dd>{vistoria.gravidade}</dd></div>
          <div><dt>GPS</dt><dd>{vistoria.latitude !== null && vistoria.longitude !== null ? `${vistoria.latitude}, ${vistoria.longitude} (±${Math.round(vistoria.precisao_gps ?? 0)} m)` : 'Não capturado'}</dd></div>
        </dl>
        {vistoria.parecer_fiscal && <section><h3 className="font-semibold">Parecer do fiscal</h3><p className="whitespace-pre-wrap">{vistoria.parecer_fiscal}</p></section>}
        {(vistoria.local || vistoria.licenca_id) && (
          <p className="text-tinta-700">
            {vistoria.local && <><span className="font-semibold">Local:</span> {vistoria.local}</>}
            {vistoria.local && vistoria.licenca_id && ' · '}
            {vistoria.licenca_id && <Link to={`/obras/${vistoria.licenca_id}`} className="font-semibold text-marca-700 hover:underline">Ver licença</Link>}
          </p>
        )}
        <section>
          <h3 className="mb-1 font-semibold text-tinta-700">Descrição do fiscal</h3>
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

        {vistoria.status === 'processando' && <Aviso role="status">Análise em andamento. Atualize em alguns segundos.</Aviso>}
        {vistoria.status === 'falhou' && <Aviso tom="erro" titulo="A análise não foi concluída">{vistoria.erro ?? 'Tente enviar novamente.'}</Aviso>}

        {r && (
          <>
            <section>
              <h3 className="mb-1 font-semibold text-tinta-700">Resumo</h3>
              <p className="text-tinta-800">{r.resumo}</p>
            </section>

            <section>
              <h3 className="mb-2 font-semibold text-tinta-700">Prioridades de ação</h3>
              {r.prioridades.length === 0 ? <p className="text-tinta-600">Nenhuma ação sugerida.</p> : (
                <ol className="space-y-2">
                  {ordenarPrioridades(r.prioridades).map((p, i) => (
                    <li key={i} className="rounded-md border border-tinta-100 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tom={TOM_PRIORIDADE[p.prioridade]}>{PRIORIDADE_LABEL[p.prioridade]}</Badge>
                        <span className="font-medium text-tinta-900">{p.acao}</span>
                      </div>
                      <p className="mt-1 text-tinta-600">Prazo sugerido: {p.prazo_sugerido}. {p.justificativa}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section>
              <h3 className="mb-2 font-semibold text-tinta-700">Inconsistências identificadas</h3>
              {r.inconsistencias.length === 0 ? <p className="text-tinta-600">Nenhuma inconsistência identificada.</p> : (
                <ul className="space-y-2">
                  {ordenarInconsistencias(r.inconsistencias).map((c, i) => (
                    <li key={i} className="rounded-md border border-tinta-100 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tom={TOM_GRAVIDADE[c.gravidade]}>Gravidade {GRAVIDADE_LABEL[c.gravidade].toLowerCase()}</Badge>
                        <span className="font-medium text-tinta-900">{c.titulo}</span>
                      </div>
                      <p className="mt-1 text-tinta-700">Evidência: {c.evidencia}</p>
                      <p className="text-tinta-500">Referência: {c.referencia}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {r.limitacoes && (
              <section>
                <h3 className="mb-1 font-semibold text-tinta-700">Limitações da análise</h3>
                <p className="text-tinta-600">{r.limitacoes}</p>
              </section>
            )}
            <p className="text-xs text-tinta-500">
              Relatório gerado por IA{vistoria.modelo ? ` (${vistoria.modelo})` : ''} para apoio ao fiscal. Não é ato oficial e não substitui a verificação em campo.
            </p>
          </>
        )}
      </article>
    </Card>
  );
}
