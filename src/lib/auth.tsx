import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { registrarAtividade } from './sessao';
import { supabase } from './supabase';

/** Perfis de servidor. SECONSER: gestor, fiscal e licenciador. CISP: cisp (órgão de apoio, só consulta). */
export type Papel = 'gestor' | 'fiscal' | 'licenciador' | 'cisp';

export const PAPEL_LABEL: Record<Papel, string> = {
  gestor: 'SECONSER · Gestor',
  fiscal: 'SECONSER · Fiscal',
  licenciador: 'SECONSER · Licenciador',
  cisp: 'CISP',
};

/** Gestor ou fiscal: o fiscal faz tudo o que o gestor faz, menos administrar o sistema (contas e configurações). */
export const ehGestao = (papel: Papel | null | undefined) => papel === 'gestor' || papel === 'fiscal';

export interface Servidor {
  nome: string;
  papel: Papel;
  /** Gerencia as contas e os perfis de acesso. */
  administrador: boolean;
  /** Acesso ativo. Desativado, a pessoa não é tratada como servidora. */
  ativo: boolean;
  /** Dados funcionais: saem no documento emitido como responsável pela emissão. */
  matricula: string | null;
  cargo: string | null;
}

/** Conta de empresa (perfil único "empresa"): acesso ao portal das empresas. Não é servidor. */
export interface AcessoEmpresa {
  empresaId: string;
}

/** Verificação em duas etapas (aplicativo autenticador) da sessão atual. */
export interface EstadoMfa {
  /** O gestor só usa o sistema depois do código do aplicativo; o CISP não precisa. */
  exigida: boolean;
  /** O aplicativo já foi cadastrado (fator confirmado). */
  cadastrada: boolean;
  /** Esta sessão já passou pelo código do aplicativo (nível aal2). */
  confirmada: boolean;
  /** Fator a usar no pedido do código. */
  fatorId: string | null;
}

interface AuthState {
  session: Session | null;
  /** O perfil não pôde ser lido (rede, servidor). Diferente de "sem acesso". */
  erroPerfil: boolean;
  mfa: EstadoMfa | null;
  /** Servidor logado, ou null se o usuário não for servidor. */
  servidor: Servidor | null;
  /** Acesso de empresa ativo, ou null. Servidor e empresa não coexistem (o banco impede). */
  empresa: AcessoEmpresa | null;
  /**
   * Conta de empresa ainda com a senha provisória que o gestor entregou: o banco não mostra nenhum
   * dado da empresa até a troca, e a tela pede a nova senha antes do portal.
   */
  senhaProvisoria: boolean;
  /** Lê de novo o perfil (depois de trocar a senha provisória). */
  recarregar: () => void;
  /** Só o gestor (SECONSER) cadastra e altera empresas/inscrições; o CISP consulta. */
  podeEditar: boolean;
  /** Gestor ou licenciador: registra e atualiza licenças de obra. */
  podeLicenciar: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Sai só neste navegador. */
  signOut: () => Promise<void>;
  /** Encerra a sessão em todos os computadores e celulares. */
  signOutTodos: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const ultimoUsuario = useRef<string | null>(null);
  const [servidor, setServidor] = useState<Servidor | null>(null);
  const [empresa, setEmpresa] = useState<AcessoEmpresa | null>(null);
  const [mfa, setMfa] = useState<EstadoMfa | null>(null);
  const [senhaProvisoria, setSenhaProvisoria] = useState(false);
  const carregarPerfil = useRef<((s: Session | null) => Promise<void>) | null>(null);
  const [loading, setLoading] = useState(true);
  const [erroPerfil, setErroPerfil] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async (s: Session | null) => {
      let sv: Servidor | null = null;
      let ea: AcessoEmpresa | null = null;
      let falhou = false;
      let provisoria = false;
      if (s) {
        // Quem é servidor, e com que perfil, vem do banco sob RLS — nunca do
        // navegador. O banco aplica as mesmas regras em cada gravação.
        const { data, error } = await supabase
          .from('servidores').select('nome, papel, administrador, ativo, matricula, cargo').eq('user_id', s.user.id).maybeSingle();
        falhou = Boolean(error);
        const linha = (data as Servidor | null) ?? null;
        // Acesso desativado vale como sem acesso: o banco já recusa tudo, e a tela não finge o contrário.
        sv = linha?.ativo === false ? null : linha;
        // Sem cadastro de servidor, procura o acesso de empresa (portal das empresas).
        if (!sv && !falhou) {
          const { data: vinculo, error: erroVinculo } = await supabase
            .from('empresa_usuarios').select('empresa_id, ativo').eq('user_id', s.user.id).maybeSingle();
          falhou = Boolean(erroVinculo);
          const v = vinculo as { empresa_id: string; ativo: boolean } | null;
          ea = v?.ativo === true ? { empresaId: v.empresa_id } : null;
          if (ea && !falhou) {
            const { data: p, error: erroSenha } = await supabase.rpc('minha_senha_provisoria');
            falhou = Boolean(erroSenha);
            provisoria = p === true;
          }
        }
      }
      let m: EstadoMfa | null = null;
      if (sv || ea) {
        const [nivel, fatores] = await Promise.all([
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
          supabase.auth.mfa.listFactors(),
        ]);
        // `totp` só traz fatores confirmados; um cadastro abandonado no meio não conta.
        const fator = fatores.data?.totp[0] ?? null;
        m = {
          // Empresa também usa verificação em duas etapas: o banco exige aal2 para tudo.
          exigida: sv ? sv.papel !== 'cisp' : true,
          cadastrada: Boolean(fator),
          confirmada: nivel.data?.currentLevel === 'aal2',
          fatorId: fator?.id ?? null,
        };
      }
      if (!cancelled) {
        setServidor(sv); setEmpresa(ea); setMfa(m); setSenhaProvisoria(provisoria); setErroPerfil(falhou); setLoading(false);
      }
    };

