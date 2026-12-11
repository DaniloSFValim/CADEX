import { supabase } from './supabase';
import { hashDoArquivo } from './verificacaoRvc';

/**
 * Conferência do arquivo dos documentos oficiais (autos, termo, certidão) e das licenças.
 * O CADEX não assina: cada PDF oficial gerado tem o SHA-256 gravado, e a página pública
 * compara o hash do arquivo recebido, calculado no navegador (o arquivo não é enviado).
 */

/** Resultado da conferência: confere ou não, e quantos arquivos oficiais estão registrados. */
export interface Conferencia {
  confere: boolean;
  arquivos_registrados: number;
  /** Só na licença, quando confere: dados que o próprio PDF imprime. */
  emitida_em?: string | null;
  fiscal_nome?: string | null;
  fiscal_cargo?: string | null;
}

const primeira = <T,>(data: unknown): T | null => ((Array.isArray(data) ? data[0] : data) as T | undefined) ?? null;

/** Grava o hash do PDF do documento oficial que acabou de ser gerado para download. */
export async function registrarArquivoDocumento(codigo: string, arquivo: Blob): Promise<void> {
  const hash = await hashDoArquivo(arquivo);
  const { error } = await supabase.rpc('registrar_arquivo_documento', { _codigo: codigo, _hash_arquivo: hash });
  if (error) throw new Error('Não foi possível registrar o arquivo do documento para conferência. Baixe o PDF de novo.');
}

export async function conferirArquivoDocumento(codigo: string, hash: string): Promise<Conferencia | null> {
  const { data, error } = await supabase.rpc('conferir_arquivo_documento', { p_codigo: codigo, p_hash: hash });
  if (error) throw error;
  return primeira<Conferencia>(data);
}

/** Emissão da licença: registrada antes de desenhar o PDF, para a hora impressa ser a gravada. */
export interface EmissaoLicenca { id: string; emitida_em: string }

export async function registrarEmissaoLicenca(licencaId: string, secretariaNome: string): Promise<EmissaoLicenca> {
  const { data, error } = await supabase.rpc('registrar_emissao_licenca', { _licenca_id: licencaId, _secretaria_nome: secretariaNome });
  if (error) throw error;
  const e = primeira<EmissaoLicenca>(data);
  if (!e) throw new Error('Não foi possível registrar a emissão da licença. Tente de novo.');
  return e;
}

export async function registrarArquivoLicenca(emissaoId: string, arquivo: Blob): Promise<void> {
  const hash = await hashDoArquivo(arquivo);
  const { error } = await supabase.rpc('registrar_arquivo_licenca', { _emissao_id: emissaoId, _hash_arquivo: hash });
  if (error) throw new Error('Não foi possível registrar o arquivo da licença para conferência. Gere o PDF de novo.');
}

export async function conferirArquivoLicenca(codigo: string, hash: string): Promise<Conferencia | null> {
  const { data, error } = await supabase.rpc('conferir_arquivo_licenca', { p_codigo: codigo, p_hash: hash });
  if (error) throw error;
  return primeira<Conferencia>(data);
}
