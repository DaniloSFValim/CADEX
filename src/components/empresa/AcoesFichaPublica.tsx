import { useState } from 'react';
import { AvisoFlutuante } from '../AvisoFlutuante';
import { PublicIcon } from '../PublicIcon';
import { Button, inputClass } from '../ui';

/** Ações sobre a ficha já pública; a URL usa o código estável, sem filtros ou fragmentos. */
export function AcoesFichaPublica({ codigo, onExportar, exportando, exportacaoDisponivel, pdfPronto }: {
  codigo: string;
  onExportar: () => void;
  exportando: boolean;
  exportacaoDisponivel: boolean;
  pdfPronto: boolean;
}) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [alternativa, setAlternativa] = useState<string | null>(null);
  const [copiando, setCopiando] = useState(false);

  async function copiar() {
    const url = new URL(`/consulta/empresa/${encodeURIComponent(codigo)}`, window.location.origin).href;
    setCopiando(true);
    setAviso(null);
    try {
      await navigator.clipboard.writeText(url);
      setAlternativa(null);
      setAviso('Link permanente copiado!');
    } catch {
      setAlternativa(url);
    } finally {
      setCopiando(false);
    }
  }

  return (
    <div className="cadex-company-actions">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copiar()} disabled={copiando}>
          <PublicIcon name="copy" />Copiar link permanente
        </Button>
        <Button variant="secondary" onClick={onExportar} disabled={exportando || !exportacaoDisponivel}>
          <PublicIcon name="file" />{exportando ? 'Gerando PDF…' : pdfPronto ? 'Baixar PDF' : 'Exportar PDF'}
        </Button>
        <Button variant="secondary" onClick={() => window.print()}>
          <PublicIcon name="print" />Imprimir ficha
        </Button>
      </div>
      <p className="mt-2 text-xs text-tinta-500">O PDF reúne a situação e os dados da inscrição, sem documentos, CPF, contatos ou arquivos.</p>
      {alternativa && (
        <label className="mt-3 block text-sm text-ink-muted">
          <span role="status">Não foi possível copiar automaticamente. Selecione e copie o link permanente:</span>
          <input aria-label="Link permanente da empresa" readOnly value={alternativa}
                 onFocus={(e) => e.currentTarget.select()} className={`${inputClass} mt-2`} />
        </label>
      )}
      <AvisoFlutuante mensagem={aviso} onFechar={() => setAviso(null)} />
    </div>
  );
}
