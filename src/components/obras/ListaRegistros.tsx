import { useState } from 'react';
import { CartaoRegistro } from './CartaoRegistro';
import { MOMENTOS, agruparLista, type ItemLista, type Momento } from '../../lib/listaPublica';

/** Cartões por grupo antes do "Mostrar mais": a lista de encerrados pode ter centenas. */
const LOTE = 12;

/**
 * A mesma informação do mapa, em lista: acessível a leitor de tela e mais prática no celular.
 * Segue as camadas marcadas na legenda e o período escolhido; sem busca própria.
 */
export function ListaRegistros({ itens, hoje }: { itens: ItemLista[]; hoje: string }) {
  const grupos = agruparLista(itens, hoje);
  const [mostrar, setMostrar] = useState<Record<Momento, number>>({ agora: LOTE, proximos: LOTE, encerrados: LOTE });
  return (
    <div className="flex flex-col gap-10 p-4 lg:p-6">
      {MOMENTOS.map((m) => {
        const lista = grupos[m.valor];
        const visiveis = lista.slice(0, mostrar[m.valor]);
        const id = `lista-${m.valor}`;
        return (
          <section key={m.valor} aria-labelledby={id} className="flex flex-col gap-4">
            <h2 id={id} className="font-display text-2xl font-bold tracking-normal text-tinta-900">
              {m.titulo} <span className="tabular text-base font-semibold text-tinta-500">({lista.length})</span>
            </h2>
            {lista.length === 0 ? (
              <p className="text-sm text-tinta-600">{m.vazio}</p>
            ) : (
              <>
                <ul className="grid gap-3 md:grid-cols-2">
                  {visiveis.map((a) => <CartaoRegistro key={a.chave} a={a} tituloComo="h3" />)}
                </ul>
                {lista.length > visiveis.length && (
                  <button type="button" onClick={() => setMostrar((s) => ({ ...s, [m.valor]: s[m.valor] + LOTE * 2 }))}
                          className="self-start rounded-md border border-tinta-300 bg-white px-4 py-2 text-sm font-semibold text-tinta-800 shadow-sm hover:border-marca-500 hover:text-marca-700">
                    Mostrar mais ({lista.length - visiveis.length} restantes)
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
