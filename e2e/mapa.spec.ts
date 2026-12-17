import { expect, test, type Page } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { dia, licenca } from './apoio/dados';

/** Quantos trechos o mapa recebeu (atributo do próprio componente). */
const noMapa = (page: Page) => page.locator('[data-trechos]');

const orgao = (id: string, nome: string, natureza: 'administracao_direta' | 'autarquia') =>
  ({ id, nome, sigla: nome.slice(0, 4).toUpperCase(), esfera: 'municipal' as const, cnpj: null, setores: [], natureza, criado_em: '2026-01-01', atualizado_em: '2026-01-01' });

test.describe('mapa de consulta', () => {
  test('mostra no mapa as licenças do banco', async ({ page }) => {
    await instalarBackend(page, {
      orgaos: [orgao('pref', 'Secretaria de Obras', 'administracao_direta')],
      licencas: [
        licenca({ escopo: 'Rede óptica' }),
        licenca({ tipo_intervencao: 'servico', escopo: 'Manutenção de poste' }),
        licenca({ origem_intervencao: 'municipio', orgao_contratante_id: 'pref', contratante_id: null, escopo: 'Pavimentação' }),
      ],
    });
    await page.goto('/consulta/mapa');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '3');
  });

  test('o mapa mostra licenças no prazo, vencidas e concluídas; cancelada fica de fora', async ({ page }) => {
    await instalarBackend(page, {
      licencas: [
        licenca({ inicio_previsto: dia(-5), fim_previsto: dia(10) }),
        licenca({ inicio_previsto: dia(-90), fim_previsto: dia(-60) }),
        licenca({ inicio_previsto: dia(-90), fim_previsto: dia(-60), concluida_em: dia(-62) }),
      ],
    });
    // As encerradas ficam no mapa de obras; o de serviços só mostra as que não terminaram.
    await page.goto('/consulta/mapa?mapa=obras');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '3');
    await page.goto('/consulta/mapa');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '1');
  });

  test('o mapa abre com as obras dos últimos 12 meses e amplia para 24 e 36 meses e 5 anos', async ({ page }) => {
    await instalarBackend(page, {
      licencas: [
        licenca({ inicio_previsto: dia(-5), fim_previsto: dia(10) }),
        licenca({ inicio_previsto: dia(-60), fim_previsto: dia(-30) }),
        licenca({ inicio_previsto: dia(-530), fim_previsto: dia(-500) }),
        licenca({ inicio_previsto: dia(-930), fim_previsto: dia(-900) }),
        licenca({ inicio_previsto: dia(-1530), fim_previsto: dia(-1500) }),
        licenca({ inicio_previsto: dia(-2030), fim_previsto: dia(-2000), codigo_publico: 'ANTIGA' }),
      ],
    });
    // O período só existe no mapa de obras.
    await page.goto('/consulta/mapa');
    const periodo = page.getByRole('combobox', { name: 'Período das obras licenciadas' });
    await expect(periodo).toHaveCount(0);
    await page.getByRole('group', { name: 'Qual mapa' }).getByRole('button', { name: 'Obras', exact: true }).click();
    await expect(page).toHaveURL(/mapa=obras/);
    await expect(periodo).toHaveValue('12');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '2');
    await periodo.selectOption({ label: 'Últimos 24 meses' });
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '3');
    await periodo.selectOption({ label: 'Últimos 36 meses' });
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '4');
    await periodo.selectOption({ label: 'Últimos 5 anos' });
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '5');
    // O período vem também pelo link.
    await page.goto('/consulta/mapa?periodo=36');
    await expect(periodo).toHaveValue('36');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '4');
    // A obra aberta pelo link da licença aparece mesmo fora do período.
    await page.goto('/consulta/mapa?obra=ANTIGA');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '3');
    // Na entrada pública, o mapa resumido abre nos serviços de hoje (zero também aparece) e,
    // em "Obras", mostra os últimos 12 meses, como o mapa completo.
    await page.goto('/consulta/obras');
    await expect(page.getByText(/^0 serviços programados hoje · 0 emergências · 1 obra licenciada em andamento/)).toBeVisible();
    await expect(page.getByText(/Não encontrou a equipe\? A emergência é comunicada primeiro ao CISP/)).toBeVisible();
    await page.getByRole('group', { name: 'Qual mapa' }).getByRole('button', { name: 'Obras', exact: true }).click();
    await expect(page.getByText('2 obras licenciadas nos últimos 12 meses')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tela cheia' })).toHaveAttribute('href', '/consulta/mapa?mapa=obras');
  });

  test('licença cancelada sem período não derruba a página', async ({ page }) => {
    // Reproduz o defeito: uma data nula derrubava a página inteira.
    const erros: string[] = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await instalarBackend(page, {
      licencas: [licenca({}), licenca({ situacao: 'cancelada', inicio_previsto: null, fim_previsto: null })],
    });
    await page.goto('/consulta/mapa');
    await expect(noMapa(page)).toBeVisible();
    expect(erros).toEqual([]);
  });

  test('licença sem localização fica fora do mapa', async ({ page }) => {
    await instalarBackend(page, { licencas: [licenca({}), licenca({ licenca_trechos: [] })] });
    await page.goto('/consulta/mapa');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '1');
  });

  test('cadastrar obra e serviço com localização faz os dois aparecerem no mapa; alterar a localização e excluir também refletem', async ({ page }) => {
    const backend = await instalarBackend(page);
    for (const tipo of ['obra', 'servico'] as const) {
      await page.goto('/obras/nova');
      await page.locator('label:has(> span:text-matches("^Tipo de intervenção[*]?$")) select').selectOption(tipo);
      await page.locator('label:has(> span:text-matches("^Contratante[*]?$")) select').selectOption('op1');
      await page.locator('label:has(> span:text-matches("^Executora[*]?$")) select').selectOption('ter1');
      await page.locator('label:has(> span:text-matches("^Nº do processo[*]?$")) input').fill(`NIT-050120/00090${tipo === 'obra' ? 1 : 2}/2026`);
      await page.locator('label:has-text("Abertura de vala") input').check();
      await page.locator('label:has(> span:text-matches("^Escopo d[oa] (obra|serviço)[*]?$")) textarea').fill(`Teste ${tipo}`);
      await page.locator('label:has(> span:text-matches("^Início da obra ou serviço[*]?$")) input').fill(dia(-1));
      await page.locator('label:has(> span:text-matches("^Nº da licença[*]?$")) input').fill(`90${tipo === 'obra' ? 1 : 2}/2026`);
      await page.locator('label:has(> span:text-matches("^Fim da obra ou serviço[*]?$")) input').fill(dia(30));
      await page.locator('label:has(> span:text-matches("^Logradouro[*]?$")) input').fill('Rua Mem de Sá');
      await page.locator('label:has(> span:text-matches("^Bairro[*]?$")) input').fill('Icaraí');
      await page.getByPlaceholder('-22.895000, -43.123000').first().fill('-22.905, -43.110');
      await page.getByPlaceholder('-22.895000, -43.123000').nth(1).fill('-22.906, -43.111');
      await page.getByRole('button', { name: 'Criar licença' }).click();
      await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(tipo === 'obra' ? 1 : 2);
    }
    await page.goto('/consulta/mapa');
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '2');

    // O que o banco devolve a mais (a licença nova) chega ao mapa ao recarregar; a troca de coordenada
    // é conferida no teste do banco (obras_publicas e obras_geojson leem o trecho gravado).
    // Excluída (o banco deixa de devolvê-la): sai da lista e do mapa.
    backend.estado.licencas = backend.estado.licencas.slice(1);
    await page.reload();
    await expect(noMapa(page)).toHaveAttribute('data-trechos', '1');
  });
});
