import { Suspense, lazy, useState } from 'react';
import { Dialogo } from './Dialogo';
import { PublicIcon } from './PublicIcon';
import { Button, Field, inputClass } from './ui';
import { dataBR } from './Situacao';
import { hojeISO, somaDias } from '../lib/empresas';
import { coordenadaTexto, lerCoordenada } from '../lib/licencas';
import {
  PRAZO_EMERGENCIA_HORAS, criarComunicacao, normalizarPlacas, validarComunicacao,
  type NovaComunicacao, type TipoComunicacao,
} from '../lib/comunicacoes';

const DesenhoArea = lazy(() => import('./DesenhoArea'));

type Ponto = [number, number]; // [lng, lat], como o mapa

const lerPonto = (texto: string): Ponto | null => {
  const c = lerCoordenada(texto);
  return c ? [c.lng, c.lat] : null;
};

/** Converte a data e hora do campo (hora local do navegador) para ISO. */
const isoDoCampo = (valor: string): string | null => (valor ? new Date(valor).toISOString() : null);

/**
 * Registro de um serviço no CADEX, em janela. Com `programacao`, é um serviço programado da semana
 * da programação; sem ela, é o serviço programado fora da programação ou a emergência (`tipo`).
 * A emergência é o registro posterior do que já foi comunicado ao CISP (153): exige o protocolo.
 */
