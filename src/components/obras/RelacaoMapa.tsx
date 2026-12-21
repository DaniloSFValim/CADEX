import { Link } from 'react-router-dom';
import { agruparLista, type ItemLista, type Momento } from '../../lib/listaPublica';
import { linkTexto } from '../ui';

/** Linhas antes do "Ver todos": a relação é um resumo do mapa, a lista completa fica na vista em lista. */
const LIMITE = 6;

const SELO: Record<Momento, { texto: string; classe: string }> = {
  agora: { texto: 'Hoje', classe: 'bg-alta-suave text-alta' },
  proximos: { texto: 'Próximo', classe: 'bg-atencao-suave text-atencao' },
  encerrados: { texto: 'Encerrado', classe: 'bg-tinta-100 text-tinta-700' },
};

/**
 * Relação curta do que está no mapa, logo abaixo dele: o que acontece hoje primeiro, depois o que
 * vem e o que terminou. "Ver no mapa" leva a câmera ao registro na própria página; a lista completa
 * só aparece como link quando há mais do que cabe aqui.
 */
export function RelacaoMapa({ titulo, itens, hoje, vazio, onVer, verTodos }: {
  titulo: string;
  itens: ItemLista[];
  hoje: string;
  vazio: string;
  onVer: (item: ItemLista) => void;
  /** Lista completa: link (entrada) ou ação (mapa em tela cheia, que troca para a vista em lista). */
  verTodos: { href: string } | { onClick: () => void };
}) {
  const grupos = agruparLista(itens, hoje);
  const ordenados = (['agora', 'proximos', 'encerrados'] as const).flatMap((m) => grupos[m].map((item) => ({ item, momento: m })));
  const visiveis = ordenados.slice(0, LIMITE);
  const id = `relacao-${titulo.toLowerCase().replace(/\W+/g, '-')}`;
  const rotuloTodos = `Ver todos os ${itens.length} na lista`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-base font-semibold text-tinta-900">
        {titulo} <span className="tabular font-normal text-tinta-500">({itens.length})</span>
      </h2>
      {itens.length === 0 ? (
        <p className="text-sm text-tinta-600">{vazio}</p>
      ) : (
        <ul className="divide-y divide-tinta-200 rounded-lg border border-tinta-200 bg-white">
          {visiveis.map(({ item, momento }) => (
            <li key={item.chave} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm">
              {/* No celular o texto ocupa a largura toda e "Ver no mapa" vai para a linha de baixo. */}
              <div className="min-w-0 flex-1 basis-full sm:basis-56">
                <p className="flex items-center gap-2 text-xs font-semibold text-tinta-700">
                  <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ backgroundColor: item.cor }} />
                  {item.categoria}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-tinta-900">
                  {item.local}
                  {/* Obra já diz a situação na categoria; serviço ganha o selo de quando acontece, junto ao local. */}
                  {item.alvo?.tipo === 'servico' && (
                    <span className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${SELO[momento].classe}`}>{SELO[momento].texto}</span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-tinta-600">
                  {item.empresa && (item.empresa.codigo
                    ? <Link to={`/consulta/empresa/${encodeURIComponent(item.empresa.codigo)}`} className={linkTexto}>{item.empresa.nome}</Link>
                    : <span className="font-medium text-tinta-800">{item.empresa.nome}</span>)}
                  {item.empresa && <span className="mx-1.5 text-tinta-400">·</span>}
                  {item.meta}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4 font-semibold">
                <button type="button" onClick={() => onVer(item)} aria-label={`Ver no mapa: ${item.local}`} className={linkTexto}>
                  Ver no mapa
                </button>
                {item.licenca && <Link to={item.licenca} className="text-tinta-700 hover:underline">Ver licença</Link>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {itens.length > LIMITE && (
        'href' in verTodos
          ? <Link to={verTodos.href} className={`${linkTexto} self-start text-sm font-semibold`}>{rotuloTodos}</Link>
          : <button type="button" onClick={verTodos.onClick} className={`${linkTexto} self-start text-sm font-semibold`}>{rotuloTodos}</button>
      )}
    </section>
  );
}
