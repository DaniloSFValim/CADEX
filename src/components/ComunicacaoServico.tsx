import { AvisoFlutuante } from './AvisoFlutuante';
import { useCallback, useEffect, useState } from 'react';
import { PublicIcon } from './PublicIcon';
import { Button, Empty, ErrorNote, Spinner } from './ui';
import ComunicacaoLote from './ComunicacaoLote';
import { FormComunicacao } from './FormComunicacao';
import { dataBR } from './Situacao';
import {
  PRAZO_EMERGENCIA_HORAS, TIPO_COMUNICACAO_LABEL, listarComunicacoes, type ComunicacaoServico as Comunicacao,
  type TipoComunicacao,
} from '../lib/comunicacoes';
import { Dialogo } from './Dialogo';
import { EXECUCAO_LABEL, TOM_EXECUCAO, listarProgramacoes, rascunho, type ProgramacaoSemanal } from '../lib/programacao';

/** Dados da empresa que a comunicação usa: o número de cadastro e o identificador. */
type EmpresaComunicacao = { id: string; codigo_cadex: string };

/**
 * Serviços e emergências da empresa (Resolução Conjunta SECONSER/SEOP nº 001/2026, art. 9º):
 * - serviço programado (manutenção rotineira): autodeclaração prévia no CADEX, antes de a equipe
 *   sair (art. 17), um por um ou em lote; não se comunica ao CISP;
 * - emergência: a empresa liga primeiro para o 153 (CISP), ao sair para o atendimento (art. 19), e
 *   registra no CADEX depois, com o protocolo do CISP (art. 20). O registro não substitui a ligação.
 * Os dois exigem o local marcado no mapa e são públicos. Itens de programação semanal ainda não
 * enviada não entram aqui: ainda não foram comunicados.
 */