export function FormComunicacao({ empresa, tipo = 'programado', programacao, onRegistrado, onFechar }: {
  empresa: { id: string; codigo_cadex: string };
  /** Serviço programado ou emergência; na programação, sempre programado. */
  tipo?: TipoComunicacao;
  /** Item de programação semanal: id da programação e a segunda-feira da semana. */
  programacao?: { id: string; semana: string };
  onRegistrado: (mensagem: string) => void | Promise<void>;
  onFechar: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [tipoServico, setTipoServico] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [placasTexto, setPlacasTexto] = useState('');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [ocorrido, setOcorrido] = useState('');
  const [protocolo, setProtocolo] = useState('');
  const [ponto, setPonto] = useState('');
  const [trecho, setTrecho] = useState('');
  const [usaTrecho, setUsaTrecho] = useState(false);
  const [mapaAberto, setMapaAberto] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);

  const hoje = hojeISO();
  const emergencia = !programacao && tipo === 'emergencia';
  const titulo = programacao ? 'Novo serviço na programação' : emergencia ? 'Registrar emergência' : 'Registrar serviço programado';
  // Na programação, o início fica na semana e nunca antes de amanhã (24 horas de antecedência).
  const amanha = somaDias(hoje, 1);
  const minInicio = programacao ? (programacao.semana > amanha ? programacao.semana : amanha) : hoje;
  const maxInicio = programacao ? somaDias(programacao.semana, 6) : undefined;

  const enviar = async () => {
    const inicioPonto = lerCoordenada(ponto);
    const fimPonto = usaTrecho ? lerCoordenada(trecho) : null;
    const dados: NovaComunicacao = {
      empresa_id: empresa.id,
      tipo: emergencia ? 'emergencia' : 'programado',
      tipo_servico: tipoServico,
      responsavel,
      placas: normalizarPlacas(placasTexto),
      local_servico: local,
      descricao,
      inicio_previsto: emergencia ? '' : inicio,
      fim_previsto: emergencia ? (fim || '') : fim,
      ocorrido_em: emergencia ? isoDoCampo(ocorrido) : null,
      protocolo_cisp: emergencia ? protocolo : null,
      inicio_lat: inicioPonto?.lat ?? null,
      inicio_lng: inicioPonto?.lng ?? null,
      fim_lat: usaTrecho ? (fimPonto?.lat ?? null) : null,
      fim_lng: usaTrecho ? (fimPonto?.lng ?? null) : null,
      programacao_id: programacao?.id ?? null,
    };
    const msg = validarComunicacao(dados, hoje, new Date(), programacao?.semana);
    setProblema(msg);
    if (msg) return;
    setBusy(true);
    try {
      await criarComunicacao(dados);
      await onRegistrado(programacao
        ? `Serviço incluído na programação: ${tipoServico.trim()}. Envie a programação para comunicar.`
        : emergencia
          ? `Emergência registrada para ${responsavel.trim()}, com o protocolo CISP ${protocolo.trim()}.`
          : `Serviço programado registrado para ${responsavel.trim()}.`);
    } catch (e) {
      setProblema(e instanceof Error ? e.message : 'Não foi possível registrar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialogo aberto onFechar={onFechar} titulo={titulo}
             descricao={programacao
               ? `Semana de ${dataBR(programacao.semana)} a ${dataBR(somaDias(programacao.semana, 6))} · cadastro ${empresa.codigo_cadex}`
               : emergencia
                 ? `Registro posterior da emergência já comunicada ao CISP (153) · cadastro ${empresa.codigo_cadex}`
                 : `Antes de a equipe sair · cadastro ${empresa.codigo_cadex}`}>
      <form aria-label={titulo} className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <Field label="Tipo de serviço" required>
          <input className={inputClass} required value={tipoServico} onChange={(e) => setTipoServico(e.target.value)} />
        </Field>
        <Field label="Responsável" required>
          <input className={inputClass} required value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
        </Field>
        <Field label="Placas dos veículos" required hint="Separe por vírgula. Ex.: ABC1234, ABC1D23.">
          <input className={`${inputClass} tabular`} required value={placasTexto} onChange={(e) => setPlacasTexto(e.target.value)} />
        </Field>
        <Field label="Local do serviço" required hint="Rua, bairro ou número. O local exato é marcado no mapa.">
          <input className={inputClass} required value={local} onChange={(e) => setLocal(e.target.value)} />
        </Field>
        <Field label="Descrição do serviço" required>
          <input className={inputClass} required value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </Field>

        <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 md:col-span-2">
          <legend className="mb-1 text-sm font-medium text-tinta-800">Local</legend>
          <label className="inline-flex items-center gap-2 text-sm text-tinta-800">
            <input type="radio" name="forma-local" checked={!usaTrecho} onChange={() => setUsaTrecho(false)} className="accent-marca-600" />
            Ponto
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-tinta-800">
            <input type="radio" name="forma-local" checked={usaTrecho} onChange={() => setUsaTrecho(true)} className="accent-marca-600" />
            Trecho em linha reta
          </label>
        </fieldset>
        <Field label={usaTrecho ? 'Início do trecho (coordenadas)' : 'Ponto (coordenadas)'} required
               hint="Cole do Google Maps: lat, lng. Deve estar em Niterói.">
          <input className={`${inputClass} tabular`} required placeholder="-22.895000, -43.123000" value={ponto} onChange={(e) => setPonto(e.target.value)} />
        </Field>
        {usaTrecho && (
          <Field label="Fim do trecho (coordenadas)" required>
            <input className={`${inputClass} tabular`} required placeholder="-22.895000, -43.123000" value={trecho} onChange={(e) => setTrecho(e.target.value)} />
          </Field>
        )}
        <div className="md:col-span-2">
          <Button variant="secondary" className="px-3! py-1.5!" onClick={() => setMapaAberto((v) => !v)}>
            {mapaAberto ? 'Ocultar o mapa' : 'Marcar no mapa'}
          </Button>
          {mapaAberto && (
            <div className="mt-3">
              <Suspense fallback={<div className="h-[360px] rounded-sm border border-tinta-200 bg-tinta-50" />}>
                <DesenhoArea tipo={usaTrecho ? 'segmento' : 'ponto'} inicio={lerPonto(ponto)} fim={lerPonto(trecho)} area={null} ro={false}
                             onChange={(p) => {
                               if (p.inicio !== undefined) setPonto(p.inicio ? coordenadaTexto(p.inicio[1], p.inicio[0]) : '');
                               if (p.fim !== undefined) setTrecho(p.fim ? coordenadaTexto(p.fim[1], p.fim[0]) : '');
                             }} />
              </Suspense>
            </div>
          )}
        </div>

        {emergencia ? (
          <>
            <Field label="Data e hora do fato" required hint={`Registre em até ${PRAZO_EMERGENCIA_HORAS} horas do fato.`}>
              <input type="datetime-local" className={inputClass} required value={ocorrido} onChange={(e) => setOcorrido(e.target.value)} />
            </Field>
            <Field label="Protocolo do CISP (153)" required hint="O número que o CISP deu na ligação.">
              <input className={`${inputClass} tabular`} required value={protocolo} onChange={(e) => setProtocolo(e.target.value)} />
            </Field>
            <Field label="Previsão de término" required>
              <input type="date" className={inputClass} required min={ocorrido ? ocorrido.slice(0, 10) : undefined} value={fim} onChange={(e) => setFim(e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Início previsto" required hint={programacao ? 'Dentro da semana, com 24 horas de antecedência.' : undefined}>
              <input type="date" className={inputClass} required min={minInicio} max={maxInicio} value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </Field>
            <Field label="Fim previsto" required>
              <input type="date" className={inputClass} required min={inicio || minInicio} value={fim} onChange={(e) => setFim(e.target.value)} />
            </Field>
          </>
        )}

        {problema && <p role="alert" className="flex items-start gap-2 rounded-lg border border-baixa/30 bg-baixa-suave px-3 py-2 text-sm text-baixa md:col-span-2"><PublicIcon name="alert" className="mt-0.5 flex-none" />{problema}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-tinta-200 pt-4 md:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? 'Registrando…' : programacao ? 'Incluir na programação' : emergencia ? 'Registrar emergência' : 'Registrar serviço'}
          </Button>
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
        </div>
      </form>
    </Dialogo>
  );
}
