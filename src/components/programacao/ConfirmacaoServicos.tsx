import { useState } from 'react';
import { Aviso } from '../Aviso';
import { AvisoFlutuante } from '../AvisoFlutuante';
import { Dialogo } from '../Dialogo';
import { PublicIcon } from '../PublicIcon';
import { SecaoFormulario } from '../SecaoFormulario';
import { dataBR } from '../Situacao';
import { Button, Empty, Field, inputClass } from '../ui';
import { hojeISO, somaDias } from '../../lib/empresas';
import type { ComunicacaoServico } from '../../lib/comunicacoes';
import {
  DIAS_UTEIS_CONFIRMACAO, aConfirmar, confirmacaoVencida, confirmarAte, confirmarExecucao, validarConfirmacao,
  type Confirmacao, type ProgramacaoSemanal,
} from '../../lib/programacao';

type Acao = { servico: ComunicacaoServico; execucao: Confirmacao['execucao'] };

const TITULO: Record<Acao['execucao'], string> = {
  executada: 'Confirmar execução', cancelada: 'Cancelar serviço', adiada: 'Adiar serviço',
};

/**
 * Confirmação de cada serviço programado já comunicado: executado (depois do início), cancelado
 * ou adiado (com nova data, que vira nova comunicação). Prazo: 2 dias úteis depois do fim.
 * A confirmação é definitiva.
 */
export function ConfirmacaoServicos({ lista, programacoes, onAlterado }: {
  lista: ComunicacaoServico[];
  programacoes: ProgramacaoSemanal[];
  onAlterado: () => Promise<void>;
}) {
  const hoje = hojeISO();
  const pendentes = aConfirmar(lista, programacoes);
  const vencidas = pendentes.filter((c) => confirmacaoVencida(c, hoje)).length;
  const [acao, setAcao] = useState<Acao | null>(null);
  const [motivo, setMotivo] = useState('');
  const [novoInicio, setNovoInicio] = useState('');
  const [novoFim, setNovoFim] = useState('');
  const [problema, setProblema] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const abrir = (servico: ComunicacaoServico, execucao: Acao['execucao']) => {
    setAcao({ servico, execucao }); setMotivo(''); setNovoInicio(''); setNovoFim(''); setProblema(null); setAviso(null);
  };

  const confirmar = async () => {
    if (!acao) return;
    const dados: Confirmacao = { id: acao.servico.id, execucao: acao.execucao, motivo, novoInicio, novoFim };
    const msg = validarConfirmacao(dados, acao.servico, hoje);
    setProblema(msg);
    if (msg) return;
    setBusy(true);
    try {
      await confirmarExecucao(dados);
      const nome = acao.servico.tipo_servico ?? acao.servico.local_servico;
      setAviso(acao.execucao === 'executada' ? `Execução confirmada: ${nome}.`
        : acao.execucao === 'cancelada' ? `Serviço cancelado: ${nome}.`
          : `Serviço adiado para ${dataBR(novoInicio)}: ${nome}. A nova data foi comunicada.`);
      setAcao(null);
      await onAlterado();
    } catch (e) {
      setProblema(e instanceof Error ? e.message : 'Não foi possível registrar a confirmação.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SecaoFormulario id="confirmacoes" icone="check" titulo="Confirmação dos serviços"
      descricao={`Confirme cada serviço programado em até ${DIAS_UTEIS_CONFIRMACAO} dias úteis depois do fim previsto: executado, cancelado ou adiado.`}>
      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />
      <div className="space-y-4">
        {vencidas > 0 && (
          <Aviso tom="erro" titulo={`${vencidas} ${vencidas === 1 ? 'serviço com a confirmação vencida' : 'serviços com a confirmação vencida'}`}>
            Confirme o quanto antes: a pendência aparece para a Prefeitura (SECONSER).
          </Aviso>
        )}
        {pendentes.length === 0 ? <Empty>Nenhum serviço à espera de confirmação.</Empty> : (
          <ul aria-label="Serviços a confirmar" className="divide-y divide-tinta-100 rounded-lg border border-tinta-200 text-sm">
            {pendentes.map((c) => {
              const comecou = c.inicio_previsto <= hoje;
              const vencida = confirmacaoVencida(c, hoje);
              const nome = `${c.tipo_servico ?? 'serviço'} em ${c.local_servico}`;
              return (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-tinta-900">{c.tipo_servico} · {c.local_servico}</p>
                    <p className="text-xs text-tinta-500">
                      {dataBR(c.inicio_previsto)} a {dataBR(c.fim_previsto)} · {c.programacao_id ? 'programação semanal' : 'fora da programação'}
                    </p>
                    <p className={`mt-1 inline-flex items-center gap-1 text-xs font-semibold ${vencida ? 'text-baixa' : 'text-tinta-700'}`}>
                      <PublicIcon name="clock" width={13} height={13} />
                      {vencida ? `Prazo vencido em ${dataBR(confirmarAte(c))}` : comecou ? `Confirme até ${dataBR(confirmarAte(c))}` : 'Ainda não começou'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {comecou && (
                      <Button className="px-3! py-1.5!" aria-label={`Executado: ${nome}`} onClick={() => abrir(c, 'executada')}>Executado</Button>
                    )}
                    <Button variant="secondary" className="px-3! py-1.5!" aria-label={`Cancelado: ${nome}`} onClick={() => abrir(c, 'cancelada')}>Cancelado</Button>
                    <Button variant="secondary" className="px-3! py-1.5!" aria-label={`Adiado: ${nome}`} onClick={() => abrir(c, 'adiada')}>Adiado</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {acao && (
        <Dialogo aberto onFechar={() => setAcao(null)} largura="max-w-lg" titulo={TITULO[acao.execucao]}
                 descricao={`${acao.servico.tipo_servico ?? ''} · ${acao.servico.local_servico} · ${dataBR(acao.servico.inicio_previsto)} a ${dataBR(acao.servico.fim_previsto)}`}>
          <form aria-label={TITULO[acao.execucao]} className="space-y-4" onSubmit={(e) => { e.preventDefault(); void confirmar(); }}>
            <Aviso tom="atencao">A confirmação é definitiva e não pode ser alterada depois.</Aviso>
            {acao.execucao === 'executada' && <p className="text-sm text-tinta-800">O serviço foi executado conforme comunicado?</p>}
            {acao.execucao !== 'executada' && (
              <Field label="Motivo" required>
                <textarea rows={3} className={inputClass} required value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </Field>
            )}
            {acao.execucao === 'adiada' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Novo início" required hint="Com 24 horas de antecedência.">
                  <input type="date" className={inputClass} required min={somaDias(hoje, 1)} value={novoInicio} onChange={(e) => setNovoInicio(e.target.value)} />
                </Field>
                <Field label="Novo fim" required>
                  <input type="date" className={inputClass} required min={novoInicio || somaDias(hoje, 1)} value={novoFim} onChange={(e) => setNovoFim(e.target.value)} />
                </Field>
              </div>
            )}
            {problema && <p role="alert" className="flex items-start gap-2 rounded-lg border border-baixa/30 bg-baixa-suave px-3 py-2 text-sm text-baixa"><PublicIcon name="alert" className="mt-0.5 flex-none" />{problema}</p>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-tinta-200 pt-4">
              <Button type="submit" disabled={busy}>{busy ? 'Registrando…' : TITULO[acao.execucao]}</Button>
              <Button variant="secondary" onClick={() => setAcao(null)}>Voltar</Button>
            </div>
          </form>
        </Dialogo>
      )}
    </SecaoFormulario>
  );
}
