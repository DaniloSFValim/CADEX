import { isValidCnpj, onlyDigits } from './cnpj';
import { supabase } from './supabase';

/**
 * Pedido de acesso das empresas ao portal (migração 20261218120000). O público pede com o CNPJ e
 * um e-mail do domínio do cadastro; a resposta nunca diz se conferiu. Só o gestor lê e decide.
 */
export type SituacaoSolicitacao = 'pendente' | 'aprovada' | 'recusada';

export interface SolicitacaoAcesso {
  id: string;
  empresa_id: string;
  nome: string;
  cargo: string;
  email: string;
  situacao: SituacaoSolicitacao;
  pedida_em: string;
  decidida_em: string | null;
  motivo: string | null;
  empresas: { razao_social: string; codigo_cadex: string; email: string } | null;
}

export interface PedidoAcesso { cnpj: string; nome: string; cargo: string; email: string }

/** Os mesmos limites do banco, para dizer o erro antes de enviar. */
export function validarPedido(p: PedidoAcesso): string | null {
  if (!isValidCnpj(p.cnpj)) return 'Confira o CNPJ: os dígitos verificadores não batem.';
  const nome = p.nome.trim();
  if (nome.length < 3 || nome.length > 120) return 'Informe o nome completo.';
  const cargo = p.cargo.trim();
  if (cargo.length < 2 || cargo.length > 80) return 'Informe o cargo.';
  const email = p.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return 'Informe um e-mail válido.';
  return null;
}

/** Máximo de pessoas com acesso ao portal por empresa (o banco impõe; ver 20261220140000). */
export const LIMITE_ACESSOS_EMPRESA = 5;

/** Desafio do captcha próprio (prova de trabalho), emitido e conferido pela Edge Function pedido-acesso. */
export interface DesafioCaptcha { desafio: string; bits: number; expira: number }
export interface SolucaoCaptcha { desafio: string; nonce: string }

async function erroDaFuncao(error: unknown, padrao: string): Promise<Error> {
  let msg = padrao;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try { msg = (await ctx.json()).erro ?? msg; } catch { /* mantém a mensagem genérica */ }
  }
  return new Error(msg);
}

export async function pedirDesafio(): Promise<DesafioCaptcha> {
  const { data, error } = await supabase.functions.invoke('pedido-acesso', { body: { acao: 'desafio' } });
  if (error) throw await erroDaFuncao(error, 'Não foi possível preparar a verificação contra robôs. Confira a conexão e tente de novo.');
  const d = data as Partial<DesafioCaptcha> | null;
  if (!d || typeof d.desafio !== 'string' || typeof d.bits !== 'number' || typeof d.expira !== 'number') {
    throw new Error('Não foi possível preparar a verificação contra robôs. Tente de novo.');
  }
  return { desafio: d.desafio, bits: d.bits, expira: d.expira };
}

/**
 * Envia o pedido pela Edge Function pedido-acesso, que confere o captcha antes de gravar. Sem erro não
 * quer dizer aceito: o banco descarta em silêncio o que não confere (e o que passaria de 5 pessoas).
 */
export async function solicitarAcesso(p: PedidoAcesso, captcha: SolucaoCaptcha): Promise<void> {
  const { error } = await supabase.functions.invoke('pedido-acesso', {
    body: { cnpj: onlyDigits(p.cnpj), nome: p.nome.trim(), cargo: p.cargo.trim(), email: p.email.trim().toLowerCase(), captcha },
  });
  if (error) throw await erroDaFuncao(error, 'Não foi possível enviar o pedido agora. Tente mais tarde.');
}

export async function listarSolicitacoes(): Promise<SolicitacaoAcesso[]> {
  const { data, error } = await supabase.from('solicitacoes_acesso')
    .select('id, empresa_id, nome, cargo, email, situacao, pedida_em, decidida_em, motivo, empresas(razao_social, codigo_cadex, email)')
    .order('pedida_em', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as SolicitacaoAcesso[];
}

export async function recusarSolicitacao(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('recusar_solicitacao_acesso', { p_id: id, p_motivo: motivo.trim() });
  if (error) throw error;
}

/** O e-mail confere com o do cadastro pelo domínio (ou é o mesmo endereço): o gestor confere de novo. */
export function dominio(email: string): string {
  return email.trim().toLowerCase().split('@')[1] ?? '';
}

/** Texto para o gestor enviar pelo e-mail institucional, com a senha provisória. */
export function mensagemDeAcesso(p: { nome: string; email: string; razaoSocial: string; senha: string; endereco: string }): string {
  return [
    `Prezado(a) ${p.nome},`,
    '',
    `O seu acesso ao Portal das Empresas do CADEX, como representante de ${p.razaoSocial}, foi aprovado pela SECONSER.`,
    '',
    `Endereço: ${p.endereco}`,
    `E-mail de acesso: ${p.email}`,
    `Senha provisória: ${p.senha}`,
    '',
    'No primeiro acesso, você cadastra a verificação em duas etapas (aplicativo autenticador no celular) e troca a senha provisória por uma senha só sua. Até a troca, o portal não mostra nenhum dado da empresa.',
    '',
    'Não compartilhe a sua senha. Cada pessoa da empresa deve pedir o próprio acesso.',
  ].join('\n');
}