export default function ComunicacaoServico({ empresa, podeEditar, emLote = false, programacaoSemanal = false, versao = 0, onAlterado }: {
  empresa: EmpresaComunicacao; podeEditar: boolean;
  /** Cadastro em lote: só no portal da própria empresa (login de empresa). */
  emLote?: boolean;
  /** Empresa de telecom: os serviços da semana vão pela programação semanal. */
  programacaoSemanal?: boolean;
  /** Muda quando outra seção altera as comunicações (programação, confirmação). */
  versao?: number;
  onAlterado?: () => void;
}) {
  const [lista, setLista] = useState<Comunicacao[] | null>(null);
  const [programacoes, setProgramacoes] = useState<ProgramacaoSemanal[]>([]);
  const [erro, setErro] = useState<unknown>(null);
  const [aberto, setAberto] = useState<TipoComunicacao | 'lote' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(
    () => Promise.all([listarComunicacoes(empresa.id), listarProgramacoes(empresa.id)])
      .then(([c, p]) => { setLista(c); setProgramacoes(p); })
      .catch(setErro),
    [empresa.id],
  );
  useEffect(() => { void carregar(); }, [carregar, versao]);

  const registrado = async (mensagem?: string) => {
    if (mensagem) setAviso(mensagem);
    setAberto(null);
    await carregar();
    onAlterado?.();
  };

  const comunicadas = lista?.filter((c) => !rascunho(c, programacoes)) ?? null;

  return (
    <section aria-label="Serviços e emergências" className="rounded-lg border border-tinta-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-md bg-marca-50 text-marca-700"><PublicIcon name="megaphone" /></span>
        <div>
          <h2 className="font-display text-lg font-bold text-tinta-900">Serviços e emergências</h2>
          <p className="mt-0.5 text-sm text-tinta-500">Registro no CADEX dos serviços de manutenção e das emergências da empresa.</p>
        </div>
      </header>
      <div role="note" className="mb-5 space-y-3">
        <div className="rounded-lg border border-atencao/30 bg-atencao/5 px-4 py-3">
          <p className="font-display text-base font-bold text-tinta-900">Serviço programado: registrar no CADEX antes de a equipe sair</p>
          <p className="mt-1 text-sm text-tinta-800">
            Manutenção rotineira não tem licença: a empresa declara no CADEX o local e o período do serviço{' '}
            <strong className="text-tinta-900">antes</strong> de a equipe sair (Resolução Conjunta nº 001/2026, art. 17), até no próprio dia
            do serviço. Pode registrar um serviço por vez ou vários locais de uma vez. <strong className="text-tinta-900">Não se comunica ao CISP.</strong>
          </p>
          {programacaoSemanal && (
            <p className="mt-1 text-sm text-tinta-800">
              Os serviços já previstos para a semana vão na <strong className="text-tinta-900">programação semanal</strong>. O que surgir
              depois do envio (um cliente novo, por exemplo) é registrado aqui, até o dia do serviço: fica marcado como fora da programação.
            </p>
          )}
        </div>
        <div className="rounded-lg border border-baixa/30 bg-baixa/5 px-4 py-3">
          <p className="font-display text-base font-bold text-tinta-900">Emergência: primeiro o CISP (153), depois o CADEX</p>
          <p className="mt-1 text-sm text-tinta-800">
            <strong className="text-tinta-900">1.</strong> Ao sair para o atendimento, ligue para o <strong className="text-tinta-900">153</strong>{' '}
            (Centro Integrado de Segurança Pública). É obrigatório (art. 19). Informe o número de cadastro{' '}
            <span className="tabular font-semibold text-tinta-900">{empresa.codigo_cadex}</span>, o endereço, a natureza do risco, o tipo
            e a placa do veículo e o nome, a identidade e o telefone do responsável no local. Anote o protocolo que o CISP der.
          </p>
          <p className="mt-1 text-sm text-tinta-800">
            <strong className="text-tinta-900">2.</strong> Depois, registre a emergência no CADEX com esse protocolo, em até {PRAZO_EMERGENCIA_HORAS} horas
            do fato. O registro no CADEX não substitui a ligação.
          </p>
          <p className="mt-1 text-sm text-tinta-800">
            Emergência é só o que não podia ser programado: risco iminente à vida, à segurança ou ao patrimônio, ou serviço essencial
            interrompido para a coletividade (art. 18). Instalar um cliente novo é serviço programado.
          </p>
        </div>
      </div>

      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />

      <h3 className="mb-2 font-display text-base font-bold text-tinta-900">Registros da empresa</h3>
      {erro ? <ErrorNote error={erro} /> : null}
      {!comunicadas && !erro ? <Spinner /> : comunicadas && comunicadas.length === 0 ? <Empty>Nenhum serviço ou emergência registrado.</Empty> : (
        <ul className="divide-y divide-tinta-100 text-sm">
          {comunicadas?.map((c) => (
            <li key={c.id} className="py-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-tinta-900">
                <span className={c.tipo === 'emergencia' ? 'text-baixa' : 'text-atencao'}>{TIPO_COMUNICACAO_LABEL[c.tipo]}</span>
                {c.tipo_servico ? <span>· {c.tipo_servico}</span> : null}
                {c.tipo === 'programado' && (
                  <>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${TOM_EXECUCAO[c.execucao]}`}>{EXECUCAO_LABEL[c.execucao]}</span>
                    <span className="text-xs font-normal text-tinta-500">
                      {c.programacao_id ? 'Programação semanal' : c.remarcada_de ? 'Nova data de serviço adiado' : 'Fora da programação'}
                    </span>
                  </>
                )}
              </div>
              <div className="text-tinta-700">{c.local_servico} — {c.descricao}</div>
              <div className="text-xs text-tinta-500">
                {c.tipo === 'emergencia' && c.ocorrido_em
                  ? `Fato em ${new Date(c.ocorrido_em).toLocaleString('pt-BR')}`
                  : `${dataBR(c.inicio_previsto)} a ${dataBR(c.fim_previsto)}`}
                {c.ordem_servico ? ` · OS ${c.ordem_servico}` : ''}
                {' · '}responsável {c.responsavel} · placas {c.placas.join(', ')}
                {c.tipo === 'emergencia' ? (c.protocolo_cisp ? ` · protocolo CISP ${c.protocolo_cisp}` : ' · sem protocolo CISP') : ''}
                {c.execucao_motivo ? ` · motivo: ${c.execucao_motivo}` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}

      {podeEditar && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => { setAberto('programado'); setAviso(null); }}>Registrar serviço programado</Button>
          {emLote && (
            <Button variant="secondary" onClick={() => { setAberto('lote'); setAviso(null); }}>Vários serviços de uma vez</Button>
          )}
          <Button variant="secondary" onClick={() => { setAberto('emergencia'); setAviso(null); }}>Registrar emergência</Button>
        </div>
      )}

      {podeEditar && emLote && aberto === 'lote' && (
        <Dialogo aberto onFechar={() => setAberto(null)} titulo="Vários serviços programados de uma vez"
                 descricao={`Número de cadastro ${empresa.codigo_cadex}`}>
          <ComunicacaoLote empresaId={empresa.id}
            onRegistrado={(n) => registrado(`${n} ${n === 1 ? 'serviço programado registrado' : 'serviços programados registrados'} de uma vez.`)} />
        </Dialogo>
      )}

      {podeEditar && (aberto === 'programado' || aberto === 'emergencia') && (
        <FormComunicacao empresa={empresa} tipo={aberto} onRegistrado={registrado} onFechar={() => setAberto(null)} />
      )}
    </section>
  );
}
