import { AvisoFlutuante } from './AvisoFlutuante';
import { useCallback, useEffect, useState } from 'react';
import { PublicIcon } from './PublicIcon';
import { Button, Empty, ErrorNote, Spinner } from './ui';
import ComunicacaoLote from './ComunicacaoLote';
import { FormComunicacao } from './FormComunicacao';
import { dataBR } from './Situacao';
import {
  PRAZO_EMERGENCIA_HORAS, TIPO_COMUNICACAO_LABEL, listarComunicacoes, type ComunicacaoServico as Comunicacao,
} from '../lib/comunicacoes';
import { EXECUCAO_LABEL, TOM_EXECUCAO, listarProgramacoes, rascunho, type ProgramacaoSemanal } from '../lib/programacao';

/** Dados da empresa que a comunicação usa: o número de cadastro e o identificador. */
type EmpresaComunicacao = { id: string; codigo_cadex: string };

/**
 * Comunicação ao CISP pela empresa: serviço programado (registro prévio) ou emergência (ligação
 * prévia ao 153 e registro posterior ao fato). Os dois exigem o local marcado no mapa e são públicos.
 * Itens de programação semanal ainda não enviada não entram aqui: ainda não foram comunicados.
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
  const [aberto, setAberto] = useState(false);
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
    setAberto(false);
    await carregar();
    onAlterado?.();
  };

  const comunicadas = lista?.filter((c) => !rascunho(c, programacoes)) ?? null;

  return (
    <section aria-label="Comunicação de serviços ao CISP" className="rounded-lg border border-tinta-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex items-start gap-3">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-md bg-marca-50 text-marca-700"><PublicIcon name="megaphone" /></span>
        <div>
          <h2 className="font-display text-lg font-bold text-tinta-900">Comunicações ao CISP</h2>
          <p className="mt-0.5 text-sm text-tinta-500">Serviços programados e emergências da empresa.</p>
        </div>
      </header>
      <div role="note" className="mb-5 space-y-3">
        <div className="rounded-lg border border-baixa/30 bg-baixa/5 px-4 py-3">
          <p className="font-display text-base font-bold text-tinta-900">Emergência: ligar para o 153 (CISP) antes de agir</p>
          <p className="mt-1 text-sm text-tinta-800">
            Ligar para o <strong className="text-tinta-900">153</strong> (Centro Integrado de Segurança Pública) é <strong className="text-tinta-900">obrigatório</strong>, antes de começar o atendimento.
            Informe o número de cadastro, o responsável, o serviço e o local.
          </p>
          <p className="mt-1 text-sm text-tinta-800">
            O registro no CADEX também é obrigatório e vem <strong className="text-tinta-900">depois</strong> do fato, em até {PRAZO_EMERGENCIA_HORAS} horas.
          </p>
        </div>
        <div className="rounded-lg border border-atencao/30 bg-atencao/5 px-4 py-3">
          <p className="font-display text-base font-bold text-tinta-900">Serviço programado: registrar no CADEX antes do início</p>
          <p className="mt-1 text-sm text-tinta-800">
            O registro no CADEX é obrigatório e precisa ser feito <strong className="text-tinta-900">antes</strong> da data de início. Não é preciso informar o CISP.
          </p>
          {programacaoSemanal && (
            <p className="mt-1 text-sm text-tinta-800">
              Os serviços da semana vão na <strong className="text-tinta-900">programação semanal</strong>. Registre aqui só o que surgir
              depois do envio: fica marcado como fora da programação.
            </p>
          )}
        </div>
        <p className="text-sm text-tinta-800">
          <strong className="text-tinta-900">Só empresas cadastradas no CADEX podem fazer essas comunicações.</strong>{' '}
          Informe o número de cadastro, o responsável, as placas dos veículos e o local no mapa.
          Número de cadastro: <span className="tabular font-semibold text-tinta-900">{empresa.codigo_cadex}</span>
        </p>
      </div>

      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />

      <h3 className="mb-2 font-display text-base font-bold text-tinta-900">Comunicações registradas</h3>
      {erro ? <ErrorNote error={erro} /> : null}
      {!comunicadas && !erro ? <Spinner /> : comunicadas && comunicadas.length === 0 ? <Empty>Nenhuma comunicação registrada.</Empty> : (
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
                {' · '}responsável {c.responsavel} · placas {c.placas.join(', ')}
                {c.protocolo_cisp ? ` · protocolo 153 ${c.protocolo_cisp}` : ''}
                {c.execucao_motivo ? ` · motivo: ${c.execucao_motivo}` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}

      {podeEditar && (
        <div className="mt-4">
          <Button onClick={() => { setAberto(true); setAviso(null); }}>Nova comunicação</Button>
        </div>
      )}

      {podeEditar && emLote && <ComunicacaoLote empresaId={empresa.id} onRegistrado={() => registrado()} />}

      {podeEditar && aberto && (
        <FormComunicacao empresa={empresa} onRegistrado={registrado} onFechar={() => setAberto(false)} />
      )}
    </section>
  );
}
