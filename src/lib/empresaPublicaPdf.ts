import { formatCnpj } from './cnpj';
import { dataExibicao, instanteExibicao } from './documentos';
import {
  SETOR_LABEL, SITUACAO_LABEL, TIPO_LABEL,
  declaracaoSituacaoPublica, habilitadaParaAtuar, listaComE, motivoSemValidadeInscricao,
  type FichaPublicaEmpresa, type LinhaPublica,
} from './empresas';
import {
  ESCALAS_FOLHA, ErroNaoCabe, Folha, cabecalhoOficial, emFolhaUnica, rodape, verificacao,
} from './pdfFolha';
import { fonteDoDocumento, type OpcaoFonte } from './pdfFonte';

/** Dados públicos e já carregados usados no extrato. Nada é buscado durante a montagem. */
export interface DadosEmpresaPublicaPdf {
  empresa: LinhaPublica;
  ficha: FichaPublicaEmpresa;
  obrasLicenciadas: number;
  obrasEmAndamento: number;
  emitidoEm: string;
}

const texto = (valor: string | null | undefined, ausente = 'Não informado') =>
  valor?.trim() || ausente;

function textoResponsaveis(ficha: FichaPublicaEmpresa): string {
  if (ficha.responsaveis.length === 0) return 'Nenhum responsável técnico ativo cadastrado.';
  return ficha.responsaveis
    .map((r) => `${r.nome} · ${r.conselho} ${r.registro_numero}${r.registro_uf ? `/${r.registro_uf.trim()}` : ''}`)
    .join('\n');
}

function validadeInscricao(empresa: LinhaPublica): string {
  return empresa.validade_ate
    ? dataExibicao(empresa.validade_ate)
    : motivoSemValidadeInscricao(empresa.situacao);
}

/**
 * Extrato informativo em uma folha A4 com a inscrição. A situação de cada
 * documento não é pública e não entra no extrato. O QR Code sempre aponta para a ficha viva, onde a situação atual
 * pode ser conferida. Não é certidão nem substitui documento oficial assinado.
 */
export async function gerarPdfEmpresaPublica(
  dados: DadosEmpresaPublicaPdf,
  logo?: string,
  origem: string = typeof window !== 'undefined' ? window.location.origin : '',
  fonte: OpcaoFonte = 'cadex',
): Promise<ArrayBuffer> {
  return emFolhaUnica(
    ESCALAS_FOLHA,
    (k) => montarExtrato(dados, logo, origem, k, fonte),
    'O extrato da empresa não coube em duas folhas A4. Atualize os dados e tente novamente.',
  );
}

async function montarExtrato(
  dados: DadosEmpresaPublicaPdf, logo: string | undefined, origem: string, k: number, opcaoFonte: OpcaoFonte,
): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf');
  const QRCode = (await import('qrcode')).default;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const fonte = await fonteDoDocumento(pdf, opcaoFonte);
  const { empresa, ficha } = dados;
  const url = `${origem}/consulta/empresa/${encodeURIComponent(empresa.codigo_cadex)}`;
  const qr = await QRCode.toDataURL(url, { margin: 0, errorCorrectionLevel: 'M', width: 240 });
  const endereco = url.replace(/^https?:\/\//, '');
  const habilitada = habilitadaParaAtuar(empresa);

  const f1 = new Folha(pdf, k, fonte);
  cabecalhoOficial(f1, logo);
  f1.faixa('EXTRATO PÚBLICO DA INSCRIÇÃO');
  f1.tabela([
    ['Código CADEX', empresa.codigo_cadex],
    ['Emitido em', instanteExibicao(dados.emitidoEm)],
    ['Situação', SITUACAO_LABEL[empresa.situacao]],
    ['Validade', validadeInscricao(empresa)],
  ], 4);
  f1.y += 2 * k;

  f1.secao('Identificação e inscrição');
  f1.tabela([
    ['Razão social', empresa.razao_social],
    ['Nome fantasia', texto(empresa.nome_fantasia, 'Não informado')],
    ['CNPJ', formatCnpj(empresa.cnpj)],
    ['Tipo', TIPO_LABEL[empresa.tipo]],
    ['Cadastro', empresa.cadastro_ativo === false ? 'Desativado' : 'Ativo'],
    ['Setores', empresa.setores.length > 0 ? empresa.setores.map((s) => SETOR_LABEL[s]).join(', ') : 'Não informado'],
    ['Contratantes ativas', empresa.tipo === 'terceirizada'
      ? (empresa.contratantes.length > 0 ? listaComE(empresa.contratantes) : 'Nenhuma contratante ativa vinculada')
      : 'Não se aplica a este tipo de empresa'],
    ['Processo de inscrição', texto(ficha.processo_numero)],
    ['Data do requerimento', ficha.data_requerimento ? dataExibicao(ficha.data_requerimento) : 'Não informada'],
    ['Portaria', texto(empresa.portaria_numero, 'Não publicada')],
    ['Data de publicação', empresa.portaria_data ? dataExibicao(empresa.portaria_data) : (empresa.portaria_numero ? 'Não informada' : 'Não publicada')],
    ['Natureza', 'Extrato informativo da consulta pública'],
  ]);

  f1.secao('Situação registrada');
  f1.bloco('Declaração pública', `${declaracaoSituacaoPublica(empresa)} ${habilitada ? '' : 'A empresa não pode atuar agora.'}`.trim());
  f1.tabela([
    ['Obras licenciadas e executadas em solo municipal', String(dados.obrasLicenciadas)],
    ['Obras em andamento hoje', String(dados.obrasEmAndamento)],
  ]);

  f1.secao('Responsáveis');
  f1.bloco('Representante legal', texto(ficha.representante, 'Não cadastrado'));
  f1.bloco('Responsáveis técnicos ativos', textoResponsaveis(ficha));

  verificacao(f1, {
    tarja: 'Extrato informativo, não certidão. Confira a situação atual no QR Code.',
    qr,
    endereco,
    informativo: true,
  });
  rodape(pdf, [
    'Documento público com minimização de dados (LGPD): sem CPF, contatos, endereços, arquivos ou observações internas.',
    `${empresa.codigo_cadex} · Emitido em ${instanteExibicao(dados.emitidoEm)} · Página 1 de 1`,
  ], fonte);

  if (pdf.getNumberOfPages() !== 1) throw new ErroNaoCabe();
  return pdf.output('arraybuffer');
}
