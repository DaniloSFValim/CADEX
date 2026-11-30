import { nomeLimpoParaGravar } from './empresas';
import { supabase } from './supabase';
import { lerCoordenada, TIPO_INTERVENCAO_LABEL, type TipoIntervencao } from './licencas';
import type { Setor } from './empresas';
import { onlyDigits } from './cnpj';
import { areaParaEwkt, problemaArea, problemaSegmentos, segmentosParaEwkt, type Anel, type Segmento } from './areaTrecho';

// ---------------------------------------------------------------------
// Obras e serviços sem licença: registro à parte das licenças. Não entra
// nas contagens, no mapa público nem nos dados abertos.
// ---------------------------------------------------------------------

/** Quem executa: o próprio órgão, empresa cadastrada, ou empresa fora do cadastro. */
export type ModoExecucao = 'propria_orgao' | 'empresa' | 'sem_cadastro';
export type SituacaoSemLicenca = 'em_execucao' | 'concluida' | 'cancelada';

/** Link do cartão público: projeto, documento ou outro (https). */
export interface LinkPublico { rotulo: string; url: string }
/** Link https: a mesma regra no formulário, na validação e no filtro do mapa. */
export const LINK_HTTPS = /^https:\/\/\S+$/;

/** Empresa que atua junto com a executora principal: concessionária ou terceirizada. */
export type PapelEmpresa = 'concessionaria' | 'terceirizada';
export const PAPEL_EMPRESA_LABEL: Record<PapelEmpresa, string> = { concessionaria: 'Concessionária', terceirizada: 'Terceirizada' };
/** Como fica no banco (lista de até 10). */
export interface EmpresaAdicional {
  papel: PapelEmpresa;
  modo: 'empresa' | 'sem_cadastro';
  executora_id: string | null;
  nome: string;
  cnpj: string | null;
}
/** Como fica no formulário. */
export interface FormEmpresaAdicional { papel: PapelEmpresa; modo: 'empresa' | 'sem_cadastro'; executora_id: string; nome: string; cnpj: string }

export const MODO_EXECUCAO_LABEL: Record<ModoExecucao, string> = {
  propria_orgao: 'Executa o próprio órgão contratante',
  empresa: 'Empresa cadastrada no CADEX',
  sem_cadastro: 'Empresa fora do cadastro da SECONSER',
};

