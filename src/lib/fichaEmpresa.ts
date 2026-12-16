import { formatCnpj, formatCpf } from './cnpj';
import { instanteExibicao } from './documentos';
import {
  ESTADO_LABEL, SITUACAO_LABEL, descricaoEmpresa, estadoDocumento, nomeEmpresa, rotuloContratante, situacaoEfetiva,
  ultimoPorTipo, type Documento, type Empresa, type Historico, type Registro, type TipoDocumento, type Vinculo,
} from './empresas';
import { ESCALAS_FOLHA, FolhaContinua, cabecalhoOficial, rodape } from './pdfFolha';
import { fonteDoDocumento, type OpcaoFonte } from './pdfFonte';
import type { Orgao } from './orgaos';

/**
 * Ficha interna da empresa (área restrita): o mesmo conteúdo na tela e no PDF, no padrão dos
 * documentos do CADEX. É uso interno, com dados pessoais (CPF de responsáveis técnicos, contatos);
 * não é certidão nem ato oficial, e não tem conferência de arquivo.
 */
export type SecaoFicha = 'cadastro' | 'inscricao' | 'vinculos' | 'rt' | 'documentos';

export const SECOES_FICHA: { chave: SecaoFicha; rotulo: string; soGestor?: boolean }[] = [
  { chave: 'cadastro', rotulo: 'Dados cadastrais' },
  { chave: 'inscricao', rotulo: 'Inscrição e histórico' },
  { chave: 'vinculos', rotulo: 'Vínculos' },
  { chave: 'rt', rotulo: 'Responsáveis técnicos' },
  { chave: 'documentos', rotulo: 'Situação dos documentos', soGestor: true },
];

export interface DadosFicha {
  empresa: Empresa;
  todas: Empresa[];
  vinculos: Vinculo[];
  orgaos: Orgao[];
  historico: Historico[];
  rt: Registro[];
  tipos: TipoDocumento[];
  docs: Documento[];
}

export interface TabelaFicha { rotulo: string; cabecalho: string[]; linhas: string[][]; proporcoes: number[]; vazio: string }
export interface BlocoFicha { titulo: string; campos: [string, string][]; tabela?: TabelaFicha }

export interface ConteudoFicha {
  codigo: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  situacao: string;
  blocos: BlocoFicha[];
}

const NAO_INFORMADO = 'Não informado';
const txt = (v: unknown) => (v == null ? '' : String(v));
const ou = (v: string | null | undefined) => v?.trim() || NAO_INFORMADO;
const dataBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

const nomesEmpresas = (l: (Empresa | undefined)[]) =>
  l.filter((x): x is Empresa => Boolean(x)).map((x) => `${nomeEmpresa(x)} (${x.codigo_cadex})`).join('; ') || '—';

