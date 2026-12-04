import { useEffect, useState } from 'react';
import { Button } from '../ui';
import { Dialogo } from '../Dialogo';
import { PublicIcon } from '../PublicIcon';
import { baixarBlob, detalhesEmissao, hashLegivel, resumoFolhas, type PdfPreparado } from '../../lib/vistoriaPdf';

/**
 * Pré-visualiza o relatório fotográfico antes do download: folhas, orientação e hash.
 * O arquivo baixado é exatamente o exibido (mesmo Blob, mesmo hash).
 */
export function PreviewRelatorio({ previa, onFechar }: { previa: PdfPreparado | null; onFechar: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!previa) { setUrl(null); return; }
    const u = URL.createObjectURL(previa.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [previa]);
  if (!previa) return null;
  const fotos = previa.folhas.reduce((t, f) => t + f.fotos, 0);
  return (
    <Dialogo aberto onFechar={onFechar} titulo="Pré-visualização do relatório" descricao={previa.nome} largura="max-w-5xl">
      <div className="space-y-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-tinta-500">Fotos</dt><dd className="font-medium">{fotos}</dd></div>
          <div><dt className="text-tinta-500">Folhas</dt><dd className="font-medium">{resumoFolhas(previa.folhas)}</dd></div>
          <div className="sm:col-span-3"><dt className="text-tinta-500">Hash de autenticação (SHA-256), igual no rodapé de cada folha</dt>
            <dd className="break-all font-mono text-xs font-semibold" data-testid="hash-previa">{hashLegivel(previa.hash)}</dd></div>
          <div className="sm:col-span-3"><dt className="text-tinta-500">Emissão registrada</dt>
            <dd className="text-xs" data-testid="emissao-previa">{detalhesEmissao(previa.emissao, previa.emissao.emitido_em)}</dd></div>
        </dl>
        <ol className="flex flex-wrap gap-2 text-xs" aria-label="Folhas do relatório">
          {previa.folhas.map((f, i) => (
            <li key={i} className="rounded-md border border-tinta-200 px-2 py-1">
              Folha {i + 1}: retrato · fotos {f.inicio + 1}–{f.inicio + f.fotos}
            </li>
          ))}
          <li className="rounded-md border border-tinta-200 px-2 py-1">Folha {previa.folhas.length + 1}: retrato · informações complementares</li>
        </ol>
        {url && <iframe title="Relatório em PDF" src={url} className="h-[65svh] w-full rounded-md border border-tinta-200 bg-tinta-50" />}
        <div className="flex flex-wrap justify-end gap-2">
          {url && <a href={url} target="_blank" rel="noopener" className="self-center text-sm underline">Abrir em nova aba</a>}
          <Button variant="secondary" onClick={onFechar}>Fechar</Button>
          <Button onClick={() => baixarBlob(previa.blob, previa.nome)}><PublicIcon name="print" />Baixar PDF</Button>
        </div>
      </div>
    </Dialogo>
  );
}
