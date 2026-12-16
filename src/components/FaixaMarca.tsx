import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { PublicIcon } from './PublicIcon';
import { useAbaAtivaVisivel } from './useAbaAtivaVisivel';

export interface ItemMenu { rotulo: string; para: string; fim?: boolean }

/** Shared identity; role-specific menu items remain supplied by the caller. */
export function FaixaMarca({ itens, direita }: { itens: ItemMenu[]; direita?: ReactNode }) {
  const menu = useRef<HTMLElement>(null);
  useAbaAtivaVisivel(menu);
  const publicos: ItemMenu[] = [
    { rotulo: 'Obras na cidade', para: '/consulta/obras' },
    { rotulo: 'Serviços nas vias', para: '/consulta/servicos' },
    { rotulo: 'Empresas executoras', para: '/consulta', fim: true },
  ];
  const navegacao = itens.length > 0 ? itens : publicos;
  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-action">Pular para o conteúdo</a>
      <header className="cadex-brand">
        <div className="cadex-brand-inner">
          <Link to="/consulta/obras" className="flex min-w-0 flex-1 items-center gap-3" title="CADEX, Cadastro de Executores">
            <img src="/brasao-niteroi.png" alt="Brasão de Niterói" width={116} height={144} className="h-10 w-auto shrink-0 sm:h-12" />
            <span className="min-w-0">
              <span className="cadex-brand-name block">CADEX NITERÓI</span>
              <span className="cadex-brand-subtitle">Prefeitura de Niterói · SECONSER</span>
            </span>
          </Link>
          {direita && <div className="flex shrink-0 items-center gap-3 text-sm">{direita}</div>}
          <nav ref={menu} className="cadex-menu" aria-label={itens.length > 0 ? 'Menu principal' : 'Navegação pública'}>
            <ul style={{ '--cadex-menu-colunas': Math.min(navegacao.length, 3) } as CSSProperties}>{navegacao.map((i) => <li key={i.para}><NavLink to={i.para} end={i.fim}>{itens.length === 0 && <PublicIcon name={i.para === '/consulta' ? 'company' : i.para === '/consulta/servicos' ? 'calendar' : 'map'} />}{i.rotulo}</NavLink></li>)}</ul>
          </nav>
        </div>
      </header>
    </>
  );
}
