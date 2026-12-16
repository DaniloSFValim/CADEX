import { describe, expect, it } from 'vitest';
import type { ComunicacaoServico } from './comunicacoes';
import type { Empresa } from './empresas';
import type { LicencaComTrechos } from './licencas';
import {
  diaEmBrasilia, erroDoPeriodo, obrasExecutadas, periodoPadrao, relatorioExecucao, servicosExecutados,
} from './relatorioExecucao';

const emp = (id: string, extra: Partial<Empresa> = {}): Empresa => ({
  id, codigo_cadex: `CADEX-TEL-2026-${id}`, razao_social: `Empresa ${id} Ltda.`, nome_fantasia: null, cnpj: '11222333000181',
  tipo: 'terceirizada', setores: ['telecom'], situacao: 'apta', ativa: true, teste: false, validade_ate: null, ...extra,
} as Empresa);

const lic = (numero: string, o: Partial<LicencaComTrechos> = {}): LicencaComTrechos => ({
  id: numero, numero, setor: 'telecom', processo_sei: `P-${numero}`, tipos_obra: ['vala'], escopo: `Escopo ${numero}`,
  tipo_intervencao: 'obra', executora_id: 'e1', contratante_id: 'op', subcontratada_id: null, orgao_contratante_id: null,
  executora_razao_social: null, contratante_razao_social: null, contratante_cpf: null, situacao: 'deferida',
  inicio_previsto: '2026-03-01', fim_previsto: '2026-03-30', concluida_em: null, excluida_em: null,
  licenca_trechos: [{ logradouro: 'Rua A', bairro: 'Centro' }], ...o,
} as unknown as LicencaComTrechos);

const com = (id: string, o: Partial<ComunicacaoServico> = {}): ComunicacaoServico => ({
  id, empresa_id: 'e1', tipo: 'programado', tipo_servico: 'Troca de cabo', responsavel: 'Fulano', placas: ['ABC1D23'],
  local_servico: 'Rua B', descricao: 'Serviço', inicio_previsto: '2026-05-04', fim_previsto: '2026-05-05',
  comunicado_em: '2026-05-01T12:00:00Z', ocorrido_em: null, protocolo_cisp: null, inicio_lat: null, inicio_lng: null,
  fim_lat: null, fim_lng: null, programacao_id: 'p1', execucao: 'executada', execucao_em: '2026-05-06T13:00:00Z',
  execucao_motivo: null, remarcada_de: null, ...o,
} as ComunicacaoServico);

const P = { de: '2026-01-01', ate: '2026-12-31' };
const HOJE = '2026-12-16';

describe('período', () => {
  it('abre nos últimos 12 meses até hoje', () => {
    expect(periodoPadrao('2026-12-16')).toEqual({ de: '2025-12-17', ate: '2026-12-16' });
  });
  it('recusa período invertido, incompleto ou maior que 5 anos', () => {
    expect(erroDoPeriodo({ de: '2026-12-01', ate: '2026-11-01' })).toMatch(/não pode ser depois/);
    expect(erroDoPeriodo({ de: '', ate: '2026-11-01' })).toMatch(/Informe/);
    expect(erroDoPeriodo({ de: '2021-12-15', ate: '2026-12-16' })).toMatch(/5 anos/);
    expect(erroDoPeriodo({ de: '2021-12-16', ate: '2026-12-16' })).toBeNull();
  });
  it('situa o instante no dia de Brasília', () => {
    expect(diaEmBrasilia('2026-05-06T02:00:00Z')).toBe('2026-05-05');
  });
});

