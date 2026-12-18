import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PAPEL_LABEL, ehGestao, useAuth, type Servidor } from '../lib/auth';
import { FaixaMarca, type ItemMenu } from './FaixaMarca';
import { PublicIcon } from './PublicIcon';
import { Button } from './ui';
import { BotaoLeitorQr } from './qr/BotaoLeitorQr';

export type { ItemMenu };

/** Menu da área restrita, conforme o papel de quem está conectado. */
export function itensRestritos(servidor: Servidor | null | undefined): ItemMenu[] {
  const isGestor = ehGestao(servidor?.papel);
  if (servidor?.papel === 'licenciador') {
    return [
      { rotulo: 'Obras', para: '/obras', fim: true },
    ];
  }
  return [
    { rotulo: 'Painel', para: '/dashboard' },
    ...(isGestor ? [{ rotulo: 'Anatel', para: '/anatel' }] : []),
    { rotulo: 'Empresas', para: '/empresas', fim: true },
    { rotulo: 'Obras', para: '/obras' },
    { rotulo: 'Programação', para: '/programacao' },
    ...(isGestor ? [{ rotulo: 'Vistorias', para: '/vistorias' }, { rotulo: 'Avisos', para: '/avisos' }, { rotulo: 'Acessos', para: '/acessos' }] : []),
    ...(servidor?.administrador ? [{ rotulo: 'Administração', para: '/admin' }] : []),
  ];
}

/** Quem está conectado e a saída, à direita da faixa. */
export function UsuarioSaida() {
  const { servidor, session, signOut } = useAuth();
  return (
    <>
      <Link to="/minha-conta" className="hidden text-right leading-tight hover:underline sm:block" title="Minha conta: trocar senha">
        <span className="block font-semibold">{servidor?.nome ?? session?.user.email}</span>
        {servidor && <span className="block text-xs cadex-account">{PAPEL_LABEL[servidor.papel]}</span>}
      </Link>
      <Button variant="secondary" className="px-3! py-1.5!" onClick={() => void signOut()}>Sair</Button>
    </>
  );
}

/** Entrada da área restrita para quem não está conectado; no celular vira só o cadeado (o rótulo fica para leitor de tela). */
const AREA_RESTRITA = (
  <Link to="/entrar" className="cadex-access">
    <PublicIcon name="lock" /><span className="cadex-access-rotulo">Área restrita</span>
  </Link>
);

/** Entrada do portal das empresas (entrar ou pedir acesso); no celular vira só o ícone, como o cadeado. */
const ACESSO_EMPRESAS = (
  <Link to="/empresa/entrar" className="cadex-access cadex-access-empresa">
    <PublicIcon name="company" /><span className="cadex-access-rotulo">Acesso empresas</span>
  </Link>
);

/**
 * Cabeçalho das páginas públicas. Quem está conectado vê o mesmo menu e a
 * mesma saída da área restrita, em qualquer página. Quem não está vê a
 * entrada do portal das empresas e a da área restrita. Com `itens` ou `direita`, a página define o
 * cabeçalho (usado na tela de verificação em duas etapas).
 */
export function Cabecalho({ itens, direita }: { itens?: ItemMenu[]; direita?: ReactNode } = {}) {
  const { servidor, session } = useAuth();
  const { pathname } = useLocation();
  // Na própria tela de entrada (dos servidores ou do portal), o link dela repetiria a página aberta.
  const entrada = (
    <>
      {pathname !== '/empresa/entrar' && ACESSO_EMPRESAS}
      {pathname !== '/entrar' && AREA_RESTRITA}
    </>
  );
  if (itens || direita) return <FaixaMarca itens={itens ?? []} direita={direita ?? entrada} />;
  if (session && servidor) return <FaixaMarca itens={itensRestritos(servidor)} direita={<><BotaoLeitorQr /><UsuarioSaida /></>} />;
  return <FaixaMarca itens={[]} direita={<><BotaoLeitorQr />{entrada}</>} />;
}
