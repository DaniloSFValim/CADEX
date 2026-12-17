import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { instalarBackend } from './apoio/backend';
import { empresasPadrao, uuid } from './apoio/dados';

// Pedido de acesso das empresas ao portal, decisão do gestor e troca obrigatória da senha provisória.
const acesso = { empresa_id: 'ter1', papel: 'representante' as const, nome: 'Maria Representante', email: 'maria@alfa.test' };

const pedido = (o: Record<string, unknown>) => ({
  id: uuid(7601), empresa_id: 'ter1', nome: 'Fulano de Tal', cargo: 'Gerente de Rede', email: 'fulano@y.z',
  situacao: 'pendente', pedida_em: '2026-12-15T13:00:00Z', decidida_em: null, motivo: null, ...o,
});

/** Sem sessão: a página pública como a empresa a vê. */
async function semSessao(page: Page) {
  await page.addInitScript(() => localStorage.removeItem('sb-localhost-auth-token'));
}

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};

test.describe('pedido de acesso das empresas', () => {
  test('o cabeçalho público tem o acesso das empresas ao lado da área restrita, também no celular', async ({ page }) => {
    await instalarBackend(page, { empresas: empresasPadrao() });
    await semSessao(page);
    await page.goto('/consulta/obras');
    const cabecalho = page.locator('header.cadex-brand');
    await expect(cabecalho.getByRole('link', { name: 'Área restrita' })).toBeVisible();
    await cabecalho.getByRole('link', { name: 'Acesso empresas' }).click();
    await expect(page).toHaveURL(/\/empresa\/entrar$/);
    // Na própria entrada do portal, o link não se repete; o pedido fica no formulário.
    await expect(cabecalho.getByRole('link', { name: 'Acesso empresas' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Peça o acesso da sua empresa' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/consulta/obras');
    const icone = cabecalho.getByRole('link', { name: 'Acesso empresas' });
    await expect(icone).toBeVisible();
    expect((await icone.boundingBox())?.width).toBeLessThan(60);
  });

  test('a entrada do portal leva ao pedido, que confere o preenchimento e responde sempre igual', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao() });
    await semSessao(page);
    const terceiros: string[] = [];
    page.on('request', (r) => { if (/cloudflare|recaptcha|hcaptcha|turnstile/i.test(r.url())) terceiros.push(r.url()); });
    await page.goto('/empresa/entrar');
    await page.getByRole('link', { name: 'Peça o acesso da sua empresa' }).click();
    await expect(page.getByRole('heading', { name: 'Pedir acesso' })).toBeVisible();
    await axe(page);

    await page.getByLabel(/^CNPJ da empresa/).fill('33000167000102');
    await page.getByLabel(/^Nome completo/).fill('Fulano de Tal');
    await page.getByLabel(/^Cargo na empresa/).fill('Gerente de Rede');
    await page.getByLabel(/^E-mail corporativo/).fill('Fulano@Telecom.com.br');
    await page.getByRole('button', { name: 'Enviar pedido' }).click();
    await expect(page.getByRole('alert')).toContainText('CNPJ');
    // Só o desafio do captcha foi pedido; nenhum pedido de acesso saiu.
    expect(backend.de('functions/v1/pedido-acesso').filter((c) => !(c.corpo as { acao?: string }).acao)).toHaveLength(0);

    // A verificação contra robôs é automática: começou quando a pessoa entrou no formulário.
    await page.getByLabel(/^CNPJ da empresa/).fill('33000167000101');
    await expect(page.getByLabel(/^CNPJ da empresa/)).toHaveValue('33.000.167/0001-01');
    await expect(page.getByRole('group', { name: 'Verificação contra robôs' })).toContainText('sem serviço de terceiros');
    await expect(page.getByRole('group', { name: 'Verificação contra robôs' })).toContainText('Concluída');
    await page.getByRole('button', { name: 'Enviar pedido' }).click();
    await expect(page.getByRole('status')).toContainText('Se os dados conferirem com o cadastro da empresa');
    const envios = backend.de('functions/v1/pedido-acesso').filter((c) => !(c.corpo as { acao?: string }).acao);
    expect(envios).toHaveLength(1);
    const { captcha, ...dados } = envios[0].corpo as { captcha: { desafio: string; nonce: string } } & Record<string, string>;
    expect(dados).toEqual({ cnpj: '33000167000101', nome: 'Fulano de Tal', cargo: 'Gerente de Rede', email: 'fulano@telecom.com.br' });
    expect(captcha.desafio).toMatch(/^v1\.\d{10}\./);
    expect(captcha.nonce).toMatch(/^\d+$/);
    // Nenhum serviço de captcha de terceiros foi chamado.
    expect(terceiros).toEqual([]);
    await axe(page);
  });

  test('captcha recusado pelo servidor: avisa e o reenvio usa uma verificação nova', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao() });
    await semSessao(page);
    // Registrada depois do backend, esta rota vale primeiro: o servidor recusa o primeiro envio.
    let recusado: string | null = null;
    await page.route('http://localhost:54321/functions/v1/pedido-acesso', async (route) => {
      const corpo = route.request().postDataJSON() as { acao?: string; captcha?: { desafio: string } } | null;
      if (route.request().method() === 'POST' && !corpo?.acao && !recusado) {
        recusado = corpo?.captcha?.desafio ?? 'sem desafio';
        return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ erro: 'Não foi possível confirmar a verificação contra robôs. Envie o pedido de novo.' }) });
      }
      return route.fallback();
    });
    await page.goto('/empresa/acesso');
    await expect(page.getByText('até 5 pessoas com acesso')).toBeVisible();
    await page.getByLabel(/^CNPJ da empresa/).fill('33000167000101');
    await page.getByLabel(/^Nome completo/).fill('Fulano de Tal');
    await page.getByLabel(/^Cargo na empresa/).fill('Gerente de Rede');
    await page.getByLabel(/^E-mail corporativo/).fill('fulano@telecom.com.br');
    await page.getByRole('button', { name: 'Enviar pedido' }).click();
    await expect(page.getByRole('alert')).toContainText('Envie o pedido de novo');
    await page.getByRole('button', { name: 'Enviar pedido' }).click();
    await expect(page.getByRole('status')).toContainText('Se os dados conferirem');
    // O reenvio levou um desafio novo (a solução vale uma vez).
    const aceitos = backend.de('functions/v1/pedido-acesso')
      .map((c) => (c.corpo as { captcha?: { desafio: string } }).captcha?.desafio).filter(Boolean);
    expect(aceitos).toHaveLength(1);
    expect(recusado).toMatch(/^v1\./);
    expect(aceitos[0]).not.toBe(recusado);
  });

  test('o gestor aprova um pedido e vê a senha provisória uma única vez, com a mensagem pronta', async ({ page }) => {
    const backend = await instalarBackend(page, {
      empresas: empresasPadrao(),
      solicitacoes: [pedido({}), pedido({
        id: uuid(7602), nome: 'Beltrano Silva', email: 'beltrano@y.z', situacao: 'recusada',
        decidida_em: '2026-12-14T10:00:00Z', motivo: 'Não trabalha na empresa.',
      })],
    });
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Acessos' }).click();
    await expect(page.getByRole('heading', { name: 'Acessos das empresas' })).toBeVisible();

    const pendentes = page.getByRole('list', { name: 'Pedidos pendentes' });
    await expect(pendentes).toContainText('Fulano de Tal');
    await expect(pendentes).toContainText('mesmo domínio do cadastro (@y.z)');
    await expect(page.getByRole('region', { name: /Pedidos decididos/ })).toContainText('Não trabalha na empresa.');
    await expect(page.getByRole('region', { name: /Pedidos decididos/ })).toContainText('14/12/2026');
    await axe(page);

    await pendentes.getByRole('button', { name: 'Aprovar o pedido de Fulano de Tal' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Aprovar pedido de acesso' });
    await dialogo.getByLabel(/^Papel no portal/).selectOption('operador');
    await dialogo.getByRole('button', { name: 'Aprovar e criar a conta' }).click();

    await expect.poll(() => backend.de('functions/v1/admin-contas').length).toBe(1);
    expect(backend.de('functions/v1/admin-contas')[0].corpo).toEqual({ acao: 'aprovar_solicitacao', solicitacao_id: uuid(7601), papel: 'operador' });
    const aprovado = page.getByRole('dialog', { name: 'Acesso aprovado' });
    await expect(aprovado).toContainText('Provisoria2345xy');
    await expect(aprovado.getByLabel('Mensagem para o e-mail institucional')).toHaveValue(/Senha provisória: Provisoria2345xy/);
    await expect(aprovado).toContainText('não aparece de novo');
    await aprovado.getByRole('button', { name: 'Concluir' }).click();

    await expect(page.getByText('Nenhum pedido esperando decisão.')).toBeVisible();
    await expect(page.getByText('Provisoria2345xy')).toHaveCount(0);
  });

  test('o gestor recusa um pedido com motivo', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), solicitacoes: [pedido({})] });
    await page.goto('/acessos');
    await page.getByRole('button', { name: 'Recusar o pedido de Fulano de Tal' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Recusar pedido de acesso' });
    await dialogo.getByLabel(/^Motivo da recusa/).fill('A empresa não reconhece o pedido.');
    await dialogo.getByRole('button', { name: 'Recusar pedido' }).click();

    await expect.poll(() => backend.de('rpc/recusar_solicitacao_acesso').length).toBe(1);
    expect(backend.de('rpc/recusar_solicitacao_acesso')[0].corpo).toEqual({ p_id: uuid(7601), p_motivo: 'A empresa não reconhece o pedido.' });
    await expect(page.getByRole('status').filter({ hasText: 'Pedido de Fulano de Tal recusado.' })).toBeVisible();
    await expect(page.getByRole('region', { name: /Pedidos decididos/ })).toContainText('Recusado');
  });

  test('o CISP não vê os pedidos de acesso', async ({ page }) => {
    await instalarBackend(page, { perfil: 'cisp', empresas: empresasPadrao(), solicitacoes: [pedido({})] });
    await page.goto('/empresas');
    await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Empresas' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Acessos' })).toHaveCount(0);
    await page.goto('/acessos');
    await expect(page.getByText('decididos só pelo gestor')).toBeVisible();
    await expect(page.getByText('Fulano de Tal')).toHaveCount(0);
  });

  test('com a senha provisória, a empresa troca a senha antes de ver o portal', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), acessoEmpresa: acesso, senhaProvisoria: true });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Troque a senha provisória' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toHaveCount(0);
    await axe(page);

    await page.getByLabel(/^Nova senha/).fill('MinhaSenhaNova2026');
    await page.getByLabel(/^Repita a nova senha/).fill('OutraSenha2026xx');
    await page.getByRole('button', { name: 'Trocar e entrar no portal' }).click();
    await expect(page.getByRole('alert')).toContainText('não são iguais');

    await page.getByLabel(/^Repita a nova senha/).fill('MinhaSenhaNova2026');
    await page.getByRole('button', { name: 'Trocar e entrar no portal' }).click();
    await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toBeVisible();
    const troca = backend.de('user', 'PUT')[0];
    expect(troca.corpo).toMatchObject({ password: 'MinhaSenhaNova2026' });
  });

  test('no portal, a pessoa troca a própria senha em Minha conta sem sair da página', async ({ page }) => {
    const backend = await instalarBackend(page, { empresas: empresasPadrao(), acessoEmpresa: acesso });
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Portal das empresas' }).getByRole('link', { name: 'Minha conta' }).click();
    const secao = page.getByRole('region', { name: 'Minha conta' });
    await expect(secao).toContainText('voce@teste');
    await secao.getByLabel(/^Nova senha/).fill('MinhaSenhaNova2026');
    await secao.getByLabel(/^Repita a nova senha/).fill('MinhaSenhaNova2026');
    await secao.getByRole('button', { name: 'Trocar senha' }).click();
    await expect(secao.getByRole('status')).toHaveText('Senha trocada.');
    expect(backend.de('user', 'PUT')).toHaveLength(1);
    await expect(page.getByRole('heading', { name: 'Terceirizada Alfa Ltda.' })).toBeVisible();
  });
});
