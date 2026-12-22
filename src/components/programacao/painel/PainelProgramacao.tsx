import { useEffect, useMemo, useState } from 'react';
import { Indicadores } from '../../Indicadores';
import { SecaoFormulario } from '../../SecaoFormulario';
import { dataBR } from '../../Situacao';
import { Badge, Empty, ErrorNote, Field, Spinner, inputClass, tabela } from '../../ui';
import { hojeISO } from '../../../lib/empresas';
import {
  ORIGEM_LABEL, diasVencida, listarConfirmacoesVencidas, listarServicosDaSemana, origemServico, pendente, semanasDoPainel,
  type ServicoPainel,
} from '../../../lib/painelProgramacao';
import { EXECUCAO_LABEL, TOM_EXECUCAO, confirmarAte, type Execucao } from '../../../lib/programacao';

/** Abaixo de `md` a tabela vira lista de cartões (cabeçalho oculto, rótulo junto do número), sem lista duplicada. */
const movel = {
  tabela: `${tabela.tabela} max-md:block`,
  cabeca: `${tabela.cabeca} max-md:hidden`,
  corpo: 'max-md:block',
  linha: `${tabela.linha} max-md:block max-md:py-3`,
  td: `${tabela.td} max-md:block max-md:px-0 max-md:py-0.5 max-md:text-left!`,
};
const RotuloMovel = ({ children }: { children: string }) => <span className="text-tinta-500 md:hidden">{children}: </span>;
const periodo = (de: string, ate: string) => (de === ate ? dataBR(de) : `${dataBR(de)} a ${dataBR(ate)}`);

function PilulaExecucao({ execucao }: { execucao: Execucao }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${TOM_EXECUCAO[execucao]}`}>{EXECUCAO_LABEL[execucao]}</span>;
}

/**
 * Painel dos serviços das empresas (SECONSER e CISP): os serviços e emergências registrados para a
 * semana escolhida e as confirmações de execução vencidas (de qualquer semana). Só leitura: quem
 * registra e confirma é a empresa, no portal. Desde 22/12/2026 não há programação semanal a enviar.
 */
export function PainelProgramacao() {
  const hoje = hojeISO();
  const semanas = useMemo(() => semanasDoPainel(hoje), [hoje]);
  const [semana, setSemana] = useState(semanas[1].valor);
  const [servicos, setServicos] = useState<ServicoPainel[] | null>(null);
  const [vencidas, setVencidas] = useState<ServicoPainel[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [empresa, setEmpresa] = useState('');

  useEffect(() => {
    let vivo = true;
    setServicos(null); setErro(null);
    listarServicosDaSemana(semana)
      .then((s) => { if (vivo) setServicos(s); })
      .catch((e) => { if (vivo) setErro(e); });
    return () => { vivo = false; };
  }, [semana]);

  useEffect(() => { listarConfirmacoesVencidas(hoje).then(setVencidas).catch(setErro); }, [hoje]);

  const filtrados = (servicos ?? []).filter((c) => !empresa || c.empresa_id === empresa);
  const empresasComServico = [...new Map((servicos ?? []).map((c) => [c.empresa_id, c.empresas?.razao_social ?? c.empresa_id])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Semana" className="w-full sm:w-80">
          <select className={inputClass} value={semana} onChange={(e) => { setSemana(e.target.value); setEmpresa(''); }}>
            {semanas.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </Field>
      </div>

      <ErrorNote error={erro} />

      {!servicos ? (!erro && <Spinner />) : (
        <Indicadores colunas={4} itens={[
          { rotulo: 'Serviços programados', valor: servicos.filter((c) => c.tipo === 'programado').length, detalhe: 'na semana' },
          { rotulo: 'Emergências', valor: servicos.filter((c) => c.tipo === 'emergencia').length, tom: 'baixa', detalhe: 'na semana' },
          { rotulo: 'Empresas com registro', valor: empresasComServico.length, detalhe: 'na semana' },
          { rotulo: 'Confirmações vencidas', valor: vencidas?.length ?? '…', tom: 'baixa', detalhe: 'de todas as semanas' },
        ]} />
      )}

      <SecaoFormulario id="vencidas" icone="alert" titulo={`Confirmações vencidas (${vencidas?.length ?? 0})`}
        descricao="Serviços programados cujo prazo para a empresa dizer se executou, cancelou ou adiou já passou (2 dias úteis depois do fim previsto). Todas as semanas.">
        {!vencidas ? (!erro && <Spinner />) : vencidas.length === 0 ? <Empty>Nenhuma confirmação vencida.</Empty> : (
          <ul aria-label="Confirmações vencidas" className="divide-y divide-tinta-100">
            {vencidas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="font-medium text-tinta-900">{c.empresas?.razao_social ?? '—'}</div>
                  <div className="text-tinta-700">{c.tipo_servico ? `${c.tipo_servico} · ` : ''}{c.local_servico}</div>
                  <div className="text-xs text-tinta-500">
                    {periodo(c.inicio_previsto, c.fim_previsto)} · {ORIGEM_LABEL[origemServico(c)].toLowerCase()}
                  </div>
                </div>
                <div className="text-right text-xs">
                  <Badge tom="ruim">Vencida há {diasVencida(c, hoje)} dia{diasVencida(c, hoje) === 1 ? '' : 's'}</Badge>
                  <div className="mt-1 text-tinta-500">prazo {dataBR(confirmarAte(c))}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SecaoFormulario>

      <SecaoFormulario id="servicos" icone="works" titulo={`Serviços da semana (${filtrados.length})`}
        descricao="Serviços e emergências com algum dia na semana escolhida."
        acoes={empresasComServico.length > 1 ? (
          <select className={`${inputClass} sm:w-72!`} aria-label="Filtrar por empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)}>
            <option value="">Todas as empresas</option>
            {empresasComServico.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        ) : undefined}>
        {!servicos ? (!erro && <Spinner />) : filtrados.length === 0 ? <Empty>Nenhum serviço registrado para esta semana.</Empty> : (
          <div className={tabela.moldura}>
            <table className={movel.tabela}>
              <thead className={movel.cabeca}>
                <tr>
                  <th className={tabela.th}>Período</th>
                  <th className={tabela.th}>Empresa</th>
                  <th className={tabela.th}>Serviço e local</th>
                  <th className={tabela.th}>Origem</th>
                  <th className={tabela.th}>Execução</th>
                </tr>
              </thead>
              <tbody className={movel.corpo}>
                {filtrados.map((c) => (
                  <tr key={c.id} className={movel.linha}>
                    <td className={`${movel.td} whitespace-nowrap tabular max-md:font-semibold`}>{periodo(c.inicio_previsto, c.fim_previsto)}</td>
                    <td className={movel.td}>{c.empresas?.razao_social ?? '—'}</td>
                    <td className={movel.td}>
                      <div className="text-tinta-900">{c.tipo_servico ?? 'Serviço'}</div>
                      <div className="text-xs text-tinta-500">{c.local_servico}</div>
                    </td>
                    <td className={`${movel.td} text-tinta-700`}><RotuloMovel>Origem</RotuloMovel>{ORIGEM_LABEL[origemServico(c)]}</td>
                    <td className={movel.td}>
                      <PilulaExecucao execucao={c.execucao} />
                      {pendente(c, hoje) && <div className="mt-1 text-xs font-semibold text-baixa">confirmação vencida</div>}
                      {c.execucao_motivo && <div className="mt-1 text-xs text-tinta-500">{c.execucao_motivo}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SecaoFormulario>
    </div>
  );
}
