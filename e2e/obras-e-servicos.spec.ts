import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { instalarBackend } from './apoio/backend';
import { dia, licenca } from './apoio/dados';

const dataBR = (iso: string) => iso.split('-').reverse().join('/');

// "Serviços e obras": dois mapas (e suas listas). O principal, "Serviços nas vias", mostra só serviços
// programados e emergências; "Obras" tem as licenciadas (com período e encerradas) e as da Prefeitura.
// A legenda é o filtro e diz o que é cada coisa.

const agora = new Date().toISOString();
const base = { empresa_id: 'ter1', comunicado_em: agora, protocolo_cisp: null, responsavel: 'Fulano', fim_lat: null, fim_lng: null };
const COMUNICACOES = [
  { ...base, id: '00000000-0000-4000-8000-000000009801', tipo: 'emergencia', tipo_servico: 'Rompimento de cabo', placas: ['ABC1D23'],
    local_servico: 'Rua Moreira César, Icaraí', descricao: 'Reparo de cabo rompido', inicio_previsto: dia(0), fim_previsto: dia(0),
    ocorrido_em: agora, inicio_lat: -22.9, inicio_lng: -43.11 },
  { ...base, id: '00000000-0000-4000-8000-000000009802', tipo: 'programado', tipo_servico: 'Troca de poste', placas: ['DEF4G56'],
    local_servico: 'Avenida Amaral Peixoto, Centro', descricao: 'Troca de poste', inicio_previsto: dia(5), fim_previsto: dia(7),
    ocorrido_em: null, inicio_lat: -22.89, inicio_lng: -43.12 },
];
const PUBLICA = {
  id: '00000000-0000-4000-8000-000000009803', categoria: 'publica', situacao: 'em_execucao', setor: 'viario', tipo_intervencao: 'obra',
  escopo: 'Recapeamento', tipos_obra: null, logradouro: 'Rua São João', bairro: 'Centro', referencia: null, executora: 'Secretaria de Obras',
  inicio_lat: -22.895, inicio_lng: -43.115, fim_lat: null, fim_lng: null, inicio_previsto: dia(-3), fim_previsto: dia(20),
  processo_sei: null, processo_administrativo: null, contrato_numero: null, ordem_servico_numero: null, foto_url: null, licenca_codigo: null,
};
const LICENCAS = [
  licenca({ escopo: 'Rede óptica em execução', inicio_previsto: dia(-5), fim_previsto: dia(10) }),
  licenca({ escopo: 'Rede óptica encerrada', inicio_previsto: dia(-60), fim_previsto: dia(-30) }),
];

/** Sem sessão: o visitante vê a navegação pública. */
async function visitante(page: Page, cenario: Parameters<typeof instalarBackend>[1] = {}) {
  await instalarBackend(page, { licencas: LICENCAS, comunicacoes: COMUNICACOES, intervencoesPublicas: [PUBLICA], ...cenario });
  await page.addInitScript(() => localStorage.removeItem('sb-localhost-auth-token'));
}
const legenda = (page: Page) => page.getByRole('group', { name: 'Legenda' });
const camada = (page: Page, nome: RegExp) => legenda(page).getByRole('checkbox', { name: nome });
const qualMapa = (page: Page, nome: string) => page.getByRole('group', { name: 'Qual mapa' }).getByRole('button', { name: nome, exact: true });

