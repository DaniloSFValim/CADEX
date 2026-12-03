import { useState } from 'react';
import { Button, ErrorNote } from '../ui';
import { enviarLogo, removerLogo, urlLogo, MAX_LOGO_BYTES, TIPOS_LOGO, type Empresa } from '../../lib/empresas';

export function LogoEmpresa({
  empresa, podeEditar, onChanged,
}: { empresa: Empresa; podeEditar: boolean; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [inputKey, setInputKey] = useState(0);

  const agir = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await onChanged(); }
    catch (err) { setError(err); }
    finally { setBusy(false); setInputKey((k) => k + 1); }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-20 w-20 flex-none items-center justify-center rounded-sm border border-dashed border-tinta-300 bg-tinta-50">
        {empresa.logo_arquivo
          ? <img src={urlLogo(empresa.logo_arquivo)} alt="Logo da empresa" className="h-full w-full object-contain p-1" />
          : <span className="text-xs text-tinta-400">sem logo</span>}
      </div>
      <div className="space-y-2">
        <div className="text-sm font-medium text-tinta-700">Logo da empresa</div>
        {podeEditar ? (
          <div className="flex flex-wrap items-center gap-2">
            <input key={inputKey} type="file" aria-label="Logo da empresa" disabled={busy}
                   accept={TIPOS_LOGO.join(',')}
                   className="block w-full max-w-full text-sm text-tinta-600 sm:w-72 file:mr-2 file:rounded-sm file:border-0 file:bg-tinta-100 file:px-2 file:py-1 file:text-sm"
                   onChange={(e) => {
                     const f = e.target.files?.[0];
                     if (f) void agir(() => enviarLogo(empresa, f));
                   }} />
            {empresa.logo_arquivo && (
              <Button variant="danger" className="px-2! py-1! text-xs" disabled={busy}
                      onClick={() => { if (window.confirm('Remover o logo?')) void agir(() => removerLogo(empresa)); }}>
                Remover
              </Button>
            )}
          </div>
        ) : null}
        <p className="text-xs text-tinta-500">
          PNG, JPG ou WebP, até {MAX_LOGO_BYTES / 1024 / 1024} MB.
        </p>
        <ErrorNote error={error} />
      </div>
    </div>
  );
}
