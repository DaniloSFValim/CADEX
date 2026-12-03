import { useRef, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAbaAtivaVisivel } from './useAbaAtivaVisivel';

export interface ItemMenu { rotulo: string; para: string; fim?: boolean }

/** Shared identity; role-specific menu items remain supplied by the caller. */
export function FaixaMarca({ itens, direita }: { itens: ItemMenu[]; direita?: ReactNode }) {
  const menu = useRef<HTMLElement>(null);
  useAbaAtivaVisivel(menu);
  const publicos: ItemMenu[] = [
    { rotulo: 'Mapa da cidade', para: '/consulta/mapa' },
    { rotulo: 'Obras e serviços', para: '/consulta/obras', fim: true },
    { rotulo: 'Empresas executoras', para: '/consulta', fim: true },
  ];
  const navegacao = itens.length > 0 ? itens : publicos;
  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-action">Pular para o conteúdo</a>
      <header className="cadex-brand">
        <div className="cadex-brand-inner">
          <Link to="/consulta/obras" className="flex min-w-0 flex-1 items-center gap-3" title="CADEX, Cadastro de Executores">
            <img src="/brasao-niteroi.png" alt="Brasão de Niterói" width={260} height={322} className="h-12 w-auto shrink-0" />
            <span className="min-w-0">
              <span className="cadex-brand-name block">CADEX NITERÓI</span>
              <span className="cadex-brand-subtitle block">Cadastro de Executores de Obras e Serviços em Vias Públicas</span>
              <span className="cadex-brand-subtitle hidden sm:block">Prefeitura de Niterói — SECONSER — Fiscalização de Serviços Concedidos</span>
            </span>
          </Link>
          {direita && <div className="flex shrink-0 items-center gap-3 text-sm">{direita}</div>}
          <nav ref={menu} className="cadex-menu" aria-label={itens.length > 0 ? 'Menu principal' : 'Navegação pública'}>
            <ul>{navegacao.map((i) => <li key={i.para}><NavLink to={i.para} end={i.fim}>{i.rotulo}</NavLink></li>)}</ul>
          </nav>
        </div>
      </header>
    </>
  );
}