test.describe('obras e serviços', () => {
  test('o cabeçalho tem duas abas e o endereço antigo dos serviços abre a lista', async ({ page }) => {
    await visitante(page);
    await page.goto('/consulta/obras');
    const nav = page.getByRole('navigation', { name: 'Navegação pública' });
    await expect(nav.getByRole('link')).toHaveText(['Serviços e obras', 'Empresas executoras']);
    await page.goto('/consulta/mapa');
    await expect(nav.getByRole('link', { name: 'Serviços e obras' })).toHaveAttribute('aria-current', 'page');
    await page.goto('/consulta/servicos');
    await expect(page).toHaveURL(/\/consulta\/mapa\?vista=lista$/);
    await expect(page.getByRole('button', { name: 'Lista', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('o mapa principal é o dos serviços nas vias; o de obras tem o período e as encerradas', async ({ page }) => {
    await visitante(page, { comunicacoes: [] });
    await page.goto('/consulta/mapa');
    await expect(qualMapa(page, 'Serviços nas vias')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { level: 1, name: 'Serviços nas vias' })).toBeVisible();
    await expect(page.getByText(/só podem trabalhar nas vias de Niterói inscritas no CADEX/)).toBeVisible();
    // Quem fiscaliza fica sabendo que a emergência entra no CADEX depois.
    await expect(page.getByText('Não encontrou a equipe no mapa?')).toBeVisible();
    await expect(page.getByText(/pode entrar no CADEX até 72 horas depois do fato/)).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Período das obras licenciadas' })).toHaveCount(0);
    // Redes (gás, água, esgoto...) só no mapa de obras.
    await expect(page.getByText('Camadas de redes')).toHaveCount(0);

    // Sem nenhuma comunicação, as camadas de serviço continuam na legenda, dizendo que não há nada.
    await expect(camada(page, /Serviço programado/)).toHaveAccessibleName(/nenhum comunicado agora/);
    await expect(camada(page, /Emergência/)).toHaveAccessibleName(/nenhuma registrada nas últimas 24 horas/);
    await expect(camada(page, /Serviço programado/)).toHaveAccessibleDescription(/registrou no CADEX antes de começar/);
    // Nenhuma obra no mapa de serviços: nem licenciada, nem da Prefeitura.
    await expect(camada(page, /Obra licenciada/)).toHaveCount(0);
    await expect(camada(page, /Obra da Prefeitura/)).toHaveCount(0);
    await expect(page.getByText('0 registros no mapa')).toBeVisible();
    await expect(page.locator('[data-trechos]')).toHaveAttribute('data-trechos', '0');

    // O mapa de obras: período, encerradas, dados abertos, sem o aviso do CISP.
    await qualMapa(page, 'Obras').click();
    await expect(page).toHaveURL(/mapa=obras/);
    await expect(page.getByRole('heading', { level: 1, name: 'Obras' })).toBeVisible();
    await expect(page.getByText(/Obras nas vias precisam de licença da Prefeitura \(SECONSER\)/)).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Período das obras licenciadas' })).toBeVisible();
    await expect(page.getByText('Camadas de redes')).toBeVisible();
    await expect(page.getByText('Não encontrou a equipe no mapa?')).toHaveCount(0);
    await expect(camada(page, /Serviço programado/)).toHaveCount(0);
    await expect(camada(page, /Obra licenciada em execução ou programada/)).toHaveAccessibleName(/1$/);
    await expect(camada(page, /Obra da Prefeitura/)).toHaveAccessibleName(/1$/);
    await expect(camada(page, /Obra licenciada encerrada/)).toHaveAccessibleName(/1$/);
    await expect(page.getByText('3 registros no mapa')).toBeVisible();

    // Desmarcar tira a camada do mapa.
    await camada(page, /Obra licenciada encerrada/).uncheck();
    await expect(page.getByText('2 registros no mapa')).toBeVisible();
    await expect(page.locator('[data-trechos]')).toHaveAttribute('data-trechos', '1');
  });

  test('a lista mostra os mesmos registros por momento, sem placas', async ({ page }) => {
    await visitante(page);
    await page.goto('/consulta/mapa');
    await expect(page.getByText('2 registros no mapa')).toBeVisible();
    await page.getByRole('button', { name: 'Lista', exact: true }).click();
    await expect(page).toHaveURL(/vista=lista/);
    await expect(page.getByText('2 registros na lista')).toBeVisible();

    const agoraGrupo = page.getByRole('region', { name: /Acontecendo agora/ });
    const proximos = page.getByRole('region', { name: /^Próximos/ });
    const encerrados = page.getByRole('region', { name: /^Encerrados/ });
    await expect(agoraGrupo.getByRole('listitem')).toHaveCount(1);
    await expect(agoraGrupo).toContainText('Emergência · Rompimento de cabo');
    await expect(agoraGrupo).not.toContainText('Obra');
    await expect(proximos.getByRole('listitem')).toHaveCount(1);
    await expect(proximos).toContainText('Serviço programado · Troca de poste');
    await expect(proximos.getByRole('link', { name: 'Ver no mapa' })).toHaveAttribute('href', '/consulta/mapa?categoria=programado');
    await expect(encerrados.getByRole('listitem')).toHaveCount(0);
    for (const placa of ['ABC1D23', 'DEF4G56']) await expect(page.getByText(placa)).toHaveCount(0);

    // A lista segue a legenda.
    await camada(page, /Emergência/).uncheck();
    await expect(agoraGrupo.getByRole('listitem')).toHaveCount(0);

    // "Ver no mapa" de um serviço volta ao mapa só com a camada dele.
    await proximos.getByRole('link', { name: 'Ver no mapa' }).click();
    await expect(page.getByRole('button', { name: 'Mapa', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(camada(page, /Serviço programado/)).toBeChecked();
    await expect(camada(page, /Emergência/)).not.toBeChecked();
    await expect(page.getByText('1 registro no mapa')).toBeVisible();

    // As obras (em execução, encerrada e da Prefeitura) estão na lista do mapa de obras.
    await page.goto('/consulta/mapa?mapa=obras&vista=lista');
    await expect(page.getByText('3 registros na lista')).toBeVisible();
    await expect(agoraGrupo).toContainText('Obra da Prefeitura');
    await expect(agoraGrupo).toContainText('Obra licenciada · em execução');
    await expect(encerrados.getByRole('listitem')).toHaveCount(1);
    await expect(encerrados).toContainText('Obra licenciada · encerrada');
  });

  test('o link antigo de manutenção abre a camada de serviços programados', async ({ page }) => {
    await visitante(page);
    await page.goto('/consulta/mapa?categoria=manutencao');
    await expect(camada(page, /Serviço programado/)).toBeChecked();
    await expect(camada(page, /Emergência/)).not.toBeChecked();
  });

  test('a entrada traz, abaixo do mapa, a relação dos serviços; "Ver no mapa" abre o cartão ali mesmo', async ({ page }) => {
    await visitante(page, { comunicacoes: [{ ...COMUNICACOES[1], inicio_previsto: dia(-1), fim_previsto: dia(1) }] });
    await page.goto('/consulta/obras');
    const relacao = page.getByRole('region', { name: /Serviços no mapa/ });
    await expect(relacao).toContainText('Serviço programado · Troca de poste');
    await expect(relacao).toContainText('Hoje');
    // Datas no padrão brasileiro, na relação e no cartão do mapa.
    await expect(relacao).toContainText(`${dataBR(dia(-1))} a ${dataBR(dia(1))}`);
    // As seções antigas, que repetiam o mapa, saíram.
    await expect(page.getByRole('heading', { name: 'Agora na cidade' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'O que está acontecendo na sua região?' })).toHaveCount(0);
    await relacao.getByRole('button', { name: 'Ver no mapa: Avenida Amaral Peixoto, Centro' }).click();
    await expect(page).toHaveURL(/\/consulta\/obras$/);
    const cartao = page.locator('.maplibregl-popup');
    await expect(cartao).toContainText('Troca de poste');
    await expect(cartao).toContainText(`${dataBR(dia(-1))} a ${dataBR(dia(1))}`);
  });

  test('a busca da entrada acha a rua no próprio mapa', async ({ page }) => {
    await visitante(page);
    await page.goto('/consulta/obras');
    await page.getByRole('searchbox', { name: 'Bairro ou rua' }).or(page.getByRole('combobox', { name: 'Bairro ou rua' })).fill('moreira cesar');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(page.locator('.maplibregl-popup')).toContainText('Rompimento de cabo');
    await page.getByRole('combobox', { name: 'Bairro ou rua' }).fill('Rua que não existe');
    await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Nada no mapa dos serviços' })).toBeVisible();
  });

  test('o mapa em tela cheia também tem a relação ao lado, que leva ao ponto', async ({ page }) => {
    await visitante(page);
    await page.goto('/consulta/mapa');
    const relacao = page.getByRole('region', { name: /Serviços no mapa/ });
    // Ordem do painel: legenda logo abaixo do mapa, depois a relação e, no pé, o aviso para quem fiscaliza.
    await page.setViewportSize({ width: 820, height: 1180 });
    const y = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y;
    const aviso = page.getByText('Não encontrou a equipe no mapa?');
    expect(await y(legenda(page))).toBeLessThan(await y(relacao));
    expect(await y(relacao)).toBeLessThan(await y(aviso));
    await relacao.getByRole('button', { name: 'Ver no mapa: Rua Moreira César, Icaraí' }).click();
    await expect(page.locator('.maplibregl-popup')).toContainText('Rompimento de cabo');
  });

  test('o mapa-resumo da entrada mostra o mesmo que o mapa completo, inclusive o serviço que ainda vai começar', async ({ page }) => {
    // Serviço programado para daqui a 5 dias: já está no mapa completo (15 dias antes), mas não acontece hoje.
    await visitante(page, { comunicacoes: [COMUNICACOES[1]] });
    await page.goto('/consulta/obras');
    await expect(page.getByText(/^1 serviço programado · 0 emergências · nenhum hoje$/)).toBeVisible();
    // data-servicos: quantos serviços (programados e emergências) o mapa recebeu.
    await expect(page.locator('[data-servicos]').first()).toHaveAttribute('data-servicos', '1');
    await page.goto('/consulta/mapa');
    await expect(page.locator('[data-servicos]')).toHaveAttribute('data-servicos', '1');
  });

  for (const [largura, vista] of [[390, 'lista'], [1280, 'lista'], [390, 'mapa']] as const) {
    test(`passa no axe e não rola na horizontal: ${vista} em ${largura}px`, async ({ page }) => {
      await visitante(page);
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto(vista === 'lista' ? '/consulta/mapa?vista=lista' : '/consulta/mapa');
      await expect(legenda(page)).toBeVisible();
      await expect(page.locator('.maplibregl-ctrl-geolocate:not([aria-label])')).toHaveCount(0);
      const resultado = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(resultado.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
      const excesso = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(excesso).toBeLessThanOrEqual(0);
    });
  }

  test('no celular, depois de filtrar na legenda, a pessoa volta ao mapa', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visitante(page);
    await page.goto('/consulta/mapa');
    const mapa = page.locator('#mapa-tela-cheia');
    // Com poucas camadas a legenda é curta e o mapa nem sai da tela; o espaço extra simula uma página longa,
    // em que a legenda sobe até o topo da tela.
    await page.evaluate(() => { document.body.style.paddingBottom = '100vh'; });
    await expect(mapa).toBeInViewport();
    // Espera os dados: a relação entra abaixo da legenda e nada mais muda acima dela.
    await expect(page.getByRole('region', { name: /Serviços no mapa/ })).toBeVisible();
    // Rolagem instantânea: a página rola suave (scroll-behavior), e o clique seguinte interrompia a animação.
    // Põe a legenda rente ao topo: com ela logo abaixo do mapa, o scroll-padding da página deixava uma faixa do mapa.
    const legendaNoTopo = () => legenda(page).evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top, behavior: 'instant' }));
    await legendaNoTopo();
    await expect(mapa).not.toBeInViewport();
    await camada(page, /Emergência/).uncheck();
    await expect(mapa).not.toBeInViewport();
    // O botão acompanha a rolagem enquanto a legenda está na tela.
    const voltar = page.getByRole('button', { name: /^Ver no mapa \(/ });
    await expect(voltar).toBeInViewport();
    await voltar.click();
    await expect(mapa).toBeInViewport();
    // Já no mapa, tocar em "Mapa" também leva de volta a ele.
    await legendaNoTopo();
    await page.getByRole('button', { name: 'Mapa', exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Mapa', exact: true }).click();
    await expect(mapa).toBeInViewport();
  });
});
