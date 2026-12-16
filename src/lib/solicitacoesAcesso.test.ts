import { describe, expect, it } from 'vitest';
import { dominio, mensagemDeAcesso, validarPedido } from './solicitacoesAcesso';

const ok = { cnpj: '33.000.167/0001-01', nome: 'Fulano de Tal', cargo: 'Gerente de Rede', email: 'fulano@telecom.com.br' };

describe('pedido de acesso', () => {
  it('aceita o pedido completo, com CNPJ mascarado', () => {
    expect(validarPedido(ok)).toBeNull();
  });

  it('aponta o campo errado antes de enviar', () => {
    expect(validarPedido({ ...ok, cnpj: '33.000.167/0001-02' })).toMatch(/CNPJ/);
    expect(validarPedido({ ...ok, nome: ' Fu ' })).toMatch(/nome/);
    expect(validarPedido({ ...ok, cargo: ' ' })).toMatch(/cargo/);
    expect(validarPedido({ ...ok, email: 'fulano@telecom' })).toMatch(/e-mail/);
    expect(validarPedido({ ...ok, email: `${'a'.repeat(250)}@x.com` })).toMatch(/e-mail/);
  });

  it('lê o domínio do e-mail sem diferenciar maiúsculas', () => {
    expect(dominio(' Fulano@Telecom.COM.br ')).toBe('telecom.com.br');
    expect(dominio('sem-arroba')).toBe('');
  });

  it('monta a mensagem do e-mail institucional com o acesso e as regras do primeiro acesso', () => {
    const m = mensagemDeAcesso({
      nome: 'Fulano', email: 'fulano@telecom.com.br', razaoSocial: 'Telecom Ltda.', senha: 'Abc23456789xyz',
      endereco: 'https://cadex.exemplo/empresa/entrar',
    });
    expect(m).toContain('Telecom Ltda.');
    expect(m).toContain('E-mail de acesso: fulano@telecom.com.br');
    expect(m).toContain('Senha provisória: Abc23456789xyz');
    expect(m).toContain('https://cadex.exemplo/empresa/entrar');
    expect(m).toMatch(/troca a senha provisória/);
  });
});