describe('obrasExecutadas', () => {
  it('conta conclusão registrada ou prazo terminado, como executora ou subcontratada, e só no período', () => {
    const r = obrasExecutadas([
      lic('1/2026', { concluida_em: '2026-04-10' }),
      lic('2/2026'), // prazo terminou em 30/03
      lic('3/2026', { executora_id: 'outra', subcontratada_id: 'e1', fim_previsto: '2026-06-30' }),
      lic('4/2026', { situacao: 'cancelada' }),
      lic('5/2026', { executora_id: 'outra', contratante_id: 'e1' }), // só contratou
      lic('6/2026', { fim_previsto: '2026-12-20' }), // ainda em execução
      lic('7/2025', { concluida_em: '2025-12-20' }), // fora do período
      lic('8/2026', { situacao: 'em_analise' }),
    ], 'e1', P, HOJE);
    expect(r.map((o) => [o.licenca.numero, o.papel, o.dia, o.concluida])).toEqual([
      ['2/2026', 'executora', '2026-03-30', false],
      ['1/2026', 'executora', '2026-04-10', true],
      ['3/2026', 'subcontratada', '2026-06-30', false],
    ]);
  });
});

describe('servicosExecutados', () => {
  it('só os confirmados como executados, pelo fim do serviço ou pela data do fato', () => {
    const lista = [
      com('a'),
      com('b', { execucao: 'prevista' }),
      com('c', { execucao: 'adiada', execucao_motivo: 'chuva' }),
      com('d', { fim_previsto: '2027-01-02' }),
      com('e', { tipo: 'emergencia', ocorrido_em: '2026-01-01T02:00:00Z', fim_previsto: '2026-01-01' }), // 31/12/2025 em Brasília
      com('f', { tipo: 'emergencia', ocorrido_em: '2026-02-10T15:00:00Z', fim_previsto: '2026-02-10', protocolo_cisp: '777' }),
    ];
    expect(servicosExecutados(lista, P, 'programado').map((c) => c.id)).toEqual(['a']);
    expect(servicosExecutados(lista, P, 'emergencia').map((c) => c.id)).toEqual(['f']);
  });
});

describe('relatorioExecucao', () => {
  const porId = new Map([['e1', emp('e1')], ['outra', emp('outra', { nome_fantasia: 'Outra' })]]);
  it('separa obras, serviços e emergências, com totais e sem placas nem responsável', () => {
    const r = relatorioExecucao(emp('e1'), [
      lic('1/2026', { concluida_em: '2026-04-10' }),
      lic('3/2026', { executora_id: 'outra', subcontratada_id: 'e1', fim_previsto: '2026-06-30' }),
    ], [com('a'), com('f', { tipo: 'emergencia', ocorrido_em: '2026-02-10T15:00:00Z', fim_previsto: '2026-02-10', protocolo_cisp: '777' })], P, HOJE, porId);
    expect(r.grupos.map((g) => g.titulo)).toEqual([
      'Obras licenciadas executadas (2)', 'Serviços programados executados (1)', 'Emergências atendidas (1)']);
    expect(r.grupos[0].linhas[0]).toEqual(['10/04/2026', 'Abertura de vala', 'Licença 1/2026 · P-1/2026', 'Rua A, Centro', 'Escopo 1/2026', 'Executora']);
    expect(r.grupos[0].linhas[1][0]).toBe('30/06/2026 (fim do prazo)');
    expect(r.grupos[0].linhas[1][5]).toBe('Subcontratada de Outra');
    expect(r.grupos[1].linhas[0]).toEqual(['04/05/2026 a 05/05/2026', 'Troca de cabo', 'Programação semanal', 'Rua B', 'Serviço', 'Execução confirmada em 06/05/2026']);
    expect(r.grupos[2].linhas[0][2]).toBe('Protocolo CISP 777');
    expect(r.filtros).toContain('Período: de 01/01/2026 a 31/12/2026.');
    expect(r.filtros).toContain('Totais: 2 obras licenciadas, 1 serviço programado e 1 emergência.');
    expect(JSON.stringify(r)).not.toMatch(/ABC1D23|Fulano/);
  });
  it('sem nada no período, não há grupo e os totais dizem zero', () => {
    const r = relatorioExecucao(emp('e1'), [], [], P, HOJE, porId);
    expect(r.grupos).toEqual([]);
    expect(r.filtros).toContain('Totais: 0 obras licenciadas, 0 serviços programados e 0 emergências.');
  });
});
