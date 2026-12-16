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

/** Envia o pedido. Sem erro não quer dizer aceito: o banco descarta em silêncio o que não confere. */
export async function solicitarAcesso(p: PedidoAcesso): Promise<void> {
  const { error } = await supabase.rpc('solicitar_acesso_empresa', {
    p_cnpj: onlyDigits(p.cnpj), p_nome: p.nome.trim(), p_cargo: p.cargo.trim(), p_email: p.email.trim().toLowerCase(),
  });
  if (error) throw error;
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
