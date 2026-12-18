import { useState } from 'react';
import { Aviso } from '../Aviso';
import { AvisoFlutuante } from '../AvisoFlutuante';
import { Dialogo } from '../Dialogo';
import { SecaoFormulario } from '../SecaoFormulario';
import ComunicacaoLote from '../ComunicacaoLote';
import { FormComunicacao } from '../FormComunicacao';
import { dataBR } from '../Situacao';
import { Button, Empty, ErrorNote, inputClass } from '../ui';
import { hojeISO } from '../../lib/empresas';
import type { ComunicacaoServico } from '../../lib/comunicacoes';
import {
  EXECUCAO_LABEL, TOM_EXECUCAO, abrirProgramacao, domingoDaSemana, enviarProgramacao, prazoPassou, proximaSemana,
  quintaDoPrazo, removerItemProgramacao, segundaDaSemana, semanasDisponiveis, type ProgramacaoSemanal,
} from '../../lib/programacao';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

const periodo = (semana: string) => `${dataBR(semana)} a ${dataBR(domingoDaSemana(semana))}`;

function SeloPrazo({ foraDoPrazo }: { foraDoPrazo: boolean }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${foraDoPrazo
      ? 'bg-atencao-suave text-atencao ring-atencao/25' : 'bg-alta-suave text-alta ring-alta/25'}`}>
      {foraDoPrazo ? 'Fora do prazo' : 'No prazo'}
    </span>
  );
}

/**
 * Programação da semana pela empresa de telecom: escolhe a semana, inclui os serviços (um a um ou
 * em lote), remove do rascunho e envia. Só depois do envio os serviços são comunicados à Prefeitura (SECONSER) e
 * aparecem no mapa público; enviada, a programação fica fechada.
 */
export function SemanaProgramacao({ empresa, lista, programacoes, onAlterado }: {
  empresa: { id: string; codigo_cadex: string };
  lista: ComunicacaoServico[];
  programacoes: ProgramacaoSemanal[];
  onAlterado: () => Promise<void>;
}) {
  const hoje = hojeISO();
  const semanas = semanasDisponiveis(hoje);
  const [semana, setSemana] = useState(proximaSemana(hoje));
  const [form, setForm] = useState<'um' | 'lote' | 'avulso' | null>(null);
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [confirmarEnvio, setConfirmarEnvio] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const prog = programacoes.find((p) => p.semana_inicio === semana);
  const enviada = !!prog?.enviada_em;
  const itens = prog
    ? lista.filter((c) => c.programacao_id === prog.id).sort((a, b) => a.inicio_previsto.localeCompare(b.inicio_previsto))
    : [];
  const atrasada = prazoPassou(semana, hoje);
  const atual = segundaDaSemana(hoje);
  const anteriores = programacoes.filter((p) => p.enviada_em && p.semana_inicio !== semana).slice(0, 8);

  /** A programação só é criada no banco quando a empresa inclui o primeiro serviço ou envia. */
  const garantirProgramacao = async () => prog?.id ?? abrirProgramacao(semana);

  const abrirForm = async (tipo: 'um' | 'lote') => {
    setErro(null); setAviso(null); setBusy(true);
    try {
      const id = await garantirProgramacao();
      if (!prog) await onAlterado();
      setAbertaId(id);
      setForm(tipo);
    } catch (e) {
      setErro(e);
    } finally {
      setBusy(false);
    }
  };

  const enviar = async () => {
    setErro(null); setBusy(true);
    try {
      const id = await garantirProgramacao();
      await enviarProgramacao(id);
      setAviso(itens.length === 0
        ? `Semana de ${periodo(semana)} declarada sem serviços programados.`
        : `Programação de ${periodo(semana)} enviada: ${itens.length} ${itens.length === 1 ? 'serviço comunicado' : 'serviços comunicados'}.`);
      setConfirmarEnvio(false);
      await onAlterado();
    } catch (e) {
      setConfirmarEnvio(false);
      setErro(e);
    } finally {
      setBusy(false);
    }
  };

  const remover = async (c: ComunicacaoServico) => {
    setErro(null); setBusy(true);
    try {
      await removerItemProgramacao(c.id);
      setAviso(`Serviço removido da programação: ${c.tipo_servico ?? c.local_servico}.`);
      await onAlterado();
    } catch (e) {
      setErro(e);
    } finally {
      setBusy(false);
    }
  };

  const rotuloSemana = (s: string) => {
    const p = programacoes.find((x) => x.semana_inicio === s);
    const quando = s === atual ? 'semana atual' : s === proximaSemana(hoje) ? 'próxima semana' : null;
    const situacao = p?.enviada_em ? 'enviada' : p ? 'rascunho' : 'não enviada';
    return `${periodo(s)}${quando ? ` (${quando})` : ''} · ${situacao}`;
  };

  return (
    <SecaoFormulario id="programacao" icone="calendar" titulo="Programação semanal"
      descricao="Serviços programados da semana (segunda a domingo), enviados até quinta-feira, 23h59, da semana anterior.">
      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />
      <div className="space-y-4">
        <label className="block max-w-md">
          <span className="mb-1 block text-sm font-medium text-tinta-800">Semana</span>
          <select className={inputClass} value={semana} onChange={(e) => { setSemana(e.target.value); setErro(null); }}>
            {semanas.map((s) => <option key={s} value={s}>{rotuloSemana(s)}</option>)}
          </select>
        </label>

        {enviada && prog?.enviada_em ? (
          <Aviso tom={prog.fora_do_prazo ? 'atencao' : 'sucesso'}
                 titulo={<>Enviada em {dataHora(prog.enviada_em)} <SeloPrazo foraDoPrazo={!!prog.fora_do_prazo} /></>}>
            {itens.length === 0
              ? 'A empresa declarou que não fará serviços programados nesta semana.'
              : 'Os serviços foram comunicados à Prefeitura (SECONSER) e aparecem no mapa público.'}{' '}
            A programação está fechada: serviço novo nesta semana vai em "Serviços e emergências", fora da programação.
          </Aviso>
        ) : atrasada ? (
          <Aviso tom="atencao" titulo={`O prazo terminou na quinta-feira, ${dataBR(quintaDoPrazo(semana))}, às 23h59`}>
            O envio ainda é aceito e fica marcado como fora do prazo. Cada serviço precisa ser registrado até o dia dele, antes de a equipe sair.
          </Aviso>
        ) : (
          <Aviso titulo={`Envie até quinta-feira, ${dataBR(quintaDoPrazo(semana))}, às 23h59`}>
            Os serviços só são comunicados à Prefeitura (SECONSER) e aparecem no mapa depois do envio. Sem serviços na semana? Envie a programação vazia.
          </Aviso>
        )}

        <ErrorNote error={erro} />

        {itens.length === 0 ? <Empty>Nenhum serviço nesta semana.</Empty> : (
          <ul aria-label="Serviços da semana" className="divide-y divide-tinta-100 rounded-lg border border-tinta-200 text-sm">
            {itens.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-tinta-900">{c.tipo_servico} · {c.local_servico}</p>
                  <p className="text-tinta-700">{c.descricao}</p>
                  <p className="text-xs text-tinta-500">
                    {dataBR(c.inicio_previsto)} a {dataBR(c.fim_previsto)}{c.ordem_servico ? ` · OS ${c.ordem_servico}` : ''} · responsável {c.responsavel} · placas {c.placas.join(', ')}
                  </p>
                </div>
                {enviada ? (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${TOM_EXECUCAO[c.execucao]}`}>{EXECUCAO_LABEL[c.execucao]}</span>
                ) : (
                  <Button variant="secondary" className="px-3! py-1.5!" disabled={busy}
                          aria-label={`Remover ${c.tipo_servico ?? ''} em ${c.local_servico}`} onClick={() => void remover(c)}>
                    Remover
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {!enviada && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void abrirForm('um')}>Adicionar serviço</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void abrirForm('lote')}>Vários locais de uma vez</Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setErro(null); setConfirmarEnvio(true); }}>
              {itens.length === 0 ? 'Declarar semana sem serviços' : 'Enviar programação'}
            </Button>
          </div>
        )}

        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-tinta-100 pt-3 text-sm text-tinta-700">
          Serviço para hoje ou que surgiu depois do envio, como um cliente novo? Registre fora da programação, antes de a equipe sair.
          <Button variant="secondary" className="px-3! py-1.5!" onClick={() => { setErro(null); setAviso(null); setForm('avulso'); }}>
            Registrar serviço fora da programação
          </Button>
        </p>

        {anteriores.length > 0 && (
          <div>
            <h3 className="mb-2 font-display text-base font-bold text-tinta-900">Envios anteriores</h3>
            <ul className="space-y-1 text-sm text-tinta-700">
              {anteriores.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2">
                  <span className="tabular">{periodo(p.semana_inicio)}</span>
                  <span className="text-tinta-500">· enviada em {dataHora(p.enviada_em!)}</span>
                  <SeloPrazo foraDoPrazo={!!p.fora_do_prazo} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {form === 'um' && abertaId && (
        <FormComunicacao empresa={empresa} programacao={{ id: abertaId, semana }}
          onRegistrado={async (m) => { setAviso(m); setForm(null); await onAlterado(); }}
          onFechar={() => setForm(null)} />
      )}
      {form === 'avulso' && (
        <FormComunicacao empresa={empresa}
          onRegistrado={async (m) => { setAviso(m); setForm(null); await onAlterado(); }}
          onFechar={() => setForm(null)} />
      )}
      {form === 'lote' && abertaId && (
        <Dialogo aberto onFechar={() => setForm(null)} titulo="Vários locais de uma vez" descricao={`Semana de ${periodo(semana)}`}>
          <ComunicacaoLote empresaId={empresa.id} programacao={{ id: abertaId, semana }}
            onRegistrado={async () => { setAviso('Serviços incluídos na programação. Envie a programação para comunicar.'); setForm(null); await onAlterado(); }} />
        </Dialogo>
      )}
      {confirmarEnvio && (
        <Dialogo aberto onFechar={() => setConfirmarEnvio(false)} largura="max-w-lg"
                 titulo={itens.length === 0 ? 'Declarar semana sem serviços' : 'Enviar programação'}
                 descricao={`Semana de ${periodo(semana)}`}>
          <div className="space-y-3 text-sm text-tinta-800">
            <p>
              {itens.length === 0
                ? `Nenhum serviço foi incluído. Ao enviar, a empresa declara que não fará serviços programados de ${periodo(semana)}.`
                : `${itens.length === 1 ? 'O serviço será comunicado' : `Os ${itens.length} serviços serão comunicados`} à Prefeitura (SECONSER) e ${itens.length === 1 ? 'aparecerá' : 'aparecerão'} no mapa público.`}
            </p>
            <p>Depois do envio, a programação fica fechada. Serviço novo nesta semana vai em "Serviços e emergências", fora da programação.</p>
            {atrasada && <Aviso tom="atencao">O prazo já terminou: o envio ficará marcado como fora do prazo.</Aviso>}
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-tinta-200 pt-4">
            <Button disabled={busy} onClick={() => void enviar()}>
              {busy ? 'Enviando…' : itens.length === 0 ? 'Declarar sem serviços' : 'Confirmar envio'}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmarEnvio(false)}>Voltar</Button>
          </div>
        </Dialogo>
      )}
    </SecaoFormulario>
  );
}
