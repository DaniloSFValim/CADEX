import { Link } from 'react-router-dom';
import { linkTexto } from '../ui';

export interface DadosCartao {
  chave: string; categoria: string; cor: string; local: string; descricao: string; meta: string; mapa: string; licenca?: string;
  /** Executora (ou quem comunicou o serviço); com código, liga à ficha pública da empresa. */
  empresa?: { nome: string; codigo?: string };
}

/**
 * Cartão de um registro público (o do "Agora na cidade"): bolinha da cor do mapa, local, descrição,
 * empresa e "Ver no mapa" cobrindo o cartão. Na lista agrupada o local é um h3; na entrada, texto.
 */
export function CartaoRegistro({ a, tituloComo = 'p' }: { a: DadosCartao; tituloComo?: 'p' | 'h3' }) {
  const Titulo = tituloComo;
  return (
    <li className="relative flex flex-col rounded-superficie border border-tinta-200 bg-white p-5 transition-colors hover:border-marca-500 hover:bg-marca-50/40 focus-within:border-marca-500">
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-tinta-700">
        <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ backgroundColor: a.cor }} />
        {a.categoria}
      </span>
      <Titulo className="mt-2 font-semibold leading-snug text-tinta-900">{a.local}</Titulo>
      <p className="mt-1 line-clamp-2 text-sm text-tinta-700">{a.descricao}</p>
      {a.empresa && (
        <p className="mt-2 text-sm text-tinta-700">
          <span className="text-tinta-500">Empresa: </span>
          {a.empresa.codigo
            ? <Link to={`/consulta/empresa/${encodeURIComponent(a.empresa.codigo)}`} className={`${linkTexto} relative z-10`}>{a.empresa.nome}</Link>
            : <span className="font-medium text-tinta-900">{a.empresa.nome}</span>}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 text-sm">
        <span className="text-xs text-tinta-500">{a.meta}</span>
        <span className="flex gap-4 font-semibold">
          <Link to={a.mapa} className={`${linkTexto} after:absolute after:inset-0 after:rounded-superficie after:content-['']`}>Ver no mapa</Link>
          {a.licenca && <Link to={a.licenca} className="relative z-10 text-tinta-700 hover:underline">Ver licença</Link>}
        </span>
      </div>
    </li>
  );
}
