import { createHash, randomBytes } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import type { Empresa } from '../../src/lib/empresas';
import type { LicencaComTrechos } from '../../src/lib/licencas';
import type { Orgao } from '../../src/lib/orgaos';
import type { Conta } from '../../src/lib/contas';
import type { EventoAuditoria } from '../../src/lib/auditoria';
import { empresasPadrao, uuid } from './dados';

/** Dificuldade do captcha nos testes: baixa, para não pesar (produção usa 18 bits). */
const BITS_E2E = 4;

// ---------------------------------------------------------------------
// Supabase simulado, em memória. A aplicação roda de verdade no navegador
// e fala com um endereço que ninguém atende; este arquivo responde no lugar,
// guardando o estado (uma empresa desativada continua desativada ao
// recarregar a lista) e registrando cada chamada que a tela fez, para os
// testes conferirem o que foi enviado ao backend, e não só o que se vê.
//
// Só simula o que as telas testadas usam. Chamada que ninguém simulou
// devolve lista vazia e fica em `semSimulacao`, para o teste decidir se isso
// importa.
// ---------------------------------------------------------------------

export const SB = 'http://localhost:54321';

export type Perfil = 'gestor' | 'cisp' | 'licenciador';

export interface Cenario {
  perfil: Perfil;
  administrador: boolean;
  empresas: Empresa[];
  licencas: LicencaComTrechos[];
  orgaos: Orgao[];
  contas: Conta[];
  auditoria: EventoAuditoria[];
  /** Documentos oficiais emitidos (tabela documentos_oficiais). */
  documentos: Record<string, unknown>[];
  /** Comunicações prévias de serviço programado (tabela comunicacoes_servico). */
  comunicacoes?: Record<string, unknown>[];
  /** Programações semanais de serviços (tabela programacoes_semanais). */
  programacoes?: Record<string, unknown>[];
  /** Acessos de empresa ao portal (tabela empresa_usuarios). */
  representantes?: Record<string, unknown>[];
  /** Pedidos de acesso das empresas ao portal (tabela solicitacoes_acesso). */
  solicitacoes?: Record<string, unknown>[];
  /** A conta de empresa ainda está com a senha provisória (rpc minha_senha_provisoria). */
  senhaProvisoria?: boolean;
  /** Quem entra é representante de empresa (sem cadastro de servidor): só vê a própria empresa. */
  acessoEmpresa?: { empresa_id: string; papel: 'representante' | 'operador'; nome: string; email: string; ativo?: boolean };
  /** Obras e serviços sem licença (tabela intervencoes_sem_licenca). */
  semLicenca?: Record<string, unknown>[];
  /** Obras públicas sem licença como o público as lê (view intervencoes_publicas). */
  intervencoesPublicas?: Record<string, unknown>[];
  /** Catálogo de tipos (tabela tipos_intervencao). Sem ele, vale o catálogo padrão de viário. */
  tipos?: Record<string, unknown>[];
  /** Suspensões e pedidos de correção gravados pela tela durante o teste. */
  suspensoes?: Record<string, unknown>[];
  pedidos?: Record<string, unknown>[];
  /** Avisos do banner da página inicial (tabela avisos_publicos). */
  avisos?: Record<string, unknown>[];
  /** Emissões de RVC conferíveis pelo código (rpc verificar_rvc), indexadas pelo código. */
  rvcs?: Record<string, Record<string, unknown>>;
  /** Hashes dos PDFs registrados por código de documento oficial (conferência de arquivo). */
  arquivosDocumento?: Record<string, string[]>;
  /** Emissões de licença registradas: hash do arquivo por código público da licença. */
  emissoesLicenca?: { id: string; licenca_id: string; codigo: string; emitida_em: string; hash_arquivo: string | null }[];
}

export interface Chamada {
  metodo: string;
  /** Caminho depois de /rest/v1 ou /auth/v1, ex.: "licencas", "rpc/admin_definir_ativo". */
  caminho: string;
  /** Parâmetros da URL já decodificados. */
  consulta: URLSearchParams;
  corpo: unknown;
}

