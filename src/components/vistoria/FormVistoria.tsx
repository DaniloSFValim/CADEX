import { useState } from 'react';
import { Aviso } from '../Aviso';
import { Button, Card, Field, inputClass } from '../ui';
import { DESCRICAO_MAX, MAX_FOTOS, TIPOS_FOTO, enviarVistoria, problemaEnvio } from '../../lib/vistoriaIa';

/** Descrição e fotos da vistoria; ao enviar, a análise por IA começa. */
export function FormVistoria({ licencaId, onEnviada }: { licencaId: string; onEnviada: () => void }) {
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const enviar = async () => {
    const problema = problemaEnvio(descricao, fotos);
    if (problema) { setErro(problema); return; }
    setErro(null);
    setEnviando(true);
    try {
      await enviarVistoria(licencaId, descricao, fotos);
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
        <Field label="O que foi observado em campo" required hint={`${descricao.trim().length}/${DESCRICAO_MAX} caracteres`}>
          <textarea className={`${inputClass} min-h-32`} value={descricao} maxLength={DESCRICAO_MAX} disabled={enviando}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex.: vala aberta na calçada sem tapume; placa da licença ausente; entulho junto ao meio-fio." />
        </Field>
        <Field label={`Fotos da intervenção (até ${MAX_FOTOS})`} required hint="JPG, PNG ou WebP, até 8 MB cada. No celular, abre a câmera.">
          <input type="file" multiple accept={TIPOS_FOTO.join(',')} capture="environment" disabled={enviando}
                 aria-label="Fotos da intervenção"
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
