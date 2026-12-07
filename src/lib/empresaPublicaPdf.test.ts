import { describe, expect, it } from 'vitest';
import { gerarPdfEmpresaPublica } from './empresaPublicaPdf';
import { declaracaoSituacaoPublica, type LinhaPublica } from './empresas';
const empresa: LinhaPublica = { codigo_cadex:'CADEX-OPE-2026-0067', razao_social:'Empresa Pública de Teste Ltda.', nome_fantasia:null, cnpj:'33444555000181',tipo:'operadora',setores:['telecom'],situacao:'em_analise',validade_ate:null,portaria_numero:null,portaria_data:null,contratantes:[],logo_arquivo:null };
describe('extrato público compartilhável', () => {
  it('gera PDF válido para uma inscrição em análise com documentos pendentes', async () => {
    const bytes = await gerarPdfEmpresaPublica({empresa, ficha:{processo_numero:null,data_requerimento:null,representante:null,responsaveis:[],documentos:[{codigo:'CNPJ_CARD',nome:'Cartão CNPJ',obrigatorio:true,situacao:'nao_entregue',validade:null}]},obrasLicenciadas:0,obrasEmAndamento:0,emitidoEm:'2026-12-07T19:16:00Z'}, undefined, 'https://cadex.example.test');
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(bytes.slice(0,5))).toBe('%PDF-');
  });
  it('não declara regularidade para cadastro desativado nem para pendente de documentos', () => {
    expect(declaracaoSituacaoPublica({...empresa,situacao:'apta',cadastro_ativo:false})).not.toContain('em dia');
    expect(declaracaoSituacaoPublica({...empresa,situacao:'pendente_documentos'})).not.toContain('em dia');
  });
});
