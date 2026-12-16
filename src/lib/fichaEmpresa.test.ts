import { describe, expect, it } from 'vitest';
import type { Empresa, Registro } from './empresas';
import { SECOES_FICHA, gerarPdfFichaEmpresa, montarFicha, type DadosFicha } from './fichaEmpresa';

const empresa = {
  id: 'e1', codigo_cadex: 'CADEX-TER-2026-0003', cnpj: '33444555000181', razao_social: 'Terceirizada de Teste Ltda.',
  nome_fantasia: '  ', tipo: 'terceirizada', setores: ['telecom'], email: 'contato@teste.com.br', telefone: null,
  cep: '24020-000', logradouro: 'Rua X', numero: '10', complemento: null, bairro: 'Centro', cidade: 'Niterói', uf: 'RJ',
  observacoes: null, representante: null, ativa: true, teste: false, executa_obras: false, situacao: 'apta',
  processo_numero: '9900.001/2026', data_requerimento: '2026-03-02', portaria_numero: '12/2026', portaria_data: '2026-04-01',
  validade_ate: '2027-04-01', notificacao_data: null, logo_arquivo: null, criado_em: '2026-03-02T12:00:00Z',
  atualizado_em: '2026-04-01T12:00:00Z',
} as unknown as Empresa;

const rt = (i: number): Registro => ({
  id: `rt${i}`, ativo: true, nome: `Responsável ${i}`, cpf: '52998224725', conselho: 'CREA', registro_numero: `${1000 + i}`,
  registro_uf: 'RJ', art_rrt_numero: null,
});

const dados = (n = 2): DadosFicha => ({
  empresa, todas: [empresa], vinculos: [], orgaos: [], tipos: [], docs: [],
  historico: [{ id: 'h1', de: 'em_analise', para: 'apta', portaria_numero: '12/2026', portaria_data: '2026-04-01', em: '2026-04-01T15:00:00Z' }],
  rt: Array.from({ length: n }, (_, i) => rt(i + 1)),
});

const todas = SECOES_FICHA.map((s) => s.chave);

describe('ficha interna da empresa', () => {
  it('monta as seções escolhidas, na ordem, sem nome fantasia vazio', () => {
    const c = montarFicha(dados(), ['cadastro', 'rt'], '2026-12-16', true);
    expect(c.nomeFantasia).toBeNull();
    expect(c.situacao).toBe('APTA');
    expect(c.blocos.map((b) => b.titulo)).toEqual(['Dados cadastrais', 'Responsáveis técnicos']);
    expect(c.blocos[0].campos).toContainEqual(['Telefone', 'Não informado']);
    expect(c.blocos[1].tabela?.linhas[0][1]).toBe('529.982.247-25');
  });

  it('nunca inclui documentos para quem não edita', () => {
    expect(montarFicha(dados(), todas, '2026-12-16', false).blocos.map((b) => b.titulo)).not.toContain('Documentos');
    expect(montarFicha(dados(), todas, '2026-12-16', true).blocos.map((b) => b.titulo)).toContain('Documentos');
  });

  it('gera PDF no padrão, com rodapé de uso interno, e continua em outra folha', async () => {
    const curta = await gerarPdfFichaEmpresa(montarFicha(dados(), todas, '2026-12-16', true), '2026-12-16T15:00:00Z', 'Servidor Teste', undefined, 'reserva');
    expect(new TextDecoder().decode(curta.slice(0, 5))).toBe('%PDF-');
    const texto = new TextDecoder('latin1').decode(curta);
    expect(texto).toContain('FICHA DA EMPRESA');
    expect(texto).toContain('Uso interno da SECONSER');
    expect(texto).toContain('Página 1 de 1');

    const longa = await gerarPdfFichaEmpresa(montarFicha(dados(60), todas, '2026-12-16', true), '2026-12-16T15:00:00Z', 'Servidor Teste', undefined, 'reserva');
    const t2 = new TextDecoder('latin1').decode(longa);
    expect(t2).toMatch(/Página 1 de [2-9]/);
    expect(t2).toContain('CADEX-TER-2026-0003 \\(continuação\\)');
  });
});
