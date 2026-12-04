import { useState } from 'react';
import { Button, Field, inputClass } from '../ui';
import { gerarRascunhoDespacho, type PedidoDespacho } from '../../lib/vistoriaIa';

/**
 * Constatações e evidências do fiscal → rascunho de despacho pela IA.
 * O rascunho vai para o campo do despacho, onde o fiscal revisa antes de salvar.
 */
export function RascunhoDespacho({ contexto, despachoAtual, onRascunho, disabled }: {
  contexto: Omit<PedidoDespacho, 'constatacoes' | 'evidencias'>; despachoAtual: string; onRascunho: (t: string) => void; disabled: boolean;
}) {
  const [constatacoes, setConstatacoes] = useState('');
  const [evidencias, setEvidencias] = useState('');
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');

  async function gerar() {
    if (despachoAtual.trim() && !window.confirm('Substituir o texto atual do despacho pelo rascunho da IA?')) return;
    setGerando(true); setErro('');
    try { onRascunho(await gerarRascunhoDespacho({ ...contexto, constatacoes, evidencias })); }
    catch (e) { setErro(e instanceof Error ? e.message : 'Falha ao gerar o rascunho.'); }
    finally { setGerando(false); }
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-tinta-200 p-3">
      <legend className="px-1 text-sm font-semibold text-tinta-800">Rascunho de despacho com IA</legend>
      <Field label="Constatações">
        <textarea aria-label="Constatações" className={`${inputClass} min-h-20`} maxLength={4000} disabled={disabled || gerando} value={constatacoes}
                  onChange={(e) => setConstatacoes(e.target.value)} placeholder="Ex.: poste instalado fora do alinhamento; calçada não recomposta." />
      </Field>
      <Field label="Evidências">
        <textarea aria-label="Evidências" className={`${inputClass} min-h-20`} maxLength={4000} disabled={disabled || gerando} value={evidencias}
                  onChange={(e) => setEvidencias(e.target.value)} placeholder="Ex.: fotos 1 e 2; medição de 40 cm até o meio-fio; morador relatou." />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => void gerar()} disabled={disabled || gerando}>{gerando ? 'Gerando rascunho…' : 'Gerar rascunho do despacho'}</Button>
        <span className="text-xs text-tinta-500">Revise o texto antes de salvar: é só um rascunho.</span>
      </div>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
    </fieldset>
  );
}