export const SITUACAO_SEM_LICENCA_LABEL: Record<SituacaoSemLicenca, string> = {
  em_execucao: 'Em execução',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

export interface IntervencaoSemLicenca {
  id: string;
  setor: Setor;
  tipo_intervencao: TipoIntervencao;
  /** Códigos do catálogo do setor (tipos_intervencao). */
  tipos_obra: string[];
  outros_descricao: string | null;
  escopo: string;
  contratante_orgao_id: string;
  executora_modo: ModoExecucao;
  executora_id: string | null;
  executora_razao_social: string | null;
  executora_cnpj: string | null;
  /** Obra pública (contratada ou executada pelo órgão): cor própria no mapa, não sai ao concluir. */
  publica: boolean;
  logradouro: string;
  bairro: string | null;
  referencia: string | null;
  inicio_lat: number;
  inicio_lng: number;
  fim_lat: number | null;
  fim_lng: number | null;
  /** Área da intervenção: EWKB em hexadecimal ao ler. */
  area?: string | null;
  /** Vários segmentos de rua: EWKB em hexadecimal na tabela, GeoJSON na view. Vazio quando o trecho é um só. */
  segmentos?: unknown;
  inicio_previsto: string | null;
  fim_previsto: string | null;
  situacao: SituacaoSemLicenca;
  concluida_em: string | null;
  processo_sei: string | null;
  contrato_numero: string | null;
  processo_administrativo: string | null;
  ordem_servico_numero: string | null;
  observacoes: string | null;
  /** Link https da pasta com todas as fotos ("Mais fotos" no cartão). */
  foto_url: string | null;
  /** Links https diretos das imagens da galeria (até 12). */
  fotos_imagens?: string[] | null;
  /** Concessionária e terceirizadas que atuam junto (até 10). */
  executoras_adicionais?: EmpresaAdicional[] | null;
  /** Links do cartão público: projeto, documentos e outros (até 8). */
  links_publicos?: LinkPublico[] | null;
  licenca_id: string | null;
  atualizado_em: string;
}

/** O que o formulário envia. Campos de texto vazios viram nulo. */
export interface FormSemLicenca {
  setor: Setor;
  publica: boolean;
  tipo_intervencao: TipoIntervencao | '';
  tipos_obra: string[];
  outros_descricao: string;
  escopo: string;
  contratante_orgao_id: string;
  executora_modo: ModoExecucao;
  executora_id: string;
  executora_razao_social: string;
  executora_cnpj: string;
  logradouro: string;
  bairro: string;
  referencia: string;
  inicio: string;
  fim: string;
  /** Ponto: só o início. Segmento: início e fim. Área: polígono (o início é o primeiro vértice). */
  tipo: 'ponto' | 'segmento' | 'area';
  area: Anel | null;
  /** Segmentos concluídos no mapa (só no tipo segmento) e o traçado em andamento. */
  segmentos: Segmento[];
  rascunho: [number, number][];
  inicio_previsto: string;
  fim_previsto: string;
  situacao: SituacaoSemLicenca;
  concluida_em: string;
  processo_sei: string;
  contrato_numero: string;
  processo_administrativo: string;
  ordem_servico_numero: string;
  observacoes: string;
  foto_url: string;
  /** Um link https de imagem por linha. */
  fotos_imagens: string;
  /** Concessionária e terceirizadas que atuam junto. */
  adicionais: FormEmpresaAdicional[];
  /** Links do cartão público. */
  links: LinkPublico[];
}

export const FORM_SEM_LICENCA_VAZIO: FormSemLicenca = {
  setor: 'viario', publica: false, tipo_intervencao: '', tipos_obra: [], outros_descricao: '', escopo: '', contratante_orgao_id: '', executora_modo: 'propria_orgao',
  executora_id: '', executora_razao_social: '', executora_cnpj: '', logradouro: '', bairro: '', referencia: '',
  inicio: '', fim: '', tipo: 'ponto', area: null, segmentos: [], rascunho: [], inicio_previsto: '', fim_previsto: '', situacao: 'em_execucao', concluida_em: '',
  processo_sei: '', contrato_numero: '', processo_administrativo: '', ordem_servico_numero: '', observacoes: '', foto_url: '', fotos_imagens: '', adicionais: [], links: [],
};

/** Linha do banco, sem os campos que o banco preenche. */
export type LinhaSemLicenca = Omit<IntervencaoSemLicenca, 'id' | 'atualizado_em' | 'segmentos'> & { id?: string; segmentos: string | null };

/**
 * Confere o formulário antes de enviar. Devolve a mensagem do primeiro problema, ou a linha pronta
 * para o banco. O banco confere de novo (a regra não depende da tela).
 */
export function montarSemLicenca(f: FormSemLicenca): { linha: LinhaSemLicenca } | { erro: string } {
  if (!f.tipo_intervencao) return { erro: 'Escolha o tipo: obra ou serviço.' };
  if (f.tipos_obra.length === 0) return { erro: 'Marque ao menos um tipo de obra ou serviço.' };
  if (f.tipos_obra.includes('outros') && !f.outros_descricao.trim()) {
    return { erro: 'Descreva o tipo "Outros" no campo de descrição.' };
  }
  if (!f.escopo.trim()) return { erro: 'Descreva o escopo da obra ou serviço.' };
  if (!f.contratante_orgao_id) return { erro: 'Escolha o órgão contratante.' };
  if (f.executora_modo === 'empresa' && !f.executora_id) return { erro: 'Escolha a empresa executora.' };
  if (f.executora_modo === 'sem_cadastro') {
    if (!f.executora_razao_social.trim()) return { erro: 'Informe a razão social da empresa executora.' };
    if (f.executora_cnpj.trim() && onlyDigits(f.executora_cnpj).length !== 14) {
      return { erro: 'O CNPJ da empresa precisa ter 14 dígitos.' };
    }
  }
  if (!f.logradouro.trim()) return { erro: 'Informe o logradouro.' };
  const area = f.tipo === 'area' && f.area && f.area.length > 0 ? f.area : null;
  if (f.tipo === 'area') {
    const erroArea = area ? problemaArea(area) : 'Marque pelo menos 3 pontos da área no mapa.';
    if (erroArea) return { erro: `Área da intervenção. ${erroArea}` };
  }
  // Na área, o início é o primeiro vértice; nos outros tipos, é o que foi digitado ou marcado.
  const ini = area ? { lat: area[0][1], lng: area[0][0] } : lerCoordenada(f.inicio);
  if (!ini) return { erro: 'Coordenada de início não reconhecida ou fora de Niterói.' };
  if (f.tipo === 'segmento' && !f.fim.trim()) return { erro: 'Informe o fim do segmento, ou escolha Ponto.' };
  const fim = f.tipo === 'segmento' && f.fim.trim() ? lerCoordenada(f.fim) : null;
  if (f.tipo === 'segmento' && f.fim.trim() && !fim) return { erro: 'Coordenada de fim não reconhecida ou fora de Niterói.' };
  // Vários segmentos marcados no mapa: a linha guarda todos; início e fim são os do primeiro.
  const varios = f.tipo === 'segmento' && f.segmentos.length > 0 ? f.segmentos : null;
  if (varios) {
    if (f.rascunho.length > 0) return { erro: 'Há um segmento em andamento. Conclua o segmento no mapa ou cancele.' };
    const erroSeg = problemaSegmentos(varios);
    if (erroSeg) return { erro: erroSeg };
  }
  if (f.inicio_previsto && f.fim_previsto && f.fim_previsto < f.inicio_previsto) {
    return { erro: 'O fim previsto não pode ser anterior ao início.' };
  }
  if (f.situacao === 'concluida' && !f.concluida_em) return { erro: 'Informe a data de conclusão.' };

  const adicionais: EmpresaAdicional[] = [];
  if (f.adicionais.length > 10) return { erro: 'Cadastre até 10 empresas adicionais.' };
  for (const a of f.adicionais) {
    if (a.modo === 'empresa' && !a.executora_id) return { erro: 'Escolha a empresa de cada linha adicional.' };
    if (!a.nome.trim()) return { erro: 'Informe o nome de cada empresa adicional.' };
    const cnpj = onlyDigits(a.cnpj);
    if (a.modo === 'sem_cadastro' && a.cnpj.trim() && cnpj.length !== 14) {
      return { erro: 'O CNPJ de uma empresa adicional precisa ter 14 dígitos.' };
    }
    adicionais.push({
      papel: a.papel, modo: a.modo, executora_id: a.modo === 'empresa' ? a.executora_id : null,
      nome: a.nome.trim(), cnpj: a.modo === 'sem_cadastro' && a.cnpj.trim() ? cnpj : null,
    });
  }

  if (f.links.length > 8) return { erro: 'Cadastre até 8 links na obra.' };
  const links: LinkPublico[] = [];
  for (const l of f.links) {
    const rotulo = l.rotulo.trim();
    const url = l.url.trim();
    if (!rotulo && !url) continue;
    if (!rotulo) return { erro: 'Informe o nome de cada link (ex.: Projeto).' };
    if (!LINK_HTTPS.test(url)) return { erro: `O link "${rotulo}" precisa começar com https://.` };
    links.push({ rotulo, url });
  }

  const n = (v: string) => nomeLimpoParaGravar(v);
  const imagens = f.fotos_imagens.split('\n').map((u) => u.trim()).filter(Boolean);
  if (imagens.length > 12) return { erro: 'A galeria aceita até 12 imagens por obra.' };
  const fora = imagens.find((u) => !/^https:\/\/\S+$/.test(u));
  if (fora) return { erro: `Cada imagem precisa de um link https: "${fora}".` };
  const executora = f.executora_modo === 'empresa' ? f.executora_id : null;
  return {
    linha: {
      setor: f.setor,
      tipo_intervencao: f.tipo_intervencao,
      tipos_obra: f.tipos_obra,
      outros_descricao: f.tipos_obra.includes('outros') ? n(f.outros_descricao) : null,
      escopo: f.escopo.trim(),
      contratante_orgao_id: f.contratante_orgao_id,
      executora_modo: f.executora_modo,
      executora_id: executora,
      executora_razao_social: f.executora_modo === 'sem_cadastro' ? n(f.executora_razao_social) : null,
      executora_cnpj: f.executora_modo === 'sem_cadastro' && f.executora_cnpj.trim() ? onlyDigits(f.executora_cnpj) : null,
      publica: f.publica,
      logradouro: f.logradouro.trim(),
      bairro: n(f.bairro),
      referencia: n(f.referencia),
      inicio_lat: ini.lat,
      inicio_lng: ini.lng,
      fim_lat: fim?.lat ?? null,
      fim_lng: fim?.lng ?? null,
      segmentos: varios ? segmentosParaEwkt(varios) : null,
      area: area ? areaParaEwkt(area) : null,
      inicio_previsto: n(f.inicio_previsto),
      fim_previsto: n(f.fim_previsto),
      situacao: f.situacao,
      concluida_em: f.situacao === 'concluida' ? n(f.concluida_em) : null,
      processo_sei: n(f.processo_sei),
      contrato_numero: n(f.contrato_numero),
      processo_administrativo: n(f.processo_administrativo),
      ordem_servico_numero: n(f.ordem_servico_numero),
      observacoes: n(f.observacoes),
      foto_url: n(f.foto_url),
      fotos_imagens: imagens.length > 0 ? imagens : null,
      executoras_adicionais: adicionais,
      links_publicos: links,
      licenca_id: null,
    },
  };
}

export const rotuloTipo = (t: TipoIntervencao) => TIPO_INTERVENCAO_LABEL[t];

export async function listarSemLicenca(): Promise<IntervencaoSemLicenca[]> {
  const { data, error } = await supabase.from('intervencoes_sem_licenca').select('*')
    .order('atualizado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []) as IntervencaoSemLicenca[];
}

export async function salvarSemLicenca(linha: LinhaSemLicenca, id?: string): Promise<void> {
  const { id: _id, ...corpo } = linha;
  const { error } = id
    ? await supabase.from('intervencoes_sem_licenca').update(corpo).eq('id', id)
    : await supabase.from('intervencoes_sem_licenca').insert(corpo);
  if (error) throw error;
}
