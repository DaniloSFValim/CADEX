import { useRef, useState } from 'react';
import { Button, inputClass } from '../ui';
import { PublicIcon } from '../PublicIcon';
import { paginarFotos, resumoFolhas, validarDistribuicaoFotos } from '../../lib/vistoriaPdf';
import { LEGENDA_MAX, moverItem, prepararFoto, type ItemFoto } from '../../lib/vistoriaFotos';

/**
 * Seleciona (câmera ou arquivos), reordena e legenda as fotos.
 * A ordem aqui é a ordem da grade do PDF; a legenda sai abaixo de cada foto.
 */
/** Resumo de folhas: cada folha tem exatamente 6 fotos (paisagem) ou 4 (retrato). */
function folhasTexto(n: number): string {
  if (!n) return 'sem folhas';
  const f = paginarFotos(n);
  return f ? resumoFolhas(f) : 'distribuição inválida';
}

export function GerenciadorFotos({ itens, onChange, disabled }: { itens: ItemFoto[]; onChange: (i: ItemFoto[]) => void; disabled: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [preparando, setPreparando] = useState(false);
  const [erro, setErro] = useState('');

  async function adicionar(lista: FileList | null, input: HTMLInputElement | null) {
    const arquivos = Array.from(lista ?? []);
    if (input) input.value = '';
    if (!arquivos.length) return;
    setErro('');
    setPreparando(true);
    const novos: ItemFoto[] = [];
    for (const f of arquivos) {
      try {
        const arquivo = await prepararFoto(f);
        novos.push({ id: crypto.randomUUID(), arquivo, legenda: '', previa: URL.createObjectURL(arquivo) });
      } catch (e) { setErro(e instanceof Error ? e.message : 'Foto inválida.'); }
    }
    setPreparando(false);
    if (novos.length) onChange([...itens, ...novos]);
  }

  function remover(i: number) {
    const item = itens[i];
    if (item.arquivo && item.previa) URL.revokeObjectURL(item.previa);
    onChange(itens.filter((_, k) => k !== i));
  }

  const ocupado = disabled || preparando;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => camera.current?.click()} disabled={ocupado}><PublicIcon name="switchCamera" />Tirar foto</Button>
        <Button variant="secondary" onClick={() => galeria.current?.click()} disabled={ocupado}><PublicIcon name="file" />Escolher da galeria</Button>
        <span className="text-xs text-tinta-500">{preparando ? 'Preparando fotos…' : `${itens.length} foto(s) · ${folhasTexto(itens.length)}`}</span>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Tirar foto com a câmera"
               onChange={(e) => void adicionar(e.currentTarget.files, e.currentTarget)} />
        <input ref={galeria} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Fotos da vistoria"
               onChange={(e) => void adicionar(e.currentTarget.files, e.currentTarget)} />
      </div>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {!preparando && validarDistribuicaoFotos(itens.length) && <p role="status" className="text-sm text-amber-800">{validarDistribuicaoFotos(itens.length)}</p>}
      {itens.length > 0 && (
        <ol className="grid gap-3 sm:grid-cols-2">
          {itens.map((item, i) => (
            <li key={item.id} className="flex gap-3 rounded-md border border-tinta-200 p-2">
              {item.previa
                ? <img src={item.previa} alt={`Foto ${i + 1}`} className="h-20 w-20 shrink-0 rounded object-cover ring-1 ring-tinta-200" />
                : <span className="grid h-20 w-20 shrink-0 place-items-center rounded bg-tinta-100 text-xs text-tinta-500">Foto {i + 1}</span>}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-tinta-700">Foto {i + 1}{item.caminho ? '' : ' · nova'}</span>
                  <div className="flex gap-1">
                    <button type="button" className="rounded border border-tinta-200 px-2 py-0.5 text-sm disabled:opacity-40" disabled={ocupado || i === 0}
                            aria-label={`Mover foto ${i + 1} para cima`} onClick={() => onChange(moverItem(itens, i, -1))}>↑</button>
                    <button type="button" className="rounded border border-tinta-200 px-2 py-0.5 text-sm disabled:opacity-40" disabled={ocupado || i === itens.length - 1}
                            aria-label={`Mover foto ${i + 1} para baixo`} onClick={() => onChange(moverItem(itens, i, 1))}>↓</button>
                    <button type="button" className="rounded border border-red-200 px-2 py-0.5 text-sm text-red-700 disabled:opacity-40" disabled={ocupado}
                            aria-label={`Remover foto ${i + 1}`} onClick={() => remover(i)}>✕</button>
                  </div>
                </div>
                <input className={inputClass} value={item.legenda} maxLength={LEGENDA_MAX} disabled={ocupado} aria-label={`Legenda da foto ${i + 1}`}
                       placeholder="Legenda (opcional)" onChange={(e) => onChange(itens.map((x, k) => k === i ? { ...x, legenda: e.target.value } : x))} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
