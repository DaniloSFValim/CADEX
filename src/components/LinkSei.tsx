import { useState } from 'react';
import { numeroProcesso, urlProcessoSei } from '../lib/sei';
import { Dialogo } from './Dialogo';
import { PublicIcon } from './PublicIcon';
import { Button, inputClass, linkTexto } from './ui';

/** A consulta oficial exige município e captcha; não promete abrir um processo automaticamente. */
export function LinkSei({ numero }: { numero: string | null | undefined }) {
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [manual, setManual] = useState(false);
  const valor = numeroProcesso(numero);
  const url = urlProcessoSei(numero);
  if (!valor || !url) return <>{numero || '—'}</>;
  return <>
    <Button variant="secondary" className="max-w-full px-2! py-1! print:ring-0" onClick={() => { setAberto(true); setCopiado(false); setManual(false); }} title="Consultar processo no SEI">
      <span className="break-all">{valor}</span><PublicIcon name="arrow" className="flex-none" />
    </Button>
    <Dialogo aberto={aberto} onFechar={() => setAberto(false)} titulo="Consulta processual" largura="max-w-lg">
      <p className="mb-4 text-sm text-tinta-700">Na pesquisa oficial, selecione Niterói, informe o número e preencha o captcha.</p>
      <input aria-label="Número do processo para consulta" className={inputClass} readOnly value={valor} onFocus={(e) => e.currentTarget.select()} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(valor).then(() => setCopiado(true)).catch(() => setManual(true)); if (!navigator.clipboard) setManual(true); }}><PublicIcon name="copy" />Copiar número</Button>
        <a href={url} target="_blank" rel="noopener noreferrer" className={linkTexto}>Abrir consulta oficial <PublicIcon name="arrow" className="inline" /></a>
      </div>
      {copiado && <p role="status" className="mt-3 text-sm text-alta">Número copiado.</p>}
      {manual && <p role="status" className="mt-3 text-sm text-tinta-700">Selecione o número acima e copie manualmente.</p>}
    </Dialogo>
  </>;
}