export interface Backend {
  estado: Cenario;
  chamadas: Chamada[];
  semSimulacao: string[];
  /** Chamadas a um caminho (e método, se dado). */
  de(caminho: string, metodo?: string): Chamada[];
  /** Faz as leituras daquela tabela falharem (HTTP 500) até `restaurar`. */
  falhar(tabela: string): void;
  restaurar(tabela: string): void;
  /** A próxima chamadas à função de borda (admin-contas) respondem com este erro, até passar `null`. */
  funcaoComErro(mensagem: string | null): void;
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ID_USUARIO = uuid(900);

function sessao(email: string) {
  // Token com o nível aal2 (a verificação em duas etapas já feita); a aplicação lê o nível do próprio token.
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID_USUARIO, aal: 'aal2', role: 'authenticated', exp: 4102444800 })}.sig`;
  const user = {
    id: ID_USUARIO, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {},
    factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }], created_at: '2026-01-01T00:00:00Z',
  };
  return { user, session: { access_token: jwt, refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user } };
}

const contaVoce = (administrador: boolean, perfil: Perfil): Conta => ({
  user_id: ID_USUARIO, email: 'voce@teste', nome: 'Você', papel: perfil, administrador, ativo: true,
  criado_em: '2026-01-01T00:00:00Z', ultimo_acesso: '2026-10-12T10:00:00Z', mfa_ativa: true,
  matricula: MATRICULA_VOCE, cargo: CARGO_VOCE,
});

/** Dados funcionais do servidor logado: saem nos documentos emitidos pelo mock. */
const MATRICULA_VOCE = '000.100-0';
const CARGO_VOCE = 'Fiscal de Serviços Concedidos';

/** Filtros do PostgREST que as telas usam: coluna=eq.valor, as comparações de data, ilike e or de texto. */
function filtrar<T extends Record<string, unknown>>(linhas: T[], q: URLSearchParams): T[] {
  return linhas.filter((l) => {
    for (const [k, v] of q) {
      if (['select', 'order', 'offset', 'limit'].includes(k)) continue;
      // or=(campo.ilike.*termo*,...) ou or=(campo.eq.valor,...): basta uma das colunas bater.
      if (k === 'or') {
        const bate = v.replace(/^\(|\)$/g, '').split(',').some((t) => {
          const m = t.match(/^(\w+)\.(ilike|eq)\.(.*)$/);
          if (!m) return false;
          if (m[2] === 'eq') return String(l[m[1]]) === m[3];
          return String(l[m[1]] ?? '').toLowerCase().includes(m[3].replace(/\*/g, '').toLowerCase());
        });
        if (!bate) return false;
        continue;
      }
      const [op, ...resto] = v.split('.');
      const val = resto.join('.');
      const campo = l[k];
      if (op === 'eq' && String(campo) !== val) return false;
      if (op === 'ilike' && !String(campo ?? '').toLowerCase().includes(val.replace(/\*/g, '').toLowerCase())) return false;
      if (op === 'is' && val === 'null' && campo != null) return false;
      if (op === 'not' && val === 'is.null' && campo == null) return false;
      if (op === 'gte' && String(campo) < val) return false;
      if (op === 'lte' && String(campo) > val) return false;
    }
    return true;
  });
}

export async function instalarBackend(page: Page, parcial: Partial<Cenario> = {}): Promise<Backend> {
  const estado: Cenario = {
    perfil: 'gestor', administrador: false, empresas: empresasPadrao(), licencas: [], orgaos: [], contas: [], auditoria: [], documentos: [],
    ...parcial,
  };
  const chamadas: Chamada[] = [];
  const semSimulacao: string[] = [];
  const falhas = new Set<string>();
  let erroFuncao: string | null = null;
  const usados = new Set<string>();
  const { user, session } = sessao('voce@teste');

  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['sb-localhost-auth-token', JSON.stringify(session)] as const);

  await page.route(`${SB}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const caminho = url.pathname.replace(/^\/(rest|auth)\/v1\//, '').replace(/^\//, '');
    const unico = (req.headers().accept ?? '').includes('vnd.pgrst.object');
    const contaExata = (req.headers().prefer ?? '').includes('count=exact');
    const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' };
    const responder = (corpo: unknown, extra: Record<string, string> = {}) =>
      route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, ...extra }, body: JSON.stringify(corpo) });
    const vazio = () => route.fulfill({ status: 204, headers: CORS });
    const falha = () => route.fulfill({ status: 500, contentType: 'application/json', headers: CORS, body: JSON.stringify({ message: 'Falha simulada do servidor.' }) });

    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    }
    let corpo: unknown = null;
    try { corpo = req.postData() ? JSON.parse(req.postData()!) : null; } catch { corpo = req.postData(); }
    chamadas.push({ metodo: req.method(), caminho, consulta: url.searchParams, corpo });

    /** Lista com paginação e contagem, e objeto único quando a tela pede um só. */
    const lista = (linhas: Record<string, unknown>[]) => {
      const dados = filtrar(linhas, url.searchParams);
      if (unico) return dados[0] ? responder(dados[0]) : route.fulfill({ status: 406, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: 'Nenhuma linha.' }) });
      const ini = Number(url.searchParams.get('offset') ?? '0');
      const lim = Number(url.searchParams.get('limit') ?? '1000');
      const pagina = dados.slice(ini, ini + lim);
      return responder(pagina, contaExata ? { 'content-range': `${pagina.length ? `${ini}-${ini + pagina.length - 1}` : '*'}/${dados.length}` } : {});
    };

    if (req.method() === 'GET' && falhas.has(caminho)) return falha();

    if (caminho === 'user') {
      // Trocar a senha (PUT /auth/v1/user) troca o hash: a senha deixa de ser a provisória.
      if (req.method() === 'PUT') estado.senhaProvisoria = false;
      return responder(user);
    }
    // Pedido de acesso das empresas e senha provisória (migração 20261218120000).
    if (caminho === 'rpc/minha_senha_provisoria') return responder(estado.senhaProvisoria === true);
    // Pedido público: a Edge Function emite o desafio do captcha próprio, confere a solução e grava
    // (migração 20261220140000). Aqui a dificuldade é baixa, mas a conferência do hash é a de verdade.
    if (caminho === 'functions/v1/pedido-acesso') {
      const c = corpo as { acao?: string; captcha?: { desafio?: string; nonce?: string } };
      if (c?.acao === 'desafio') {
        const expira = Math.floor(Date.now() / 1000) + 600;
        return responder({ desafio: `v1.${expira}.${'a'.repeat(32)}.${BITS_E2E}.${randomBytes(32).toString('hex')}`, bits: BITS_E2E, expira });
      }
      const { desafio, nonce } = c?.captcha ?? {};
      const hash = desafio && nonce ? createHash('sha256').update(`${desafio}:${nonce}`).digest() : null;
      if (!hash || hash[0] >> (8 - BITS_E2E) !== 0 || usados.has(desafio!)) {
        return route.fulfill({ status: 400, contentType: 'application/json', headers: CORS,
          body: JSON.stringify({ erro: 'Não foi possível confirmar a verificação contra robôs. Envie o pedido de novo.' }) });
      }
      usados.add(desafio!);
      return responder({ ok: true });
    }
    if (caminho === 'solicitacoes_acesso') {
      return lista((estado.solicitacoes ?? []).map((x) => {
        const e = estado.empresas.find((y) => y.id === x.empresa_id);
        return { ...x, empresas: e ? { razao_social: e.razao_social, codigo_cadex: e.codigo_cadex, email: e.email } : null };
      }));
    }
    if (caminho === 'rpc/recusar_solicitacao_acesso') {
      const { p_id, p_motivo } = corpo as { p_id: string; p_motivo: string };
      estado.solicitacoes = (estado.solicitacoes ?? []).map((x) => (x.id === p_id
        ? { ...x, situacao: 'recusada', motivo: p_motivo, decidida_em: new Date().toISOString() } : x));
      return responder(null);
    }
    if (caminho === 'servidores' && estado.acessoEmpresa) {
      return unico ? route.fulfill({ status: 406, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: 'Nenhuma linha.' }) }) : responder([]);
    }
    if (caminho === 'servidores') {
      const linha = {
        nome: 'Você', papel: estado.perfil, administrador: estado.administrador, ativo: true,
        matricula: MATRICULA_VOCE, cargo: CARGO_VOCE,
      };
      return responder(unico ? linha : [linha]);
    }
    if (caminho === 'empresas') {
      if (req.method() === 'PATCH') {
        const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
        estado.empresas = estado.empresas.map((e) => (e.id === id ? { ...e, ...(corpo as object) } : e));
        return vazio();
      }
      // Representante só enxerga a própria empresa (RLS).
      const visiveis = estado.acessoEmpresa ? estado.empresas.filter((e) => e.id === estado.acessoEmpresa!.empresa_id) : estado.empresas;
      return lista(visiveis as unknown as Record<string, unknown>[]);
    }
    if (caminho === 'empresa_usuarios' && estado.acessoEmpresa && req.method() === 'GET') {
      const a = estado.acessoEmpresa;
      return lista([{ user_id: ID_USUARIO, empresa_id: a.empresa_id, papel: a.papel, ativo: a.ativo ?? true, nome: a.nome, email: a.email }]);
    }
    if (caminho === 'empresa_licencas') {
      const emp = estado.acessoEmpresa?.empresa_id ?? '';
      const visiveis = estado.licencas.filter((l) => l.executora_id === emp || l.contratante_id === emp);
      return lista(visiveis.map((l) => ({
        id: l.id, numero: l.numero, escopo: l.escopo, setor: l.setor, tipo_intervencao: l.tipo_intervencao, situacao: l.situacao,
        inicio_previsto: l.inicio_previsto, fim_previsto: l.fim_previsto, validade_ate: l.validade_ate,
        executa: l.executora_id === emp, contrata: l.contratante_id === emp,
      })) as unknown as Record<string, unknown>[]);
    }
    if (caminho === 'licencas') return lista(estado.licencas as unknown as Record<string, unknown>[]);
    if (caminho === 'tipos_intervencao') {
      const padrao = [
        { setor: 'telecom', codigo: 'vala', rotulo: 'Abertura de vala', ativo: true },
        { setor: 'viario', codigo: 'vala', rotulo: 'Abertura de vala', ativo: true },
        { setor: 'viario', codigo: 'bicicletario', rotulo: 'Bicicletário', ativo: true },
        { setor: 'viario', codigo: 'outros', rotulo: 'Outros (descrever)', ativo: true },
      ].map((t, i) => ({ ...t, id: uuid(8001 + i), fonte: 'Catálogo de teste', atualizado_em: '2026-10-14' }));
      return lista(estado.tipos ?? padrao);
    }
    if (caminho === 'licenca_suspensoes' || caminho === 'licenca_pedidos_correcao') {
      const linhas = (caminho === 'licenca_suspensoes' ? estado.suspensoes : estado.pedidos) ?? [];
      const lid = (url.searchParams.get('licenca_id') ?? '').replace('eq.', '');
      return lista(linhas.filter((x) => x.licenca_id === lid));
    }
    if (caminho === 'intervencoes_publicas') return lista(estado.intervencoesPublicas ?? []);
    if (caminho === 'comunicacoes_publicas') {
      // Como a view: sem responsável, protocolo, placas nem dados internos.
      return lista((estado.comunicacoes ?? []).map(({ responsavel: _r, protocolo_cisp: _p, placas: _pl, empresa_id: _e, ...c }) =>
        ({ ...c, razao_social: 'Empresa de teste', codigo_cadex: 'CADEX-TST-0001' })));
    }
    if (caminho === 'comunicacoes_servico') {
      if (req.method() === 'POST') {
        // Lote: um pedido com várias linhas entra inteiro; a tela recebe 201 sem corpo.
        const linhas = Array.isArray(corpo) ? corpo : [corpo];
        // Como o gatilho do banco: programado nasce "previsto"; emergência, executada.
        const novas = linhas.map((l, i) => ({
          id: uuid(9600 + (estado.comunicacoes?.length ?? 0) + i + 1), comunicado_em: new Date().toISOString(),
          programacao_id: null, remarcada_de: null, execucao_em: null, execucao_motivo: null, ...(l as object),
          execucao: (l as { tipo?: string }).tipo === 'emergencia' ? 'executada' : 'prevista',
        }));
        estado.comunicacoes = [...(estado.comunicacoes ?? []), ...novas];
        return vazio();
      }
      // Empresa só vê as próprias (RLS); servidor vê todas, com a empresa e a programação embutidas.
      if (estado.acessoEmpresa) {
        const emp = (url.searchParams.get('empresa_id') ?? '').replace('eq.', '');
        return lista((estado.comunicacoes ?? []).filter((x) => x.empresa_id === emp));
      }
      const daEmpresa = (url.searchParams.get('empresa_id') ?? '').replace('eq.', '');
      return lista((estado.comunicacoes ?? []).filter((x) => !daEmpresa || x.empresa_id === daEmpresa).map((c) => {
        const e = estado.empresas.find((y) => y.id === c.empresa_id);
        const p = (estado.programacoes ?? []).find((y) => y.id === c.programacao_id);
        return { ...c, empresas: e ? { razao_social: e.razao_social, codigo_cadex: e.codigo_cadex } : null,
          programacoes_semanais: p ? { enviada_em: p.enviada_em } : null };
      }));
    }
    // Painel da programação (servidores): uma linha por empresa de telecom ativa, como painel_programacao.
    if (caminho === 'rpc/painel_programacao') {
      const semana = (corpo as { p_semana: string }).p_semana;
      const hoje = new Date().toISOString().slice(0, 10);
      const quinta = new Date(`${semana}T12:00:00Z`); quinta.setUTCDate(quinta.getUTCDate() - 4);
      const prazo = `${quinta.toISOString().slice(0, 10)}T23:59:59-03:00`;
      return responder(estado.empresas
        .filter((e) => e.ativa && (e.setores ?? []).includes('telecom'))
        .map((e) => {
          const p = (estado.programacoes ?? []).find((y) => y.empresa_id === e.id && y.semana_inicio === semana);
          const itens = (estado.comunicacoes ?? []).filter((c) => p && c.programacao_id === p.id);
          return {
            empresa_id: e.id, razao_social: e.razao_social, codigo_cadex: e.codigo_cadex,
            com_acesso: (estado.representantes ?? []).some((r) => r.empresa_id === e.id && r.ativo !== false),
            programacao_id: p?.id ?? null, enviada_em: p?.enviada_em ?? null, fora_do_prazo: p?.fora_do_prazo ?? null, prazo,
            itens: itens.length,
            confirmacoes_vencidas: itens.filter((c) => c.execucao === 'prevista' && String(c.confirmar_ate ?? '9999') < hoje).length,
          };
        })
        .sort((a, b) => a.razao_social.localeCompare(b.razao_social)));
    }
    if (caminho === 'programacoes_semanais') {
      return lista(estado.programacoes ?? []);
    }
    // Programação semanal: as funções do banco, na forma mínima que a tela usa (migração 20261217120000).
    if (caminho === 'rpc/abrir_programacao') {
      const emp = estado.acessoEmpresa?.empresa_id;
      const semana = (corpo as { p_semana: string }).p_semana;
      const achada = (estado.programacoes ?? []).find((p) => p.empresa_id === emp && p.semana_inicio === semana);
      if (achada) return responder(achada.id);
      const nova = { id: uuid(9700 + (estado.programacoes?.length ?? 0) + 1), empresa_id: emp, semana_inicio: semana,
        aberta_em: new Date().toISOString(), enviada_em: null, fora_do_prazo: null };
      estado.programacoes = [...(estado.programacoes ?? []), nova];
      return responder(nova.id);
    }
    if (caminho === 'rpc/enviar_programacao') {
      const id = (corpo as { p_id: string }).p_id;
      const agora = new Date().toISOString();
      estado.programacoes = (estado.programacoes ?? []).map((p) => {
        if (p.id !== id) return p;
        const quinta = new Date(`${String(p.semana_inicio)}T12:00:00`); quinta.setDate(quinta.getDate() - 4);
        const d = new Date(); const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const q = `${quinta.getFullYear()}-${String(quinta.getMonth() + 1).padStart(2, '0')}-${String(quinta.getDate()).padStart(2, '0')}`;
        return { ...p, enviada_em: agora, fora_do_prazo: hoje > q };
      });
      estado.comunicacoes = (estado.comunicacoes ?? []).map((c) => (c.programacao_id === id ? { ...c, comunicado_em: agora } : c));
      return responder(agora);
    }
    if (caminho === 'rpc/remover_item_programacao') {
      const id = (corpo as { p_id: string }).p_id;
      estado.comunicacoes = (estado.comunicacoes ?? []).filter((c) => c.id !== id);
      return vazio();
    }
    if (caminho === 'rpc/confirmar_execucao') {
      const c = corpo as { p_id: string; p_execucao: string; p_motivo: string | null; p_novo_inicio: string | null; p_novo_fim: string | null };
      const original = (estado.comunicacoes ?? []).find((x) => x.id === c.p_id);
      let novaId: string | null = null;
      if (original && c.p_execucao === 'adiada') {
        novaId = uuid(9800 + (estado.comunicacoes?.length ?? 0) + 1);
        estado.comunicacoes = [...(estado.comunicacoes ?? []), {
          ...original, id: novaId, programacao_id: null, remarcada_de: original.id, execucao: 'prevista', execucao_em: null,
          execucao_motivo: null, confirmar_ate: null, inicio_previsto: c.p_novo_inicio, fim_previsto: c.p_novo_fim,
          comunicado_em: new Date().toISOString(),
        }];
      }
      estado.comunicacoes = (estado.comunicacoes ?? []).map((x) => (x.id === c.p_id
        ? { ...x, execucao: c.p_execucao, execucao_motivo: c.p_motivo, execucao_em: new Date().toISOString() } : x));
      return responder(novaId);
    }
    if (caminho === 'empresa_usuarios') {
      if (req.method() === 'PATCH') {
        const uid = (url.searchParams.get('user_id') ?? '').replace('eq.', '');
        estado.representantes = (estado.representantes ?? []).map((x) => (x.user_id === uid ? { ...x, ...(corpo as object) } : x));
        return vazio();
      }
      const comEmpresa = (estado.representantes ?? []).map((x) => ({
        ...x,
        empresas: estado.empresas.find((e) => e.id === x.empresa_id) ? { razao_social: estado.empresas.find((e) => e.id === x.empresa_id)!.razao_social, codigo_cadex: estado.empresas.find((e) => e.id === x.empresa_id)!.codigo_cadex } : null,
      }));
      return lista(comEmpresa);
    }
    if (caminho === 'intervencoes_sem_licenca') {
      if (req.method() === 'POST') {
        const nova = { id: uuid(9000 + (estado.semLicenca?.length ?? 0) + 1), ...(corpo as object), atualizado_em: new Date().toISOString() };
        estado.semLicenca = [...(estado.semLicenca ?? []), nova];
        return vazio();
      }
      if (req.method() === 'PATCH') {
        const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
        estado.semLicenca = (estado.semLicenca ?? []).map((x) => (x.id === id ? { ...x, ...(corpo as object) } : x));
        return vazio();
      }
      return lista(estado.semLicenca ?? []);
    }
    if (caminho === 'avisos_publicos') {
      if (req.method() === 'POST') {
        const n = (estado.avisos ?? []).length;
        const agora = new Date().toISOString();
        estado.avisos = [...(estado.avisos ?? []), { id: uuid(9800 + n + 1), ...(corpo as object), encerrado_em: null, criado_em: agora, atualizado_em: agora }];
        return vazio();
      }
      if (req.method() === 'PATCH') {
        // Como o gatilho do banco: o encerramento grava a hora do servidor.
        const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
        const mudanca = { ...(corpo as Record<string, unknown>) };
        if (mudanca.encerrado_em) mudanca.encerrado_em = new Date().toISOString();
        estado.avisos = (estado.avisos ?? []).map((x) => (x.id === id ? { ...x, ...mudanca, atualizado_em: new Date().toISOString() } : x));
        return vazio();
      }
      return lista(estado.avisos ?? []);
    }
    if (caminho === 'orgaos_publicos') return lista(estado.orgaos as unknown as Record<string, unknown>[]);
    if (caminho === 'auditoria') return lista(estado.auditoria as unknown as Record<string, unknown>[]);
    if (['vinculos', 'responsaveis_tecnicos', 'documentos', 'tipos_documento', 'funcionarios', 'veiculos', 'licencas_correcoes'].includes(caminho)) return responder([]);

    if (caminho === 'rpc/admin_listar_contas') return responder([contaVoce(estado.administrador, estado.perfil), ...estado.contas]);
    if (caminho === 'rpc/admin_vinculos_da_conta') {
      return responder({ eventos_auditoria: 7, documentos_enviados: 2, mudancas_de_situacao: 0, licencas_excluidas: 0 });
    }
    if (caminho === 'functions/v1/admin-contas') {
      if (erroFuncao) return route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ erro: erroFuncao }) });
      const { acao, user_id } = corpo as { acao: string; user_id: string };
      if (acao === 'excluir') estado.contas = estado.contas.filter((c) => c.user_id !== user_id);
      if (acao === 'aprovar_solicitacao') {
        const { solicitacao_id } = corpo as { solicitacao_id: string };
        const pedido = (estado.solicitacoes ?? []).find((x) => x.id === solicitacao_id);
        estado.solicitacoes = (estado.solicitacoes ?? []).map((x) => (x.id === solicitacao_id
          ? { ...x, situacao: 'aprovada', decidida_em: new Date().toISOString() } : x));
        return responder({ ok: true, user_id: uuid(7700), email: pedido?.email, senha: 'Provisoria2345xy' });
      }
      if (acao === 'criar_representante') {
        const p = corpo as { empresa_id: string; nome: string; email: string; papel: string };
        const novo = { user_id: uuid(7000 + (estado.representantes?.length ?? 0) + 1), empresa_id: p.empresa_id, papel: p.papel, ativo: true, nome: p.nome, email: p.email, criado_em: new Date().toISOString(), desativado_em: null };
        estado.representantes = [...(estado.representantes ?? []), novo];
      }
      return responder({ ok: true });
    }
    if (caminho === 'rpc/admin_definir_dados_funcionais') {
      const { p_user_id, p_matricula, p_cargo } = corpo as { p_user_id: string; p_matricula: string; p_cargo: string };
      estado.contas = estado.contas.map((c) =>
        (c.user_id === p_user_id ? { ...c, matricula: p_matricula.trim(), cargo: p_cargo.trim() } : c));
      return vazio();
    }
    if (caminho === 'rpc/admin_definir_ativo') {
      const { p_user_id, p_ativo } = corpo as { p_user_id: string; p_ativo: boolean };
      estado.contas = estado.contas.map((c) => (c.user_id === p_user_id ? { ...c, ativo: p_ativo } : c));
      return vazio();
    }
    if (caminho === 'rpc/conflitos_de_licenca') return responder([]);
    if (caminho === 'rpc/estatisticas_publicas') return responder({ autorizadas_12m: 70, concluidas_5a: 205, executoras: 8, empresas_ativas: 39 });
    if (caminho === 'rpc/emitir_documento') {
      // Numeração em memória, como o banco: 1, 2, 3... por emissão.
      const { p_tipo, p_empresa_id, p_dados } = corpo as { p_tipo: string; p_empresa_id: string; p_dados: Record<string, unknown> };
      const numero = estado.documentos.length + 1;
      const registro = { id: uuid(9000 + numero), tipo: p_tipo, numero, empresa_id: p_empresa_id, dados: p_dados,
        emitido_por: ID_USUARIO, emitido_em: '2026-10-19T12:00:00Z', codigo_verificacao: `A1B2C3D4E${numero}` };
      estado.documentos.push(registro);
      return responder([{ id: registro.id, numero, codigo_verificacao: registro.codigo_verificacao, emitido_em: registro.emitido_em }]);
    }
    if (caminho === 'documentos_oficiais') return lista(estado.documentos as unknown as Record<string, unknown>[]);
    if (caminho === 'rpc/salvar_licenca') {
      // Grava como o banco: a licença e os trechos passam a existir para as outras telas (lista, painel, mapa).
      const { p_licenca, p_trechos } = corpo as { p_licenca: Record<string, unknown>; p_trechos: Record<string, unknown>[] };
      const id = (p_licenca.id as string | undefined) ?? uuid(7000 + estado.licencas.length + 1);
      const trechos = p_trechos.map((t, i) => ({ id: (t.id as string | undefined) ?? uuid(8000 + i), ordem: i + 1, ...t }));
      const base = estado.licencas.find((l) => l.id === id);
      const nova = { ...(base ?? { codigo_publico: `c${id.slice(-4)}`, criado_em: new Date().toISOString() }), ...p_licenca, id,
        atualizado_em: new Date().toISOString(), licenca_trechos: trechos } as unknown as LicencaComTrechos;
      estado.licencas = base ? estado.licencas.map((l) => (l.id === id ? nova : l)) : [...estado.licencas, nova];
      return responder(id);
    }
    if (caminho === 'rpc/admin_excluir_licenca' || caminho === 'rpc/admin_restaurar_licenca' || caminho === 'rpc/admin_excluir_licenca_definitivamente') {
      const { p_id, p_motivo } = corpo as { p_id: string; p_motivo?: string | null };
      const l = estado.licencas.find((x) => x.id === p_id);
      if (!l) return route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: 'Licença não encontrada.' }) });
      if (caminho === 'rpc/admin_excluir_licenca') {
        estado.licencas = estado.licencas.map((x) => (x.id === p_id
          ? { ...x, excluida_em: new Date().toISOString(), excluida_por: ID_USUARIO, excluida_motivo: p_motivo ?? null } : x));
        return vazio();
      }
      if (caminho === 'rpc/admin_restaurar_licenca') {
        estado.licencas = estado.licencas.map((x) => (x.id === p_id ? { ...x, excluida_em: null, excluida_por: null, excluida_motivo: null } : x));
        return vazio();
      }
      estado.licencas = estado.licencas.filter((x) => x.id !== p_id);
      return responder({ numero: l.numero, processo_sei: l.processo_sei, trechos_apagados: l.licenca_trechos.length });
    }
    if (caminho === 'rpc/prorrogar_licenca') {
      // Como o banco: órgão público não se prorroga, a nova data precisa ser posterior, e a contagem sobe 1.
      const { p_id, p_validade } = corpo as { p_id: string; p_validade: string };
      const l = estado.licencas.find((x) => x.id === p_id);
      if (!l) return route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: 'Licença não encontrada.' }) });
      if (l.validade_ate && p_validade <= l.validade_ate) return route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: 'A nova validade precisa ser posterior à validade atual.' }) });
      estado.licencas = estado.licencas.map((x) => (x.id === p_id ? { ...x, validade_ate: p_validade, prorrogacoes: (x.prorrogacoes ?? 0) + 1 } : x));
      return vazio();
    }
    if (caminho === 'rpc/suspender_licenca') {
      const { p_id, p_inicio, p_motivo, p_origem } = corpo as { p_id: string; p_inicio: string; p_motivo: string; p_origem: string };
      const n = (estado.suspensoes ?? []).length;
      estado.suspensoes = [...(estado.suspensoes ?? []), { id: uuid(9500 + n), licenca_id: p_id, inicio: p_inicio, fim: null, motivo: p_motivo, origem: p_origem, criado_em: new Date().toISOString() }];
      return vazio();
    }
    if (caminho === 'rpc/retomar_licenca') {
      const { p_id, p_fim } = corpo as { p_id: string; p_fim: string };
      estado.suspensoes = (estado.suspensoes ?? []).map((s) => (s.licenca_id === p_id && s.fim === null ? { ...s, fim: p_fim } : s));
      return vazio();
    }
    if (caminho === 'rpc/pedir_correcao') {
      const { p_id, p_motivo } = corpo as { p_id: string; p_motivo: string };
      const n = (estado.pedidos ?? []).length;
      estado.pedidos = [...(estado.pedidos ?? []), { id: uuid(9700 + n), licenca_id: p_id, motivo: p_motivo, pedido_em: new Date().toISOString(), resolucao: null, resolvido_em: null }];
      return responder(uuid(9700 + n));
    }
    if (caminho === 'rpc/resolver_correcao') {
      const { p_pedido, p_resolucao } = corpo as { p_pedido: string; p_resolucao: string };
      estado.pedidos = (estado.pedidos ?? []).map((p) => (p.id === p_pedido ? { ...p, resolucao: p_resolucao, resolvido_em: new Date().toISOString() } : p));
      return vazio();
    }
    if (caminho === 'rpc/verificar_documento') {
      const codigo = String((corpo as { p_codigo?: string } | null)?.p_codigo ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const d = estado.documentos.find((x) => String(x.codigo_verificacao).toUpperCase() === codigo);
      const e = d && estado.empresas.find((x) => x.id === d.empresa_id);
      return responder(d && e ? [{ tipo: d.tipo, numero: d.numero, emitido_em: d.emitido_em, razao_social: e.razao_social,
        codigo_cadex: e.codigo_cadex, situacao_atual: e.situacao, validade_ate: e.validade_ate }] : []);
    }
    if (caminho === 'rpc/registrar_arquivo_documento') {
      const { _codigo, _hash_arquivo } = corpo as { _codigo: string; _hash_arquivo: string };
      if (!/^[0-9a-f]{64}$/.test(_hash_arquivo)) return falha();
      const lista = (estado.arquivosDocumento ??= {})[_codigo.toUpperCase()] ??= [];
      if (!lista.includes(_hash_arquivo)) lista.push(_hash_arquivo);
      return vazio();
    }
    if (caminho === 'rpc/conferir_arquivo_documento') {
      const { p_codigo, p_hash } = corpo as { p_codigo: string; p_hash: string };
      const lista = estado.arquivosDocumento?.[p_codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase()] ?? [];
      return responder([{ confere: lista.includes(p_hash.toLowerCase()), arquivos_registrados: lista.length }]);
    }
    if (caminho === 'rpc/registrar_emissao_licenca') {
      const { _licenca_id } = corpo as { _licenca_id: string };
      const l = estado.licencas.find((x) => x.id === _licenca_id);
      if (!l) return falha();
      const e = { id: uuid(9900 + (estado.emissoesLicenca?.length ?? 0)), licenca_id: _licenca_id, codigo: String(l.codigo_publico),
        emitida_em: '2026-12-11T15:00:00Z', hash_arquivo: null };
      (estado.emissoesLicenca ??= []).push(e);
      return responder([{ id: e.id, emitida_em: e.emitida_em }]);
    }
    if (caminho === 'rpc/registrar_arquivo_licenca') {
      const { _emissao_id, _hash_arquivo } = corpo as { _emissao_id: string; _hash_arquivo: string };
      const e = estado.emissoesLicenca?.find((x) => x.id === _emissao_id && x.hash_arquivo === null);
      if (!e || !/^[0-9a-f]{64}$/.test(_hash_arquivo)) return falha();
      e.hash_arquivo = _hash_arquivo;
      return vazio();
    }
    if (caminho === 'rpc/conferir_arquivo_licenca') {
      const { p_codigo, p_hash } = corpo as { p_codigo: string; p_hash: string };
      const doCodigo = (estado.emissoesLicenca ?? []).filter((e) => e.codigo === p_codigo && e.hash_arquivo);
      const achada = doCodigo.find((e) => e.hash_arquivo === p_hash.toLowerCase());
      return responder([{ confere: Boolean(achada), arquivos_registrados: doCodigo.length,
        emitida_em: achada?.emitida_em ?? null, fiscal_nome: achada ? 'Fiscal E2E' : null, fiscal_cargo: achada ? 'Fiscal de Posturas' : null }]);
    }
    if (caminho === 'rpc/verificar_rvc') {
      const codigo = String((corpo as { p_codigo?: string } | null)?.p_codigo ?? '').trim().toUpperCase();
      const achado = estado.rvcs?.[codigo];
      return responder(achado ? [achado] : []);
    }
    if (caminho === 'rpc/obras_publicas') return responder(obrasPublicas(estado));
    // Consulta pública de empresas: só dados da inscrição (sem contato), como consulta_publica() no banco.
    if (caminho === 'rpc/consulta_publica' || caminho === 'rpc/consulta_empresas_publicas') {
      return responder(estado.empresas.filter((e) => !e.teste).map((e) => ({
        cadastro_ativo: e.ativa, codigo_cadex: e.codigo_cadex, razao_social: e.razao_social, nome_fantasia: e.nome_fantasia, cnpj: e.cnpj,
        tipo: e.tipo, setores: e.setores, situacao: e.situacao, validade_ate: e.validade_ate,
        portaria_numero: e.portaria_numero, portaria_data: e.portaria_data, contratantes: [], logo_arquivo: null,
      })));
    }
    if (caminho === 'rpc/ficha_publica_empresa') {
      const codigo = (corpo as { p_codigo_cadex: string }).p_codigo_cadex;
      const e = estado.empresas.find((e) => e.codigo_cadex === codigo && !e.teste);
      return responder(e ? { processo_numero: e.processo_numero, data_requerimento: e.data_requerimento,
        representante: e.representante, responsaveis: [] } : null);
    }
    // Licença pública pelo código do QR. Sem executora vinculada, a resposta vem sem o campo.
    if (caminho === 'rpc/licenca_publica') {
      const achada = obrasPublicas(estado).find((o) => o.codigo === (corpo as { p_codigo?: string } | null)?.p_codigo);
      if (!achada) return responder(null);
      const { executora: _executora, ...resto } = achada;
      void _executora;
      const d = new Date();
      const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return responder({ ...resto, contratante: null, trechos: [], numero: achada.numero, hoje });
    }

    semSimulacao.push(`${req.method()} ${caminho}`);
    return responder(unico ? {} : []);
  });

  return {
    estado, chamadas, semSimulacao,
    de: (caminho, metodo) => chamadas.filter((c) => c.caminho === caminho && (!metodo || c.metodo === metodo)),
    falhar: (t) => { falhas.add(t); },
    restaurar: (t) => { falhas.delete(t); },
    funcaoComErro: (m) => { erroFuncao = m; },
  };
}