/** Monta o conteúdo da ficha com as seções escolhidas. Documentos só para quem edita. */
export function montarFicha(d: DadosFicha, secoes: SecaoFicha[], hoje: string, podeEditar: boolean): ConteudoFicha {
  const { empresa: e } = d;
  const porId = new Map(d.todas.map((x) => [x.id, x]));
  const orgaosPorId = new Map(d.orgaos.map((o) => [o.id, o]));
  const ativos = d.vinculos.filter((v) => !v.fim);
  const contratantes = ativos.filter((v) => v.contratada_id === e.id)
    .map((v) => rotuloContratante(v, porId, orgaosPorId))
    .filter((x): x is string => Boolean(x));
  const contratadas = ativos.filter((v) => v.contratante_id === e.id).map((v) => porId.get(v.contratada_id));
  const ultimos = ultimoPorTipo(d.docs);
  const blocos: BlocoFicha[] = [];

  if (secoes.includes('cadastro')) {
    blocos.push({ titulo: 'Dados cadastrais', campos: [
      ['CNPJ', formatCnpj(e.cnpj)],
      ['Tipo', descricaoEmpresa(e)],
      ['E-mail', ou(e.email)],
      ['Telefone', ou(e.telefone)],
      ['Endereço', ou([[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro,
        [e.cidade, e.uf].filter(Boolean).join('/'), e.cep && `CEP ${e.cep}`].filter(Boolean).join(' – '))],
      ['Observações', ou(e.observacoes)],
    ] });
  }
  if (secoes.includes('inscricao')) {
    blocos.push({
      titulo: 'Inscrição no CADEX',
      campos: [
        ['Nº do processo', ou(e.processo_numero)],
        ['Data do requerimento', ou(dataBR(e.data_requerimento))],
        ['Portaria', ou(e.portaria_numero)],
        ['Publicada em', ou(dataBR(e.portaria_data))],
        ['Válida até', ou(dataBR(e.validade_ate))],
      ],
      tabela: {
        rotulo: 'Histórico de situação',
        cabecalho: ['Data', 'De', 'Para', 'Portaria'],
        proporcoes: [1, 2, 2, 2],
        vazio: 'Sem mudanças de situação registradas.',
        linhas: d.historico.map((h) => [
          new Date(h.em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          h.de ? SITUACAO_LABEL[h.de] : '—', SITUACAO_LABEL[h.para],
          h.portaria_numero ? `${h.portaria_numero}${h.portaria_data ? ` (${dataBR(h.portaria_data)})` : ''}` : '—',
        ]),
      },
    });
  }
  if (secoes.includes('vinculos')) {
    blocos.push({ titulo: 'Vínculos de contratação ativos', campos: [
      ...(e.tipo === 'terceirizada' ? [['Contratada por', contratantes.join('; ') || '—'] as [string, string]] : []),
      [e.tipo === 'terceirizada' ? 'Subcontratadas' : 'Terceirizadas contratadas', nomesEmpresas(contratadas)],
    ] });
  }
  if (secoes.includes('rt')) {
    blocos.push({ titulo: 'Responsáveis técnicos', campos: [], tabela: {
      rotulo: 'Responsáveis técnicos ativos',
      cabecalho: ['Nome', 'CPF', 'Registro', 'ART/RRT'],
      proporcoes: [3, 2, 2, 2],
      vazio: 'Nenhum responsável técnico cadastrado.',
      linhas: d.rt.map((r) => [
        txt(r.nome), formatCpf(txt(r.cpf)),
        `${txt(r.conselho)} ${txt(r.registro_numero)}${r.registro_uf ? `/${txt(r.registro_uf)}` : ''}`,
        txt(r.art_rrt_numero) || '—',
      ]),
    } });
  }
  if (secoes.includes('documentos') && podeEditar) {
    blocos.push({ titulo: 'Documentos', campos: [], tabela: {
      rotulo: 'Situação dos documentos',
      cabecalho: ['Documento', 'Fundamento', 'Situação', 'Validade'],
      proporcoes: [3, 3, 2, 1.4],
      vazio: 'Nenhum documento exigido para este tipo de empresa.',
      linhas: d.tipos.map((t) => {
        const doc = ultimos.get(t.codigo);
        const est = estadoDocumento(t, doc, hoje);
        return [
          t.nome, t.fundamento,
          est === 'pendente' ? (t.obrigatorio ? 'Pendente' : 'Não se aplica / não enviado') : ESTADO_LABEL[est],
          doc?.validade ? dataBR(doc.validade) : '—',
        ];
      }),
    } });
  }

  return {
    codigo: e.codigo_cadex,
    razaoSocial: e.razao_social,
    nomeFantasia: e.nome_fantasia?.trim() || null,
    situacao: SITUACAO_LABEL[situacaoEfetiva(e, hoje)],
    blocos,
  };
}

const TITULO = 'FICHA DA EMPRESA';

/**
 * PDF da ficha no padrão dos documentos do CADEX: brasão e órgão, faixa petróleo, campos e tabelas
 * com borda em Public Sans; continua em outras folhas, com brasão e órgão no topo de cada uma, e
 * "Página X de Y" no rodapé.
 */
export async function gerarPdfFichaEmpresa(
  c: ConteudoFicha, emitidoEm: string, emitidoPor: string, logo?: string, opcaoFonte: OpcaoFonte = 'cadex',
): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const fonte = await fonteDoDocumento(pdf, opcaoFonte);
  pdf.setProperties({ title: `Ficha da empresa ${c.codigo}`, subject: 'CADEX', creator: 'CADEX - SECONSER Niterói' });
  const k = ESCALAS_FOLHA[0];
  const f = new FolhaContinua(pdf, k, fonte, logo, `Ficha da empresa ${c.codigo}`);

  cabecalhoOficial(f, logo);
  f.faixa(TITULO);
  f.tabela([
    ['Razão social', c.razaoSocial],
    ['Código CADEX', c.codigo],
    ['Nome fantasia', c.nomeFantasia ?? NAO_INFORMADO],
    ['Situação', c.situacao],
  ]);

  for (const b of c.blocos) {
    f.secao(b.titulo);
    if (b.campos.length) f.tabela(b.campos);
    if (b.tabela) {
      if (b.tabela.linhas.length) f.grade(b.tabela.cabecalho, b.tabela.linhas, b.tabela.proporcoes);
      else f.bloco(b.tabela.rotulo, b.tabela.vazio);
    }
  }
  if (c.blocos.length === 0) f.bloco('Conteúdo', 'Nenhuma seção escolhida.');

  const paginas = pdf.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    pdf.setPage(p);
    rodape(pdf, [
      'Uso interno da SECONSER. Contém dados pessoais (LGPD): não divulgar. Não é certidão nem ato oficial.',
      `${c.codigo} · Emitida em ${instanteExibicao(emitidoEm)} por ${emitidoPor} · Página ${p} de ${paginas}`,
    ], fonte);
  }
  return pdf.output('arraybuffer');
}
