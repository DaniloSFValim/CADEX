import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { instalarBackend } from './apoio/backend';
import { dia, empresasPadrao, uuid } from './apoio/dados';

// Programação semanal no portal da empresa de telecom (a ter1 dos dados de teste atua em telecom).
const acesso = { empresa_id: 'ter1', papel: 'representante' as const, nome: 'Maria Representante', email: 'maria@alfa.test' };

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Dias até a próxima segunda-feira (a semana que a empresa programa agora). */
// O dia da semana é o de Brasília, como `dia()`: o processo de teste roda em UTC.
const ateProximaSegunda = () => { const dow = new Date(`${dia(0)}T12:00:00Z`).getUTCDay() || 7; return 8 - dow; };
const br = (d: string) => d.split('-').reverse().join('/');

const servico = (o: Record<string, unknown>) => ({
  id: uuid(9501), empresa_id: 'ter1', tipo: 'programado', tipo_servico: 'Lançamento de cabo', responsavel: 'Fulano',
  placas: ['ABC1234'], local_servico: 'Rua das Flores', descricao: 'Cabo novo', inicio_previsto: dia(-10), fim_previsto: dia(-9),
  comunicado_em: new Date(Date.now() - 12 * 86400_000).toISOString(), ocorrido_em: null, protocolo_cisp: null,
  inicio_lat: -22.9, inicio_lng: -43.12, fim_lat: null, fim_lng: null, programacao_id: null, execucao: 'prevista',
  execucao_em: null, execucao_motivo: null, remarcada_de: null, confirmar_ate: dia(-5), ...o,
});

async function abrirPortal(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toBeVisible();
}

