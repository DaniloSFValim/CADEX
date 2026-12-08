import { describe, expect, it } from 'vitest';
import {
  FILTRO_SITUACAO_PUBLICA, casaComFiltroPublico, habilitadaParaAtuar, nomeLimpoParaGravar, oQueAEmpresaFaz, seloPublico, type Setor,
  estadoDocumento, podeAtuar, resumoDocumentos, situacaoEfetiva, situacoesDoFiltro, somaDias, ultimoPorTipo,
  type Documento, type TipoDocumento,
} from './empresas';

const HOJE = '2026-09-24';

const tipo = (codigo: string, obrigatorio: boolean, tem_validade: boolean): TipoDocumento =>
  ({ codigo, nome: codigo, fundamento: '', obrigatorio, tem_validade, ordem: 0 });

const doc = (
  tipo: string, validade: string | null, enviado_em = '2026-09-01T00:00:00Z', status: Documento['status'] = 'entregue',
): Documento => ({ id: tipo + enviado_em, empresa_id: 'e', tipo, arquivo: null, nome_arquivo: null, validade, status, enviado_em });

describe('estadoDocumento', () => {
  const certidao = tipo('CND', true, true);

  it('sem arquivo é pendente', () => {
    expect(estadoDocumento(certidao, undefined, HOJE)).toBe('pendente');
  });

  it('marcado de volta como pendente conta como pendente', () => {
    expect(estadoDocumento(tipo('CARTAO', true, false), doc('CARTAO', null, undefined, 'pendente'), HOJE)).toBe('pendente');
  });

  it('entregue sem validade, em documento que não vence, está ok', () => {
    expect(estadoDocumento(tipo('CARTAO', true, false), doc('CARTAO', null), HOJE)).toBe('ok');
  });

  it('documento sem validade está sempre em dia', () => {
    expect(estadoDocumento(tipo('CNPJ', true, false), doc('CNPJ', null), HOJE)).toBe('ok');
  });

  it('vence hoje ainda vale; ontem já venceu', () => {
    expect(estadoDocumento(certidao, doc('CND', HOJE), HOJE)).toBe('vence_em_breve');
    expect(estadoDocumento(certidao, doc('CND', '2026-09-23'), HOJE)).toBe('vencido');
  });

  it('avisa com 30 dias de antecedência', () => {
    expect(estadoDocumento(certidao, doc('CND', '2026-10-24'), HOJE)).toBe('vence_em_breve');
    expect(estadoDocumento(certidao, doc('CND', '2026-10-25'), HOJE)).toBe('ok');
  });
});

describe('somaDias', () => {
  it('atravessa fim de mês e de ano', () => {
    expect(somaDias('2026-09-24', 30)).toBe('2026-10-24');
    expect(somaDias('2026-12-20', 15)).toBe('2027-01-04');
  });
});

describe('ultimoPorTipo e resumoDocumentos', () => {
  it('vale o último envio de cada tipo', () => {
    const antigo = doc('CND', '2026-01-01', '2026-01-01T00:00:00Z');
    const novo = doc('CND', '2027-01-01', '2026-09-01T00:00:00Z');
    expect(ultimoPorTipo([antigo, novo]).get('CND')).toBe(novo);
    expect(ultimoPorTipo([novo, antigo]).get('CND')).toBe(novo);
  });

  it('conta obrigatórios faltando, vencidos e vencendo', () => {
    const tipos = [
      tipo('A', true, false),   // faltando
      tipo('B', true, true),    // vencido
      tipo('C', true, true),    // vencendo
      tipo('D', false, false),  // opcional faltando: não conta
    ];
    const r = resumoDocumentos(tipos, [doc('B', '2026-01-01'), doc('C', '2026-10-01')], HOJE);
    expect(r).toEqual({ faltando: 1, vencidos: 1, vencendo: 1 });
  });
});

describe('situacaoEfetiva', () => {
  it('APTA fora da validade volta a PENDENTE DE DOCUMENTOS; outras situações não mudam', () => {
    expect(situacaoEfetiva({ situacao: 'apta', validade_ate: '2027-09-20' }, HOJE)).toBe('apta');
    expect(situacaoEfetiva({ situacao: 'apta', validade_ate: '2026-09-23' }, HOJE)).toBe('pendente_documentos');
    expect(situacaoEfetiva({ situacao: 'em_analise', validade_ate: '2026-09-23' }, HOJE)).toBe('em_analise');
  });

  it('só APTA pode atuar', () => {
    expect(podeAtuar('apta')).toBe(true);
    expect(podeAtuar('pendente_documentos')).toBe(false);
    expect(podeAtuar('em_analise')).toBe(false);
  });
});

