import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { empresasPadrao, licenca } from './apoio/dados';

// Representante de empresa: entra pelo portal, sem cadastro de servidor. A empresa de teste é a ter1.
const acesso = (ativo = true) => ({
  empresa_id: 'ter1', nome: 'Maria Representante', email: 'maria@alfa.test', ativo,
});

const licencas = () => [
  licenca({ numero: 'LIC-DA-EMPRESA', executora_id: 'ter1', contratante_id: 'op1' }),
  licenca({ numero: 'LIC-DE-OUTRA', executora_id: 'op2', contratante_id: 'op2' }),
];

test.describe('portal das empresas', () => {
  test('o representante vê só a própria empresa e as próprias licenças, sem área de servidor', async ({ page }) => {
    await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso() });
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toBeVisible();
    await expect(page.locator('#visao-geral').getByText('Portal das empresas', { exact: true })).toBeVisible();
    await expect(page.getByText('Licença LIC-DA-EMPRESA')).toBeVisible();
    await expect(page.getByText('LIC-DE-OUTRA')).toHaveCount(0);
    await expect(page.getByText('Operadora Um S.A.')).toHaveCount(0);

    // Cadastro é só leitura; a empresa não edita nem acessa o painel de servidor.
    await expect(page.getByRole('button', { name: 'Editar dados' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Painel|Administração/ })).toHaveCount(0);
  });

  test('a empresa registra comunicação de serviço programado da própria empresa', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso() });
    await page.goto('/');

    await page.getByRole('button', { name: 'Registrar serviço programado' }).click();
    const formulario = page.getByRole('form', { name: 'Registrar serviço programado' });
    const campo = (nome: string) => formulario.getByLabel(new RegExp(`^${nome}`));
    const amanha = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const depois = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    await campo('Tipo de serviço').selectOption({ label: 'Emenda de fios ou cabos' });
    await campo('Nº da ordem de serviço interna').fill('OS-4471');
    await campo('Responsável').fill('Fulano de Tal');
    await campo('Ponto \\(coordenadas\\)').fill('-22.900000, -43.120000');
    await campo('Placas dos veículos').fill('abc-1234');
    await campo('Local do serviço').fill('Rua B, 20');
    await campo('Descrição do serviço').fill('Reparo de rede');
    await campo('Início previsto').fill(amanha);
    await campo('Fim previsto').fill(depois);
    await page.getByRole('button', { name: 'Registrar serviço', exact: true }).click();

    await expect.poll(() => backend.de('comunicacoes_servico', 'POST').length).toBe(1);
    const corpo = backend.de('comunicacoes_servico', 'POST')[0].corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({
      empresa_id: 'ter1', responsavel: 'Fulano de Tal', placas: ['ABC1234'], tipo: 'programado',
      tipo_servico: 'Emenda de fios ou cabos', ordem_servico: 'OS-4471',
    });
    await expect(page.getByRole('status')).toContainText('Serviço programado registrado para Fulano de Tal');
  });

  test('acesso desativado não entra no portal', async ({ page }) => {
    await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso(false) });
    await page.goto('/');
    await expect(page.getByText('não está autorizado')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toHaveCount(0);
  });
  test('emergência: registro depois do fato, com o protocolo do 153 e o local no mapa', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso() });
    await page.goto('/');

    // Primeiro o CISP (153), depois o CADEX; o serviço programado não passa pelo CISP.
    await expect(page.getByRole('note')).toContainText('primeiro o CISP (153), depois o CADEX');
    await expect(page.getByRole('note')).toContainText('Não se comunica ao CISP.');
    await page.getByRole('button', { name: 'Registrar emergência' }).click();
    const formulario = page.getByRole('form', { name: 'Registrar emergência' });
    await expect(formulario.getByRole('radio')).toHaveCount(2); // só ponto ou trecho: o tipo vem do botão
    const campo = (nome: string) => formulario.getByLabel(new RegExp(`^${nome}`));
    const termino = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    await campo('Tipo de serviço').selectOption({ label: 'Rompimento de cabo ou de rede' });
    // A ordem de serviço interna é obrigatória também na emergência (art. 25).
    await expect(campo('Nº da ordem de serviço interna')).toHaveAttribute('required', '');
    await campo('Nº da ordem de serviço interna').fill('OS-PLANTAO-12');
    await campo('Responsável').fill('Plantão');
    await campo('Placas dos veículos').fill('abc1234');
    await campo('Local do serviço').fill('Rua B, 20');
    await campo('Descrição do serviço').fill('Reparo emergencial');
    await campo('Ponto \\(coordenadas\\)').fill('-22.900000, -43.120000');
    // Duas horas atrás, no formato datetime-local da hora local do próprio navegador.
    const horaLocal = await page.evaluate(() => {
      const d = new Date(Date.now() - 2 * 3600_000);
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    });
    await campo('Data e hora do fato').fill(horaLocal);
    await campo('Previsão de término').fill(termino);
    // Sem o protocolo do CISP, o registro não sai: a emergência é comunicada primeiro ao 153.
    await expect(campo('Protocolo do CISP')).toHaveAttribute('required', '');
    await formulario.getByRole('button', { name: 'Registrar emergência' }).click();
    expect(backend.de('comunicacoes_servico', 'POST')).toHaveLength(0);
    await campo('Protocolo do CISP').fill('PROTO-2026-77');
    await formulario.getByRole('button', { name: 'Registrar emergência' }).click();

    await expect.poll(() => backend.de('comunicacoes_servico', 'POST').length).toBe(1);
    const corpo = backend.de('comunicacoes_servico', 'POST')[0].corpo as Record<string, unknown>;
    expect(corpo).toMatchObject({
      empresa_id: 'ter1', tipo: 'emergencia', tipo_servico: 'Rompimento de cabo ou de rede', placas: ['ABC1234'],
      protocolo_cisp: 'PROTO-2026-77', ordem_servico: 'OS-PLANTAO-12', inicio_lat: -22.9, inicio_lng: -43.12, inicio_previsto: expect.any(String),
    });
    expect(typeof corpo.ocorrido_em).toBe('string');
    await expect(page.getByRole('status')).toContainText('Emergência registrada para Plantão, com o protocolo CISP PROTO-2026-77');
  });
  test('lote: vários locais de uma vez, com a linha errada apontada e sem gravar nada', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso() });
    await page.goto('/');

    await page.getByRole('button', { name: 'Vários serviços de uma vez' }).click();
    const lote = page.getByRole('region', { name: 'Vários serviços programados' });
    // Só serviço programado: não há escolha de emergência no lote.
    await expect(lote.getByRole('radio')).toHaveCount(0);
    const campo = (nome: string) => lote.getByLabel(new RegExp(`^${nome}`));
    const amanha = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const depois = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    await campo('Responsável').fill('Fulano de Tal');
    await campo('Placas dos veículos').fill('abc1234');
    await campo('Local do serviço').fill('Centro');
    await campo('Descrição do serviço').fill('Manutenção de rede');
    await campo('Início previsto').fill(amanha);
    await campo('Fim previsto').fill(depois);

    // Primeiro, uma linha errada: nada é gravado.
    await lote.getByLabel('Locais (um por linha)').fill('-22.900000; -43.120000; Poda; OS 1\n-23.500000; -43.120000; Poda; OS 2');
    await lote.getByRole('button', { name: 'Verificar linhas' }).click();
    await expect(lote.getByRole('alert')).toContainText('Linha 2');
    await expect(lote.getByRole('button', { name: /Registrar/ })).toBeDisabled();
    expect(backend.de('comunicacoes_servico', 'POST')).toHaveLength(0);

    // Corrigido: as duas linhas entram num único pedido.
    await lote.getByLabel('Locais (um por linha)').fill('-22.900000; -43.120000; Manutenção de rede; OS 2026/101\n-22.905000; -43.125000; Troca de poste; OS 2026/102');
    await lote.getByRole('button', { name: 'Verificar linhas' }).click();
    await expect(lote).toContainText('Tudo certo: 2 locais prontos');
    await lote.getByRole('button', { name: 'Registrar 2 serviços' }).click();

    await expect.poll(() => backend.de('comunicacoes_servico', 'POST').length).toBe(1);
    const corpo = backend.de('comunicacoes_servico', 'POST')[0].corpo as Record<string, unknown>[];
    expect(corpo).toHaveLength(2);
    expect(corpo[1]).toMatchObject({ empresa_id: 'ter1', tipo: 'programado', tipo_servico: 'Troca de poste', ordem_servico: 'OS 2026/102', responsavel: 'Fulano de Tal', placas: ['ABC1234'], inicio_lat: -22.905, inicio_lng: -43.125 });
    await expect(page.getByRole('status').filter({ hasText: '2 serviços programados registrados de uma vez' })).toBeVisible();
  });
  test('placa inválida é barrada antes de ir ao servidor', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), licencas: licencas(), acessoEmpresa: acesso() });
    await page.goto('/');
    await page.getByRole('button', { name: 'Registrar serviço programado' }).click();
    const formulario = page.getByRole('form', { name: 'Registrar serviço programado' });
    const campo = (nome: string) => formulario.getByLabel(new RegExp(`^${nome}`));
    const amanha = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const depois = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    await campo('Tipo de serviço').selectOption({ label: 'Manutenção preventiva em rede aérea' });
    await campo('Nº da ordem de serviço interna').fill('OS-1');
    await campo('Responsável').fill('Fulano de Tal');
    await campo('Ponto \\(coordenadas\\)').fill('-22.900000, -43.120000');
    await campo('Placas dos veículos').fill('XYZ');
    await campo('Local do serviço').fill('Rua A, 10');
    await campo('Descrição do serviço').fill('Manutenção de rede');
    await campo('Início previsto').fill(amanha);
    await campo('Fim previsto').fill(depois);
    await page.getByRole('button', { name: 'Registrar serviço', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Placa inválida: XYZ');
    expect(backend.de('comunicacoes_servico', 'POST')).toHaveLength(0);
  });
});
