import { useState } from 'react';
import { Button, ErrorNote, Field, inputClass } from './ui';
import { hojeISO, somaDias } from '../lib/empresas';
import { normalizarPlacas } from '../lib/comunicacoes';
import { criarComunicacoesEmLote } from '../lib/comunicacoes';
import { interpretarLote, montarLote, type ErroLote } from '../lib/comunicacoesLote';

const EXEMPLO = '-22.900000; -43.120000; Emenda de fios ou cabos; OS 2026/101\n-22.905000; -43.125000; Ajuste ou substituição de componentes; OS 2026/102';

/**
 * Vários serviços programados de uma vez: os dados comuns valem para todos os locais, e cada linha
 * traz um ponto (latitude; longitude), o tipo de serviço e o número da ordem de serviço interna. Tudo é validado antes; a gravação é tudo
 * ou nada. Só serviço programado: a emergência é registrada uma a uma, com o protocolo do CISP.
 * Com `programacao`, os serviços entram na programação semanal, na semana.
 */
export default function ComunicacaoLote({ empresaId, onRegistrado, programacao }: {
  empresaId: string; onRegistrado: (quantidade: number) => Promise<void> | void;
  programacao?: { id: string; semana: string };
}) {
  const [responsavel, setResponsavel] = useState('');
  const [placasTexto, setPlacasTexto] = useState('');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [linhas, setLinhas] = useState('');
  const [erros, setErros] = useState<ErroLote[]>([]);
  const [prontas, setProntas] = useState<number | null>(null);
  const [problema, setProblema] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // Até o próprio dia do serviço, antes de a equipe sair; na programação, dentro da semana.
  const minInicio = programacao && programacao.semana > hojeISO() ? programacao.semana : hojeISO();
  const maxInicio = programacao ? somaDias(programacao.semana, 6) : undefined;

  const base = () => ({
    empresa_id: empresaId,
    tipo: 'programado' as const,
    responsavel,
    placas: normalizarPlacas(placasTexto),
    local_servico: local,
    descricao,
    inicio_previsto: inicio,
    fim_previsto: fim,
    ocorrido_em: null,
    protocolo_cisp: null,
    programacao_id: programacao?.id ?? null,
  });

  /** Confere o texto e as regras de cada linha, sem gravar. */
  const verificar = () => {
    setProblema(null);
    const lidas = interpretarLote(linhas);
    if (lidas.linhas.length === 0 && lidas.erros.length === 0) {
      setErros([]); setProntas(0); setProblema(new Error('Cole ao menos uma linha: latitude; longitude; tipo de serviço; nº da OS.'));
      return null;
    }
    const b = base();
    if (!b.responsavel.trim()) { setErros([]); setProntas(0); setProblema(new Error('Informe o responsável pelo serviço.')); return null; }
    const monta = montarLote(lidas.linhas, b, hojeISO(), new Date(), programacao?.semana);
    const todosErros = [...lidas.erros, ...monta.erros].sort((x, y) => x.numero - y.numero);
    setErros(todosErros);
    setProntas(monta.comunicacoes.length);
    return todosErros.length === 0 ? monta.comunicacoes : null;
  };

  const registrar = async () => {
    const comunicacoes = verificar();
    if (!comunicacoes || comunicacoes.length === 0) return;
    setBusy(true);
    try {
      await criarComunicacoesEmLote(comunicacoes);
      setLinhas(''); setErros([]); setProntas(null);
      await onRegistrado(comunicacoes.length);
    } catch (e) {
      setProblema(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={programacao ? 'Vários serviços na programação' : 'Vários serviços programados'}>
      <p className="mb-4 text-sm text-tinta-600">
        Os dados comuns valem para todos os locais. Cada linha tem um ponto, o tipo de serviço e o número da ordem
        de serviço interna (obrigatório):
        <span className="tabular"> latitude; longitude; tipo de serviço; nº da OS</span>.
        {!programacao && ' Só serviço programado: emergência é registrada uma a uma, com o protocolo do CISP.'}
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Responsável" required>
          <input className={inputClass} value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        </Field>
        <Field label="Placas dos veículos" required hint="Separe por vírgula.">
          <input className={`${inputClass} tabular`} value={placasTexto} onChange={(e) => setPlacasTexto(e.target.value)} />
        </Field>
        <Field label="Local do serviço" required hint="Rua, bairro ou referência comum.">
          <input className={inputClass} value={local} onChange={(e) => setLocal(e.target.value)} />
        </Field>
        <Field label="Descrição do serviço" required>
          <input className={inputClass} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </Field>
        <Field label="Início previsto" required>
          <input type="date" className={inputClass} min={minInicio} max={maxInicio} value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </Field>
        <Field label="Fim previsto" required>
          <input type="date" className={inputClass} min={inicio || minInicio} value={fim} onChange={(e) => setFim(e.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <label htmlFor="locais-lote" className="mb-1 block text-sm font-medium text-tinta-800">Locais (um por linha)</label>
          <textarea id="locais-lote" rows={6} className={`${inputClass} tabular`} placeholder={EXEMPLO} value={linhas}
                    onChange={(e) => setLinhas(e.target.value)} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={verificar}>Verificar linhas</Button>
        <Button disabled={busy || prontas === null || prontas === 0 || erros.length > 0} onClick={() => void registrar()}>
          {busy ? 'Registrando…' : programacao
            ? `Incluir ${prontas ?? 0} ${prontas === 1 ? 'serviço' : 'serviços'}`
            : `Registrar ${prontas ?? 0} ${prontas === 1 ? 'serviço' : 'serviços'}`}
        </Button>
        {prontas !== null && erros.length === 0 && prontas > 0 && (
          <span className="text-sm text-tinta-700">Tudo certo: {prontas} {prontas === 1 ? 'local pronto' : 'locais prontos'} para registrar.</span>
        )}
      </div>

      {erros.length > 0 && (
        <div role="alert" className="mt-4 rounded-sm border-l-4 border-baixa bg-baixa/5 px-3 py-2 text-sm text-tinta-800">
          <p className="font-semibold">{programacao ? 'Nenhum serviço foi incluído.' : 'Nenhum serviço foi registrado.'} Corrija as linhas abaixo:</p>
          <ul className="mt-1 list-disc pl-5">
            {erros.map((e) => <li key={e.numero}>Linha {e.numero}: {e.mensagem} <span className="tabular text-tinta-500">({e.texto})</span></li>)}
          </ul>
        </div>
      )}
      <div className="mt-3"><ErrorNote error={problema} /></div>
    </section>
  );
}
