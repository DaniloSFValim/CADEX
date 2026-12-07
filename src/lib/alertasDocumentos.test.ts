import { describe, expect, it, vi } from 'vitest';
import { chaveEnvio, type Pendente } from '../../supabase/functions/alertas-email/mensagem';
import { entregarAlertas } from '../../supabase/functions/alertas-email/envio';

const aviso: Pendente = {
  tipo: 'documento_vencendo', referencia_id: 'documento-1', marco: '30:2027-02-01',
  empresa_nome: 'Empresa teste', descricao: 'Certidão federal (CNPJ 11222333000181)',
  data_limite: '2027-02-01', destinatario: 'responsavel@example.test',
};

describe('envio antecipado de documentos', () => {
  it('envia apenas ao responsável calculado e grava o aceite do provedor', async () => {
    const requisitar = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
    const registrar = vi.fn().mockResolvedValue(undefined);
    expect(await entregarAlertas([aviso], 'chave-teste', 'CADEX <alertas@example.test>', registrar, requisitar))
      .toEqual({ enviados: 1, falhas: 0 });
    const chamada = requisitar.mock.calls[0];
    if (!chamada) throw new Error('Envio não ocorreu');
    const corpo = JSON.parse(String(chamada[1]?.body));
    expect(corpo.to).toEqual(['responsavel@example.test']);
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ referencia_id: 'documento-1', status: 'enviado', erro: null }));
  });
  it('registra rejeição do provedor como falha, nunca como enviada', async () => {
    const requisitar = vi.fn<typeof fetch>().mockResolvedValue(new Response('limite', { status: 429 }));
    const registrar = vi.fn().mockResolvedValue(undefined);
    expect(await entregarAlertas([aviso], 'teste', 'teste', registrar, requisitar)).toEqual({ enviados: 0, falhas: 1 });
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ status: 'falhou', erro: 'HTTP 429: limite' }));
  });
  it('registra falha de conexão para permitir nova tentativa', async () => {
    const requisitar = vi.fn<typeof fetch>().mockRejectedValue(new Error('sem conexão'));
    const registrar = vi.fn().mockResolvedValue(undefined);
    expect(await entregarAlertas([aviso], 'teste', 'teste', registrar, requisitar)).toEqual({ enviados: 0, falhas: 1 });
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ status: 'falhou' }));
  });
  it('interrompe se o histórico não puder ser gravado', async () => {
    const requisitar = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 200 }));
    const registrar = vi.fn().mockRejectedValue(new Error('banco indisponível'));
    await expect(entregarAlertas([aviso, { ...aviso, referencia_id: 'documento-2' }], 'teste', 'teste', registrar, requisitar))
      .rejects.toThrow('banco indisponível');
    expect(requisitar).toHaveBeenCalledTimes(1);
  });
  it('mantém a chave em nova tentativa e muda ao renovar validade', async () => {
    const chave = await chaveEnvio(aviso);
    expect(await chaveEnvio({ ...aviso })).toBe(chave);
    expect(await chaveEnvio({ ...aviso, marco: '30:2028-02-01', data_limite: '2028-02-01' })).not.toBe(chave);
  });
  it('separa destinatários e marcos na prevenção de envio duplicado', async () => {
    const chave = await chaveEnvio(aviso);
    expect(await chaveEnvio({ ...aviso, destinatario: 'outro@example.test' })).not.toBe(chave);
    expect(await chaveEnvio({ ...aviso, marco: '15:2027-02-01' })).not.toBe(chave);
  });
});
