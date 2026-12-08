import { useState, type ComponentProps, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { PublicIcon } from './PublicIcon';
import { BotaoLeitorQr } from './qr/BotaoLeitorQr';

type Icone = ComponentProps<typeof PublicIcon>['name'];
/** Item do menu lateral: `para` vira link de rota; `ancora` vira link para uma seção da página. */
export interface ItemLateral { rotulo: string; icone: Icone; para?: string; ancora?: string; fim?: boolean }

const ITEM = 'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors';
const INATIVO = 'text-tinta-700 hover:bg-marca-50 hover:text-marca-700';
const ATIVO = 'bg-marca-50 text-marca-700 font-semibold';

/**
 * Casca da área restrita (Prefeitura e portal das empresas): menu lateral com ícones, recolhível
 * para só ícones no computador e em gaveta no celular, faixa superior fina e conteúdo.
 */
export function CascaLateral({ subtitulo, rotuloMenu, itens, usuario, papel, acoesRodape, titulo, children, rodapePagina }: {
  subtitulo: string; rotuloMenu: string; itens: ItemLateral[];
  usuario?: ReactNode; papel?: ReactNode; acoesRodape: (compacto: boolean) => ReactNode;
  titulo?: ReactNode; children: ReactNode; rodapePagina?: ReactNode;
}) {
  const [recolhido, setRecolhido] = useState(false);
  const [gaveta, setGaveta] = useState(false);

  const menu = (compacto: boolean) => (
    <nav aria-label={rotuloMenu} className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {itens.map((m) => {
        const conteudo = <><PublicIcon name={m.icone} className="flex-none" /><span className={compacto ? 'sr-only' : ''}>{m.rotulo}</span></>;
        const extra = compacto ? 'justify-center' : '';
        return m.para ? (
          <NavLink key={m.rotulo} to={m.para} end={m.fim} onClick={() => setGaveta(false)} title={compacto ? m.rotulo : undefined}
                   className={({ isActive }) => `${ITEM} ${isActive ? ATIVO : INATIVO} ${extra}`}>{conteudo}</NavLink>
        ) : (
          <a key={m.rotulo} href={`#${m.ancora}`} onClick={() => setGaveta(false)} title={compacto ? m.rotulo : undefined}
             className={`${ITEM} ${INATIVO} ${extra}`}>{conteudo}</a>
        );
      })}
    </nav>
  );
  const rodape = (compacto: boolean) => (
    <div className="border-t border-tinta-200 p-3">
      <div className={`flex items-center gap-3 px-2 py-2 ${compacto ? 'justify-center' : ''}`}>
        <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-marca-50 text-marca-700"><PublicIcon name="user" width={16} height={16} /></span>
        {!compacto && (usuario || papel) && (
          <span className="min-w-0 leading-tight">
            {usuario && <span className="block truncate text-sm font-semibold text-tinta-900">{usuario}</span>}
            {papel && <span className="block text-xs text-tinta-500">{papel}</span>}
          </span>
        )}
      </div>
      {acoesRodape(compacto)}
    </div>
  );
  const marca = (compacto: boolean) => (
    <Link to="/consulta/obras" className={`flex items-center gap-2.5 border-b border-tinta-200 px-4 py-3 ${compacto ? 'justify-center px-2' : ''}`} title="CADEX, Cadastro de Executores">
      <img src="/brasao-niteroi.png" alt="Brasão de Niterói" width={116} height={144} className="h-9 w-auto shrink-0" />
      {!compacto && <span className="min-w-0 leading-tight"><span className="block font-display text-sm font-bold text-tinta-900">CADEX NITERÓI</span><span className="block text-xs text-tinta-500">{subtitulo}</span></span>}
    </Link>
  );

  return (
    <div className="flex min-h-svh bg-tinta-50">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-marca-700">Pular para o conteúdo</a>
      <aside className={`sticky top-0 hidden h-svh flex-none flex-col border-r border-tinta-200 bg-white transition-[width] lg:flex ${recolhido ? 'w-16' : 'w-60'}`}>
        {marca(recolhido)}
        {menu(recolhido)}
        {rodape(recolhido)}
      </aside>

      {gaveta && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fechar menu" className="cadex-gaveta-fundo absolute inset-0 bg-tinta-900/40" onClick={() => setGaveta(false)} />
          <aside className="cadex-gaveta relative flex h-full w-64 flex-col bg-white shadow-xl">
            {marca(false)}
            {menu(false)}
            {rodape(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-tinta-200 bg-white/95 px-4 backdrop-blur">
          <button type="button" className="rounded-md p-2 text-tinta-700 hover:bg-tinta-100 lg:hidden" aria-label="Abrir menu" onClick={() => setGaveta(true)}>
            <PublicIcon name="menu" />
          </button>
          <button type="button" className="hidden rounded-md p-2 text-tinta-700 hover:bg-tinta-100 lg:inline-flex" aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} aria-pressed={recolhido} onClick={() => setRecolhido((v) => !v)}>
            <PublicIcon name="sidebar" />
          </button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-tinta-700">{titulo}</span>
          <BotaoLeitorQr />
        </header>
        <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 lg:px-8">
          {children}
        </main>
        {rodapePagina}
      </div>
    </div>
  );
}

/** Botão de saída do rodapé do menu, compartilhado. */
export function BotaoSair({ compacto, onSair }: { compacto: boolean; onSair: () => void }) {
  return (
    <button type="button" onClick={onSair} title={compacto ? 'Sair' : undefined}
            className={`mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-tinta-700 hover:bg-baixa/10 hover:text-baixa ${compacto ? 'justify-center' : ''}`}>
      <PublicIcon name="logout" className="flex-none" /><span className={compacto ? 'sr-only' : ''}>Sair</span>
    </button>
  );
}