test.describe('programação semanal de serviços', () => {
  test('a empresa monta a programação da próxima semana, o rascunho fica fora das comunicações e o envio comunica', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), acessoEmpresa: acesso });
    await abrirPortal(page);

    const secao = page.getByRole('region', { name: 'Programação semanal' });
    const segunda = dia(ateProximaSegunda());
    await expect(secao.getByLabel('Semana')).toHaveValue(segunda);
    await expect(secao).toContainText('Envie até quinta-feira');
    // Só olhar a semana não cria programação no banco.
    expect(backend.de('rpc/abrir_programacao')).toHaveLength(0);

    await secao.getByRole('button', { name: 'Adicionar serviço' }).click();
    await expect.poll(() => backend.de('rpc/abrir_programacao').length).toBe(1);
    expect(backend.de('rpc/abrir_programacao')[0].corpo).toEqual({ p_semana: segunda });
    const formulario = page.getByRole('form', { name: 'Novo serviço na programação' });
    await expect(formulario.getByRole('radio', { name: 'Emergência' })).toHaveCount(0);
    const campo = (nome: string) => formulario.getByLabel(new RegExp(`^${nome}`));
    const quarta = iso(new Date(new Date(`${segunda}T12:00:00`).getTime() + 2 * 86400_000));
    await campo('Tipo de serviço').fill('Troca de poste');
    await campo('Responsável').fill('Fulano de Tal');
    await campo('Placas dos veículos').fill('abc1234');
    await campo('Local do serviço').fill('Rua B, 20');
    await campo('Descrição do serviço').fill('Poste novo');
    await campo('Ponto \\(coordenadas\\)').fill('-22.900000, -43.120000');
    await campo('Início previsto').fill(quarta);
    await campo('Fim previsto').fill(quarta);
    await formulario.getByRole('button', { name: 'Incluir na programação' }).click();

    await expect.poll(() => backend.de('comunicacoes_servico', 'POST').length).toBe(1);
    const corpo = backend.de('comunicacoes_servico', 'POST')[0].corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({ empresa_id: 'ter1', tipo: 'programado', programacao_id: uuid(9701), inicio_previsto: quarta });
    const itens = secao.getByRole('list', { name: 'Serviços da semana' });
    await expect(itens).toContainText('Troca de poste · Rua B, 20');
    // Rascunho ainda não foi comunicado à Prefeitura.
    const comunicacoes = page.getByRole('region', { name: 'Serviços e emergências' });
    await expect(comunicacoes).toContainText('Nenhum serviço ou emergência registrado.');

    await secao.getByRole('button', { name: 'Enviar programação' }).click();
    const janela = page.getByRole('dialog', { name: 'Enviar programação' });
    await expect(janela).toContainText('O serviço será comunicado à Prefeitura (SECONSER)');
    await janela.getByRole('button', { name: 'Confirmar envio' }).click();
    await expect.poll(() => backend.de('rpc/enviar_programacao').length).toBe(1);
    expect(backend.de('rpc/enviar_programacao')[0].corpo).toEqual({ p_id: uuid(9701) });

    await expect(page.getByRole('status')).toContainText('1 serviço comunicado');
    await expect(secao).toContainText('Enviada em');
    await expect(secao).toContainText('No prazo');
    await expect(secao.getByRole('button', { name: 'Adicionar serviço' })).toHaveCount(0);
    await expect(comunicacoes).toContainText('Troca de poste');
    await expect(comunicacoes).toContainText('Programação semanal');
  });

  test('semana sem serviços: a empresa declara enviando a programação vazia', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), acessoEmpresa: acesso });
    await abrirPortal(page);

    const secao = page.getByRole('region', { name: 'Programação semanal' });
    await secao.getByRole('button', { name: 'Declarar semana sem serviços' }).click();
    const janela = page.getByRole('dialog', { name: 'Declarar semana sem serviços' });
    await expect(janela).toContainText('não fará serviços programados');
    await janela.getByRole('button', { name: 'Declarar sem serviços' }).click();

    await expect.poll(() => backend.de('rpc/enviar_programacao').length).toBe(1);
    expect(backend.de('rpc/abrir_programacao')).toHaveLength(1);
    await expect(secao).toContainText('declarou que não fará serviços programados');
  });

  test('a empresa remove um serviço do rascunho antes de enviar', async ({ page }) => {
    const segunda = dia(ateProximaSegunda());
    const backend = await instalarBackend(page, {
      empresas: empresasPadrao(), acessoEmpresa: acesso,
      programacoes: [{ id: uuid(9601), empresa_id: 'ter1', semana_inicio: segunda, aberta_em: new Date().toISOString(), enviada_em: null, fora_do_prazo: null }],
      comunicacoes: [servico({ id: uuid(9502), programacao_id: uuid(9601), inicio_previsto: segunda, fim_previsto: segunda, local_servico: 'Rua Rascunho' })],
    });
    await abrirPortal(page);

    const secao = page.getByRole('region', { name: 'Programação semanal' });
    await secao.getByRole('button', { name: /^Remover .* em Rua Rascunho$/ }).click();
    await expect.poll(() => backend.de('rpc/remover_item_programacao').length).toBe(1);
    expect(backend.de('rpc/remover_item_programacao')[0].corpo).toEqual({ p_id: uuid(9502) });
    await expect(secao).toContainText('Nenhum serviço nesta semana.');
  });

  test('confirmação: vencida é destacada; executado e adiado vão ao banco e saem da lista', async ({ page }) => {
    const backend = await instalarBackend(page, {
      empresas: empresasPadrao(), acessoEmpresa: acesso,
      comunicacoes: [
        servico({}),
        servico({ id: uuid(9503), tipo_servico: 'Vistoria de rede', local_servico: 'Rua Futura', inicio_previsto: dia(5), fim_previsto: dia(5), confirmar_ate: dia(8) }),
      ],
    });
    await abrirPortal(page);

    const secao = page.getByRole('region', { name: 'Confirmação dos serviços' });
    await expect(secao).toContainText('1 serviço com a confirmação vencida');
    await expect(secao).toContainText(`Prazo vencido em ${br(dia(-5))}`);
    // Serviço que não começou não pode ser dado como executado.
    await expect(secao.getByRole('button', { name: 'Executado: Vistoria de rede em Rua Futura' })).toHaveCount(0);

    await secao.getByRole('button', { name: 'Executado: Lançamento de cabo em Rua das Flores' }).click();
    const executado = page.getByRole('dialog', { name: 'Confirmar execução' });
    await expect(executado).toContainText('definitiva');
    await executado.getByRole('button', { name: 'Confirmar execução' }).click();
    await expect.poll(() => backend.de('rpc/confirmar_execucao').length).toBe(1);
    expect(backend.de('rpc/confirmar_execucao')[0].corpo).toMatchObject({ p_id: uuid(9501), p_execucao: 'executada', p_novo_inicio: null });
    await expect(page.getByRole('status')).toContainText('Execução confirmada');
    await expect(secao).not.toContainText('confirmação vencida');

    await secao.getByRole('button', { name: 'Adiado: Vistoria de rede em Rua Futura' }).click();
    const adiar = page.getByRole('form', { name: 'Adiar serviço' });
    await adiar.getByLabel(/^Motivo/).fill('Chuva forte');
    await adiar.getByLabel(/^Novo início/).fill(dia(9));
    await adiar.getByLabel(/^Novo fim/).fill(dia(10));
    await adiar.getByRole('button', { name: 'Adiar serviço' }).click();
    await expect.poll(() => backend.de('rpc/confirmar_execucao').length).toBe(2);
    expect(backend.de('rpc/confirmar_execucao')[1].corpo).toEqual({
      p_id: uuid(9503), p_execucao: 'adiada', p_motivo: 'Chuva forte', p_novo_inicio: dia(9), p_novo_fim: dia(10),
    });
    // A nova data é uma nova comunicação, que também espera confirmação.
    await expect(secao.getByRole('button', { name: 'Adiado: Vistoria de rede em Rua Futura' })).toHaveCount(1);
    await expect(secao).toContainText(`${br(dia(9))} a ${br(dia(10))}`);
    const comunicacoes = page.getByRole('region', { name: 'Serviços e emergências' });
    await expect(comunicacoes).toContainText('Nova data de serviço adiado');
    await expect(comunicacoes).toContainText('motivo: Chuva forte');
  });

  test('empresa que não é de telecom não tem programação semanal', async ({ page }) => {
    const empresas = empresasPadrao().map((e) => (e.id === 'ter1' ? { ...e, setores: ['gas' as const] } : e));
    await instalarBackend(page, { empresas, acessoEmpresa: acesso });
    await abrirPortal(page);
    await expect(page.getByRole('region', { name: 'Programação semanal' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Programação semanal' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Serviços e emergências' })).toBeVisible();
  });

  test('acessibilidade (WCAG AA): programação enviada fora do prazo, rascunho e confirmação vencida', async ({ page }) => {
    const segunda = dia(ateProximaSegunda());
    await instalarBackend(page, {
      empresas: empresasPadrao(), acessoEmpresa: acesso,
      programacoes: [
        { id: uuid(9601), empresa_id: 'ter1', semana_inicio: segunda, aberta_em: new Date().toISOString(), enviada_em: null, fora_do_prazo: null },
        { id: uuid(9602), empresa_id: 'ter1', semana_inicio: dia(ateProximaSegunda() - 7), aberta_em: new Date().toISOString(),
          enviada_em: new Date().toISOString(), fora_do_prazo: true },
      ],
      comunicacoes: [servico({}), servico({ id: uuid(9502), programacao_id: uuid(9601), inicio_previsto: segunda, fim_previsto: segunda })],
    });
    await abrirPortal(page);
    await expect(page.getByRole('region', { name: 'Confirmação dos serviços' })).toContainText('confirmação vencida');
    const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(resultado.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});
