import { useState } from 'react';
import { Aviso } from '../Aviso';
import { Button, Card, Field, inputClass } from '../ui';
import {
  DESCRICAO_MAX, LOCAL_MAX, MAX_FOTOS, TIPOS_FOTO, TIPO_VISTORIA_LABEL, enviarVistoria, problemaEnvio, type TipoVistoria,
} from '../../lib/vistoriaIa';

const TIPOS = Object.entries(TIPO_VISTORIA_LABEL) as [TipoVistoria, string][];

/**
 * Tipo, local, descrição e fotos da vistoria; ao enviar, a análise por IA começa.
 * Com `licencaId`, a vistoria fica vinculada à licença; sem ele, serve para qualquer vistoria.
 */
export function FormVistoria({ licencaId = null, onEnviada }: { licencaId?: string | null; onEnviada: () => void }) {
  const [tipo, setTipo] = useState<TipoVistoria>(licencaId ? 'obra_licenciada' : 'rotina');
  const [local, setLocal] = useState('');
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const tipos = licencaId ? TIPOS : TIPOS.filter(([t]) => t !== 'obra_licenciada');

  const enviar = async () => {
    const dados = { tipo, licencaId, local, descricao };
    const problema = problemaEnvio(dados, fotos);
    if (problema) { setErro(problema); return; }
    setErro(null);
    setEnviando(true);
    try {
      await enviarVistoria(dados, fotos);
      setLocal('');
      setDescricao('');
      setFotos([]);
      onEnviada();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a vistoria.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card title="Nova vistoria" icone="switchCamera">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de vistoria" required>
            <select className={inputClass} value={tipo} disabled={enviando} aria-label="Tipo de vistoria"
                    onChange={(e) => setTipo(e.target.value as TipoVistoria)}>
              {tipos.map(([t, rotulo]) => <option key={t} value={t}>{rotulo}</option>)}
            </select>
          </Field>
          <Field label="Local" required={!licencaId} hint={licencaId ? 'Opcional: ponto exato dentro dos trechos da licença.' : 'Endereço, esquina ou referência.'}>
            <input className={inputClass} value={local} maxLength={LOCAL_MAX} disabled={enviando} aria-label="Local"
                   onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: Rua da Conceição, 100 — Centro" />
          </Field>
        </div>
        <Field label="O que foi observado em campo" required hint={`${descricao.trim().length}/${DESCRICAO_MAX} caracteres`}>
          <textarea className={`${inputClass} min-h-32`} value={descricao} maxLength={DESCRICAO_MAX} disabled={enviando}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: vala aberta na calçada sem tapume; placa ausente; entulho junto ao meio-fio." />
        </Field>
        <Field label={`Fotos (até ${MAX_FOTOS})`} required hint="JPG, PNG ou WebP, até 8 MB cada. No celular, abre a câmera.">
          <input type="file" multiple accept={TIPOS_FOTO.join(',')} capture="environment" disabled={enviando}
                 aria-label="Fotos da vistoria"
                 onChange={(e) => setFotos(Array.from(e.currentTarget.files ?? []))} />
        </Field>
        {fotos.length > 0 && <p className="text-sm text-tinta-600">{fotos.length} foto(s) selecionada(s).</p>}
        {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void enviar()} disabled={enviando}>{enviando ? 'Analisando…' : 'Enviar e analisar'}</Button>
          <span className="text-xs text-tinta-500">A análise pode levar até um minuto.</span>
        </div>
      </div>
    </Card>
  );
}
