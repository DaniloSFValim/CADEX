import { supabase } from './supabase';

/**
 * Conferência pública do relatório fotográfico (RVC) pelo código impresso no rodapé.
 * O RVC é juntado ao SEI e assinado lá; aqui só se prova que o arquivo é o que o CADEX emitiu.
 */
export interface VerificacaoRvc {
  numero: number | null;
  data_relatorio: string;
  tipo: string;
  emitido_em: string;
  emissor_nome: string;
  emissor_cargo: string | null;
  /** SHA-256 do conteúdo do relatório (impresso no rodapé). */
  hash: string;
  /** SHA-256 do próprio arquivo PDF; nulo em emissões anteriores à conferência do arquivo. */
  hash_arquivo: string | null;
}

/** Código do RVC: "DAF9-E93E" (os documentos oficiais de empresa usam outro formato). */
export function ehCodigoRvc(codigo: string): boolean {
  return /^[0-9A-F]{4}-[0-9A-F]{4}$/i.test(codigo.trim());
}

export async function verificarRvc(codigo: string): Promise<VerificacaoRvc | null> {
  const { data, error } = await supabase.rpc('verificar_rvc', { p_codigo: codigo });
  if (error) throw error;
  const linha = Array.isArray(data) ? data[0] : data;
  return (linha as VerificacaoRvc | undefined) ?? null;
}

/** SHA-256 hexadecimal de um arquivo, calculado no navegador: o arquivo não sai do computador. */
export async function hashDoArquivo(arquivo: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Grava o hash do arquivo recém-gerado na emissão (só quem emitiu, uma vez). */
export async function registrarArquivoRvc(codigo: string, hashArquivo: string): Promise<void> {
  const { error } = await supabase.rpc('registrar_arquivo_vistoria', { _codigo: codigo, _hash_arquivo: hashArquivo });
  if (error) throw new Error('Não foi possível registrar o arquivo do relatório para conferência. Gere o PDF de novo.');
}

/** Endereço público de conferência, sem o protocolo, como vai impresso no relatório. */
export function enderecoConferencia(origem: string, codigo: string): string {
  return `${origem.replace(/^https?:\/\//, '').replace(/\/$/, '')}/documento/${codigo}`;
}