/** Espelha obras_publicas() do banco: só deferidas e canceladas, com a situação derivada das datas. */
function obrasPublicas(estado: Cenario) {
  const d = new Date(); const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nome = (e?: Empresa) => (e ? (e.nome_fantasia?.trim() || e.razao_social) : null);
  return estado.licencas.filter((l) => !l.excluida_em && (l.situacao === 'deferida' || l.situacao === 'cancelada')).map((l) => {
    const og = estado.orgaos.find((o) => o.id === l.orgao_contratante_id);
    // Mesma ordem de situacao_publica() no banco (migração 20261106120000).
    const suspensa = (estado.suspensoes ?? []).some((s) => s.licenca_id === l.id && s.fim === null);
    const situacao = l.situacao === 'cancelada' ? 'cancelada'
      : suspensa ? 'suspensa'
        : l.inicio_previsto && hoje < l.inicio_previsto ? 'aguardando_inicio'
          : l.fim_previsto && hoje > l.fim_previsto ? 'encerrada' : 'vigente';
    return {
      codigo: l.codigo_publico, setor: l.setor, numero: l.numero, tipos_obra: l.tipos_obra, tipo_intervencao: l.tipo_intervencao,
      origem: l.origem_intervencao, escopo: l.escopo, inicio_previsto: l.inicio_previsto, fim_previsto: l.fim_previsto,
      situacao,
      executora: nome(estado.empresas.find((e) => e.id === l.executora_id)) ?? l.executora_razao_social,
      contratante: nome(estado.empresas.find((e) => e.id === l.contratante_id)) ?? og?.sigla ?? og?.nome ?? null,
      trechos: l.licenca_trechos.map((t) => ({
        logradouro: t.logradouro, bairro: t.bairro, inicio: [t.inicio_lng, t.inicio_lat],
        fim: t.fim_lat == null ? null : [t.fim_lng, t.fim_lat],
      })),
    };
  });
}
