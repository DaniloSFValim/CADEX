import { describe, expect, it } from 'vitest';
import { gerarPdfEmpresaPublica } from './empresaPublicaPdf';
import { declaracaoSituacaoPublica, type LinhaPublica } from './empresas';
const empresa: LinhaPublica = { codigo_cadex:'CADEX-OPE-2026-0067', razao_social:'Empresa Pública de Teste Ltda.', nome_fantasia:null, cnpj:'33444555000181',tipo:'operadora',setores:['telecom'],situacao:'em_analise',validade_ate:null,portaria_numero:null,portaria_data:null,contratantes:[],logo_arquivo:null };
describe('extrato público compartilhável', () => {
  it('gera PDF válido de uma folha, sem situação de documentos', async () => {
    const bytes = await gerarPdfEmpresaPublica({empresa, ficha:{processo_numero:null,data_requerimento:null,representante:null,responsaveis:[]},obrasLicenciadas:0,obrasEmAndamento:0,emitidoEm:'2026-12-07T19:16:00Z'}, undefined, 'https://cadex.example.test');
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(bytes.slice(0,5))).toBe('%PDF-');
    const texto = new TextDecoder('latin1').decode(bytes);
    expect(texto).not.toContain('DOCUMENTOS DA INSCRI');
    expect(texto).not.toMatch(/\/Count 2\b/);
  });
  it('não declara regularidade para cadastro desativado nem para pendente de documentos', () => {
    expect(declaracaoSituacaoPublica({...empresa,situacao:'apta',cadastro_ativo:false})).not.toContain('em dia');
    expect(declaracaoSituacaoPublica({...empresa,situacao:'pendente_documentos'})).not.toContain('em dia');
  });
});
