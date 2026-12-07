import { formatCnpj } from './cnpj';
import { dataExibicao, instanteExibicao } from './documentos';
import {
  SETOR_LABEL, SITUACAO_LABEL, SITUACOES_HABILITADAS, TIPO_LABEL,
  declaracaoSituacaoPublica, listaComE, motivoSemValidadeInscricao,
  type DocumentoPublico, type FichaPublicaEmpresa, type LinhaPublica,
} from './empresas';
import {
  ESCALAS_FOLHA, ErroNaoCabe, Folha, cabecalhoOficial, emFolhaUnica, rodape, verificacao,
} from './pdfFolha';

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

/** Situação objetiva do documento, sem nome de arquivo ou qualquer dado do envio. */
export function situacaoDocumentoPublico(d: DocumentoPublico): string {
  switch (d.situacao) {
    case 'nao_entregue': return 'Não entregue';
    case 'sem_validade': return 'Validade ausente';
    case 'vencido': return 'Vencido';
    case 'entregue': return 'Entregue';
  }
}

function validadeDocumentoPublico(d: DocumentoPublico): string {
  if (d.situacao === 'nao_entregue') return 'Não se aplica';
  if (d.situacao === 'sem_validade') return 'Não informada';
  if (d.validade) return dataExibicao(d.validade);
  return 'Sem validade prevista';
}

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
 * Extrato informativo em duas folhas A4: inscrição na primeira e documentos na
 * segunda. O QR Code sempre aponta para a ficha viva, onde a situação atual
 * pode ser conferida. Não é certidão nem substitui documento oficial assinado.
 */
export async function gerarPdfEmpresaPublica(
  dados: DadosEmpresaPublicaPdf,
  logo?: string,
  origem: string = typeof window !== 'undefined' ? window.location.origin : '',
): Promise<ArrayBuffer> {
  return emFolhaUnica(
    ESCALAS_FOLHA,
    (k) => montarExtrato(dados, logo, origem, k),
    'O extrato da empresa não coube em duas folhas A4. Atualize os dados e tente novamente.',
  );
}

async function montarExtrato(
  dados: DadosEmpresaPublicaPdf, logo: string | undefined, origem: string, k: number,
): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf');
  const QRCode = (await import('qrcode')).default;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const { empresa, ficha } = dados;
  const url = `${origem}/consulta/empresa/${encodeURIComponent(empresa.codigo_cadex)}`;
  const qr = await QRCode.toDataURL(url, { margin: 0, errorCorrectionLevel: 'M', width: 240 });
  const endereco = url.replace(/^https?:\/\//, '');
  const habilitada = empresa.cadastro_ativo !== false && SITUACOES_HABILITADAS.includes(empresa.situacao);

  const f1 = new Folha(pdf, k);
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
    `${empresa.codigo_cadex} · Emitido em ${instanteExibicao(dados.emitidoEm)} · Página 1 de 2`,
  ]);

  pdf.addPage('a4', 'portrait');
  const f2 = new Folha(pdf, k);
  cabecalhoOficial(f2, logo);
  f2.faixa('DOCUMENTOS DA INSCRIÇÃO');
  f2.tabela([
    ['Empresa', empresa.razao_social],
    ['Código CADEX', empresa.codigo_cadex],
  ]);
  f2.secao('Situação dos documentos exigidos pelo perfil da empresa');
  f2.grade(
    ['Documento', 'Exigência', 'Situação', 'Validade'],
    ficha.documentos.map((d) => [
      d.nome,
      d.obrigatorio ? 'Obrigatório' : 'Opcional',
      situacaoDocumentoPublico(d),
      validadeDocumentoPublico(d),
    ]),
    [47, 16, 18, 19],
  );
  f2.bloco(
    'Transparência e proteção de dados',
    '“Não entregue” indica ausência de registro de entrega. “Validade ausente” indica documento entregue sem a data exigida. “Vencido” indica validade anterior à data de emissão. Os arquivos documentais não são públicos.',
    0.9,
  );

  verificacao(f2, {
    tarja: 'A situação documental pode mudar. Consulte a ficha atual pelo QR Code.',
    qr,
    endereco,
    informativo: true,
  });
  rodape(pdf, [
    'Extrato informativo da inscrição; não constitui certidão de regularidade.',
    `${empresa.codigo_cadex} · Emitido em ${instanteExibicao(dados.emitidoEm)} · Página 2 de 2`,
  ]);

  if (pdf.getNumberOfPages() !== 2) throw new ErroNaoCabe();
  return pdf.output('arraybuffer');
}
