import { useState } from 'react';
import { Aviso } from '../Aviso';
import { Button, Card, Field, inputClass } from '../ui';
import {
  DESCRICAO_MAX, LOCAL_MAX, MAX_FOTOS, TIPOS_FOTO, TIPO_VISTORIA_LABEL, enviarVistoria, editarVistoria, problemaEnvio, type TipoVistoria,
} from '../../lib/vistoriaIa';

import { CamposComplementares } from './CamposComplementares';
import { CAMPOS_VAZIOS, camposEditaveis, type CamposVistoria } from '../../lib/vistoriaCampos';

const TIPOS = Object.entries(TIPO_VISTORIA_LABEL) as [TipoVistoria, string][];

/**
 * Tipo, local, descrição e fotos da vistoria; ao enviar, a análise por IA começa.
 * Com `licencaId`, a vistoria fica vinculada à licença; sem ele, serve para qualquer vistoria.
 */
export function FormVistoria({ licencaId = null, onEnviada, vistoria }: { licencaId?: string | null; onEnviada: () => void; vistoria?: import('../../lib/vistoriaIa').VistoriaIa }) {
  const [campos, setCampos] = useState<CamposVistoria>(camposEditaveis(vistoria ?? CAMPOS_VAZIOS));
  const [tipo, setTipo] = useState<TipoVistoria>(vistoria?.tipo ?? (licencaId ? 'obra_licenciada' : 'rotina'));
  const [local, setLocal] = useState(vistoria?.local ?? '');
  const [descricao, setDescricao] = useState(vistoria?.descricao ?? '');
  const [arquivo, setArquivo] = useState(0);
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const tipos = licencaId ? TIPOS : TIPOS.filter(([t]) => t !== 'obra_licenciada');

  const enviar = async () => {
    const dados = { tipo, licencaId, local, descricao, campos };
    const problema = problemaEnvio(dados, [...(vistoria?.fotos ?? []).map(() => ({ type: 'image/jpeg', size: 0 })), ...fotos]);
    if (problema) { setErro(problema); return; }
    setErro(null);
    setEnviando(true);
    try {
      if (vistoria) await editarVistoria(vistoria, dados, fotos); else await enviarVistoria(dados, fotos);
      setLocal('');
      setDescricao('');
      setFotos([]);
      setArquivo((v) => v + 1);
      setCampos(CAMPOS_VAZIOS);
      onEnviada();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a vistoria.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Card title={vistoria ? "Editar vistoria" : "Nova vistoria"} icone="switchCamera">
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
        <CamposComplementares campos={campos} onChange={setCampos} disabled={enviando} onGps={(p) => { if (!local) setLocal(`Coordenadas: ${p}`); }} />
        <Field label="O que foi observado em campo" required hint={`${descricao.trim().length}/${DESCRICAO_MAX} caracteres`}>
          <textarea className={`${inputClass} min-h-32`} value={descricao} maxLength={DESCRICAO_MAX} disabled={enviando}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: vala aberta na calçada sem tapume; placa ausente; entulho junto ao meio-fio." />
        </Field>
        <Field label={`${vistoria ? 'Adicionar fotos' : 'Fotos'} (até ${MAX_FOTOS} no total)`} required hint="JPG, PNG ou WebP, até 8 MB cada. No celular, abre a câmera.">
          <input key={arquivo} type="file" multiple accept={TIPOS_FOTO.join(',')} capture="environment" disabled={enviando}
                 aria-label="Fotos da vistoria"
                 onChange={(e) => setFotos(Array.from(e.currentTarget.files ?? []))} />
        </Field>
        {fotos.length > 0 && <p className="text-sm text-tinta-600">{fotos.length} foto(s) selecionada(s).</p>}
        {erro && <Aviso tom="erro" role="alert">{erro}</Aviso>}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void enviar()} disabled={enviando}>{enviando ? 'Salvando…' : vistoria ? 'Salvar alterações' : 'Enviar e analisar'}</Button>
          <span className="text-xs text-tinta-500">A análise pode levar até um minuto.</span>
        </div>
      </div>
    </Card>
  );
}
