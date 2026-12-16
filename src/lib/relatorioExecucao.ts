import { formatCnpj } from './cnpj';
import type { ComunicacaoServico } from './comunicacoes';
import { nomeEmpresa, type Empresa } from './empresas';
import { TIPO_OBRA_LABEL, type LicencaComTrechos, type TipoObra } from './licencas';
import type { Relatorio } from './relatorio';

/**
 * Relatório de obras e serviços executados por uma empresa num período (área restrita).
 * Informativo: sai do que o CADEX registra na hora da emissão, sem conferência de arquivo.
 * Só entra o que está comprovado no sistema:
 * - obra licenciada com conclusão registrada no período ou, sem ela, licença cujo prazo
 *   terminou no período (cancelada não entra), em que a empresa é executora ou subcontratada;
 * - serviço programado com execução confirmada pela empresa;
 * - emergência registrada (já nasce executada).
 */
export interface Periodo { de: string; ate: string }

/** Guarda das comunicações: o relatório não cobre mais que isso. */
export const ANOS_MAXIMOS = 5;

/** Últimos 12 meses até hoje, como o mapa público. */
export function periodoPadrao(hoje: string): Periodo {
  const [a, m, d] = hoje.split('-').map(Number);
  const de = new Date(Date.UTC(a - 1, m - 1, d + 1)).toISOString().slice(0, 10);
  return { de, ate: hoje };
}

export function erroDoPeriodo(p: Periodo): string | null {
  if (!p.de || !p.ate) return 'Informe o início e o fim do período.';
  if (p.de > p.ate) return 'O início do período não pode ser depois do fim.';
  const [a, m, d] = p.ate.split('-').map(Number);
  const limite = new Date(Date.UTC(a - ANOS_MAXIMOS, m - 1, d)).toISOString().slice(0, 10);
  if (p.de < limite) return `O período pode ter no máximo ${ANOS_MAXIMOS} anos.`;
  return null;
}

const dataBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const noPeriodo = (dia: string | null, p: Periodo) => Boolean(dia && dia >= p.de && dia <= p.ate);

