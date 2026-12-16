import { Outlet, useLocation } from 'react-router-dom';
import { PAPEL_LABEL, useAuth } from '../lib/auth';
import { itensRestritos } from './Cabecalho';
import { BotaoSair, CascaLateral, type ItemLateral } from './CascaLateral';
import { PublicIcon } from './PublicIcon';
import { NavLink } from 'react-router-dom';
import { Rodape } from './Rodape';

const ICONE: Record<string, ItemLateral['icone']> = {
  '/dashboard': 'chart', '/anatel': 'signal', '/empresas': 'company', '/obras': 'works', '/vistorias': 'switchCamera', '/avisos': 'megaphone', '/acessos': 'lock', '/programacao': 'calendar', '/admin': 'settings',
};

/**
 * Casca da área restrita da Prefeitura: o mesmo menu lateral do portal das empresas. Os itens vêm
 * de `itensRestritos`, que já decide o que cada papel vê.
 */
export function Layout() {
  const { servidor, session, signOut } = useAuth();
  const { pathname } = useLocation();
  const itens = itensRestritos(servidor).map((i) => ({ rotulo: i.rotulo, para: i.para, fim: i.fim, icone: ICONE[i.para] ?? 'file' }));
  const atual = itens.find((i) => pathname === i.para || pathname.startsWith(`${i.para}/`));
  return (
    <CascaLateral
      subtitulo="Prefeitura · SECONSER" rotuloMenu="Menu principal" itens={itens}
      usuario={servidor?.nome ?? session?.user.email} papel={servidor ? PAPEL_LABEL[servidor.papel] : undefined}
      titulo={atual?.rotulo ?? (pathname.startsWith('/minha-conta') ? 'Minha conta' : 'Área restrita')}
      acoesRodape={(compacto) => (
        <>
          <NavLink to="/minha-conta" title={compacto ? 'Minha conta' : undefined}
                   className={({ isActive }) => `mt-1 flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-marca-50 text-marca-700' : 'text-tinta-700 hover:bg-marca-50 hover:text-marca-700'} ${compacto ? 'justify-center' : ''}`}>
            <PublicIcon name="user" className="flex-none" /><span className={compacto ? 'sr-only' : ''}>Minha conta</span>
          </NavLink>
          <BotaoSair compacto={compacto} onSair={() => void signOut()} />
        </>
      )}
      rodapePagina={<Rodape />}
    >
      <Outlet />
    </CascaLateral>
  );
}