describe('situacoesDoFiltro', () => {
  it('cada filtro abrange só a própria situação', () => {
    expect(situacoesDoFiltro('apta')).toEqual(['apta']);
    expect(situacoesDoFiltro('pendente_documentos')).toEqual(['pendente_documentos']);
    expect(situacoesDoFiltro('em_analise')).toEqual(['em_analise']);
  });
  it('vazio abrange as três situações', () => {
    expect(situacoesDoFiltro('').sort()).toEqual(['apta', 'em_analise', 'pendente_documentos']);
  });
  it('valor desconhecido não abrange nada', () => {
    expect(situacoesDoFiltro('inexistente')).toEqual([]);
  });
});

describe('oQueAEmpresaFaz', () => {
  const base = { tipo: 'terceirizada' as const, setores: ['telecom'] as Setor[], situacao: 'apta' as const, contratantes: [] as string[] };
  it('operadora: regularidade na Anatel declarada na inscrição', () => {
    expect(oQueAEmpresaFaz({ ...base, tipo: 'operadora' }))
      .toBe('Operadora de serviços de telecomunicações, com regularidade junto à Anatel declarada na inscrição.');
  });
  it('terceirizada com contratantes diz quem contrata e para quê', () => {
    expect(oQueAEmpresaFaz({ ...base, contratantes: ['OpUm', 'OpDois', 'OpTres'] }))
      .toBe('Contratada por OpUm, OpDois e OpTres para mão de obra de construção e manutenção de infraestrutura de telecomunicações.');
  });
  it('terceirizada sem contratante vinculado', () => {
    expect(oQueAEmpresaFaz({ ...base, setores: ['gas', 'drenagem'] }))
      .toBe('Terceirizada para mão de obra de construção e manutenção de infraestrutura de gás e drenagem.');
  });
  it('empresa que não pode atuar agora não ganha a frase de habilitação', () => {
    expect(oQueAEmpresaFaz({ ...base, tipo: 'operadora', situacao: 'pendente_documentos' })).toBe('Inscrita para: Telecomunicações. Não pode atuar agora.');
  });
  it('concessionária mantém os setores', () => {
    expect(oQueAEmpresaFaz({ ...base, tipo: 'concessionaria', setores: ['gas'] })).toBe('Pode executar: Gás.');
  });
  it('apta com cadastro desativado também não ganha a frase de habilitação', () => {
    expect(oQueAEmpresaFaz({ ...base, tipo: 'concessionaria', setores: ['gas'], cadastro_ativo: false })).toBe('Inscrita para: Gás. Não pode atuar agora.');
  });
});

describe('cadastro desativado na consulta pública', () => {
  const apta = { situacao: 'apta' as const, cadastro_ativo: true };
  const desativada = { situacao: 'apta' as const, cadastro_ativo: false };
  it('só pode atuar quem está apta e com cadastro ativo', () => {
    expect(habilitadaParaAtuar(apta)).toBe(true);
    expect(habilitadaParaAtuar({ situacao: 'apta' })).toBe(true);
    expect(habilitadaParaAtuar(desativada)).toBe(false);
    expect(habilitadaParaAtuar({ situacao: 'em_analise', cadastro_ativo: true })).toBe(false);
  });
  it('o selo mostra o cadastro desativado no lugar da situação da inscrição', () => {
    expect(seloPublico(apta)).toBe('apta');
    expect(seloPublico(desativada)).toBe('desativada');
    expect(seloPublico({ situacao: 'pendente_documentos', cadastro_ativo: false })).toBe('desativada');
  });
  it('o filtro público oferece exclusivamente as três situações oficiais', () => {
    expect(FILTRO_SITUACAO_PUBLICA.map((f) => f.valor)).toEqual(['em_analise', 'pendente_documentos', 'apta']);
  });
  it('desativada aparece sem filtro, mas nunca como apta ou como quarta situação', () => {
    expect(casaComFiltroPublico(desativada, 'apta')).toBe(false);
    expect(casaComFiltroPublico(desativada, 'desativada')).toBe(false);
    expect(casaComFiltroPublico({ situacao: 'em_analise', cadastro_ativo: true }, 'em_analise')).toBe(true);
    expect(casaComFiltroPublico({ situacao: 'pendente_documentos', cadastro_ativo: true }, 'pendente_documentos')).toBe(true);
    expect(casaComFiltroPublico(desativada, '')).toBe(true);
    expect(casaComFiltroPublico(apta, 'apta')).toBe(true);
    expect(casaComFiltroPublico(apta, 'desativada')).toBe(false);
  });
});

describe('nome gravado sem espaços sobrando', () => {
  it('tira espaços das pontas e repetidos no meio', () => {
    expect(nomeLimpoParaGravar('  MUNDIVOX  COMUNICAÇÕES   LTDA. ')).toBe('MUNDIVOX COMUNICAÇÕES LTDA.');
  });
  it('vazio ou só espaços vira nulo', () => {
    expect(nomeLimpoParaGravar('   ')).toBeNull();
    expect(nomeLimpoParaGravar(null)).toBeNull();
  });
});