    carregarPerfil.current = load;

    supabase.auth.getSession().then(({ data }) => {
      ultimoUsuario.current = data.session?.user.id ?? null;
      setSession(data.session);
      void load(data.session);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s);
      // Voltar para a aba renova o token e emite SIGNED_IN ou TOKEN_REFRESHED
      // com o mesmo usuário. Recarregar nesse momento põe a área em "carregando"
      // e desmonta as telas: o que estava sendo digitado se perde. Só troca de
      // usuário e a confirmação do MFA (MFA_CHALLENGE_VERIFIED) recarregam o perfil. Trocar a senha
      // (USER_UPDATED) também não: a tela mostra "Senha trocada" e chama `recarregar` se precisar.
      const mesmoUsuario = s?.user.id === ultimoUsuario.current;
      if (mesmoUsuario && (evento === 'SIGNED_IN' || evento === 'TOKEN_REFRESHED' || evento === 'INITIAL_SESSION'
        || evento === 'USER_UPDATED')) return;
      ultimoUsuario.current = s?.user.id ?? null;
      setLoading(true);
      void load(s);
    });

    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  const value = useMemo<AuthState>(() => ({
    session, erroPerfil, servidor, empresa, mfa, loading, podeEditar: ehGestao(servidor?.papel),
    podeLicenciar: ehGestao(servidor?.papel) || servidor?.papel === 'licenciador',
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      registrarAtividade();
    },
    // O padrão do Supabase é 'global'; "Sair" encerra só este navegador.
    signOut: async () => { await supabase.auth.signOut({ scope: 'local' }); },
    signOutTodos: async () => {
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) throw error;
    },
    senhaProvisoria,
    recarregar: () => {
      void supabase.auth.getSession().then(({ data }) => {
        setLoading(true);
        return carregarPerfil.current?.(data.session);
      });
    },
  }), [session, erroPerfil, servidor, empresa, mfa, loading, senhaProvisoria]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth fora de AuthProvider');
  return ctx;
}