/** Dia (aaaa-mm-dd) de um instante no horário de Brasília. */
export function diaEmBrasilia(instante: string): string {
  return new Date(instante).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

export interface ObraExecutada {
  licenca: LicencaComTrechos;
  papel: 'executora' | 'subcontratada';
  /** Conclusão registrada ou, sem ela, o fim do prazo. */
  dia: string;
  concluida: boolean;
}

export function obrasExecutadas(licencas: LicencaComTrechos[], empresaId: string, p: Periodo, hoje: string): ObraExecutada[] {
  const r: ObraExecutada[] = [];
  for (const l of licencas) {
    if (l.situacao !== 'deferida' || l.excluida_em) continue;
    const papel = l.executora_id === empresaId ? 'executora' : l.subcontratada_id === empresaId ? 'subcontratada' : null;
    if (!papel) continue;
    const dia = l.concluida_em ?? (l.fim_previsto && l.fim_previsto < hoje ? l.fim_previsto : null);
    if (!dia || !noPeriodo(dia, p)) continue;
    r.push({ licenca: l, papel, dia, concluida: Boolean(l.concluida_em) });
  }
  return r.sort((a, b) => a.dia.localeCompare(b.dia) || (a.licenca.numero ?? '').localeCompare(b.licenca.numero ?? ''));
}

/** Dia que situa a comunicação no período: o fim do serviço programado; a data do fato da emergência. */
export function diaDaComunicacao(c: ComunicacaoServico): string {
  return c.tipo === 'emergencia' && c.ocorrido_em ? diaEmBrasilia(c.ocorrido_em) : c.fim_previsto;
}

export function servicosExecutados(comunicacoes: ComunicacaoServico[], p: Periodo, tipo: ComunicacaoServico['tipo']): ComunicacaoServico[] {
  return comunicacoes
    .filter((c) => c.tipo === tipo && c.execucao === 'executada' && noPeriodo(diaDaComunicacao(c), p))
    .sort((a, b) => diaDaComunicacao(a).localeCompare(diaDaComunicacao(b)) || a.id.localeCompare(b.id));
}

const local = (l: LicencaComTrechos) =>
  l.licenca_trechos.map((t) => [t.logradouro, t.bairro].filter(Boolean).join(', ')).join('; ');

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function relatorioExecucao(
  empresa: Empresa, licencas: LicencaComTrechos[], comunicacoes: ComunicacaoServico[], p: Periodo, hoje: string,
  porId: Map<string, Empresa>,
): Relatorio {
  const obras = obrasExecutadas(licencas, empresa.id, p, hoje);
  const programados = servicosExecutados(comunicacoes, p, 'programado');
  const emergencias = servicosExecutados(comunicacoes, p, 'emergencia');

  const linhaObra = ({ licenca: l, papel, dia, concluida }: ObraExecutada) => {
    const executora = l.executora_id ? porId.get(l.executora_id) : undefined;
    return [
      concluida ? dataBR(dia) : `${dataBR(dia)} (fim do prazo)`,
      l.tipos_obra.map((t) => TIPO_OBRA_LABEL[t as TipoObra] ?? t).join(', ') || (l.tipo_intervencao === 'servico' ? 'Serviço' : 'Obra'),
      `Licença ${l.numero ?? 'sem número'} · ${l.processo_sei}`,
      local(l),
      l.escopo,
      papel === 'executora' ? 'Executora'
        : `Subcontratada${executora ? ` de ${nomeEmpresa(executora)}` : l.executora_razao_social ? ` de ${l.executora_razao_social}` : ''}`,
    ];
  };
  const linhaProgramado = (c: ComunicacaoServico) => [
    c.inicio_previsto === c.fim_previsto ? dataBR(c.fim_previsto) : `${dataBR(c.inicio_previsto)} a ${dataBR(c.fim_previsto)}`,
    c.tipo_servico || 'Serviço programado',
    c.programacao_id ? 'Programação semanal' : 'Comunicação avulsa',
    c.local_servico,
    c.descricao,
    c.execucao_em ? `Execução confirmada em ${dataBR(diaEmBrasilia(c.execucao_em))}` : 'Execução confirmada',
  ];
  const linhaEmergencia = (c: ComunicacaoServico) => [
    dataBR(diaDaComunicacao(c)),
    c.tipo_servico || 'Emergência',
    c.protocolo_cisp ? `Protocolo CISP ${c.protocolo_cisp}` : 'Sem protocolo CISP',
    c.local_servico,
    c.descricao,
    '',
  ];

  const grupos = [
    { titulo: `Obras licenciadas executadas (${obras.length})`, linhas: obras.map(linhaObra) },
    { titulo: `Serviços programados executados (${programados.length})`, linhas: programados.map(linhaProgramado) },
    { titulo: `Emergências atendidas (${emergencias.length})`, linhas: emergencias.map(linhaEmergencia) },
  ].filter((g) => g.linhas.length > 0);

  return {
    titulo: 'Relatório de obras e serviços executados',
    arquivo: `cadex-executados-${empresa.codigo_cadex.toLowerCase()}`,
    filtros: [
      `Empresa: ${empresa.razao_social}${empresa.nome_fantasia?.trim() ? ` (${empresa.nome_fantasia.trim()})` : ''} · ${empresa.codigo_cadex} · CNPJ ${formatCnpj(empresa.cnpj)}.`,
      `Período: de ${dataBR(p.de)} a ${dataBR(p.ate)}.`,
      `Totais: ${plural(obras.length, 'obra licenciada', 'obras licenciadas')}, ${plural(programados.length, 'serviço programado', 'serviços programados')} e ${plural(emergencias.length, 'emergência', 'emergências')}.`,
      'Critério: obra com conclusão registrada no período ou, sem ela, licença cujo prazo terminou no período, com a empresa como executora ou subcontratada (licença cancelada não entra); serviço programado com execução confirmada pela empresa; emergência registrada.',
      'Relatório informativo, gerado a partir dos registros do CADEX na data da emissão.',
    ],
    colunas: ['Data', 'Tipo', 'Identificação', 'Local', 'Descrição', 'Papel ou confirmação'],
    grupos,
  };
}
