import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { instalarBackend, type Perfil } from './apoio/backend';
import { dia, empresasPadrao, uuid } from './apoio/dados';

// Painel dos serviços das empresas (SECONSER e CISP), na semana atual dos dados de teste. A
// programação semanal saiu do portal em 22/12/2026; o painel ainda esconde rascunhos antigos.
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const segunda = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() || 7) - 1)); return iso(d); })();
const somar = (s: string, n: number) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const br = (d: string) => d.split('-').reverse().join('/');

const servico = (o: Record<string, unknown>) => ({
  id: uuid(9501), empresa_id: 'op1', tipo: 'programado', tipo_servico: 'Lançamento de cabo', responsavel: 'Fulano',
  placas: ['ABC1234'], local_servico: 'Rua das Flores', descricao: 'Cabo novo', inicio_previsto: segunda, fim_previsto: segunda,
  comunicado_em: new Date().toISOString(), ocorrido_em: null, protocolo_cisp: null,
  inicio_lat: -22.9, inicio_lng: -43.12, fim_lat: null, fim_lng: null, programacao_id: null, execucao: 'prevista',
  // Prazo de confirmação ainda aberto em qualquer dia da semana: preso à quarta (segunda + 2), o serviço
  // "no prazo" virava vencido de quinta a domingo e o teste só passava no começo da semana.
  execucao_em: null, execucao_motivo: null, remarcada_de: null, confirmar_ate: dia(3), ...o,
});

function cenarioPainel(perfil: Perfil) {
  const prog = (id: number, empresa_id: string, o: Record<string, unknown>) => ({
    id: uuid(id), empresa_id, semana_inicio: segunda, aberta_em: new Date().toISOString(), enviada_em: null, fora_do_prazo: null, ...o,
  });
  return {
    perfil, empresas: empresasPadrao(),
    // op1, op2 e ter1 têm acesso ao portal; op3 e inap, não.
    representantes: ['op1', 'op2', 'ter1'].map((e, i) => ({ user_id: uuid(7000 + i), empresa_id: e, papel: 'empresa', ativo: true, nome: `R${i}`, email: `r${i}@y.z` })),
    programacoes: [
      prog(9601, 'op1', { enviada_em: `${somar(segunda, -5)}T14:00:00Z`, fora_do_prazo: false }),
      prog(9602, 'op2', { enviada_em: `${somar(segunda, -2)}T14:00:00Z`, fora_do_prazo: true }),
      prog(9603, 'ter1', {}),
    ],
    comunicacoes: [
      servico({ id: uuid(9501), programacao_id: uuid(9601), local_servico: 'Rua Enviada' }),
      servico({ id: uuid(9502), empresa_id: 'op2', programacao_id: uuid(9602), local_servico: 'Rua Atrasada', execucao: 'executada' }),
      // Rascunho da ter1: ainda não é comunicação, não aparece no painel.
      servico({ id: uuid(9503), empresa_id: 'ter1', programacao_id: uuid(9603), local_servico: 'Rua Rascunho' }),
      // Avulsa de semanas atrás, sem confirmação no prazo: pendência.
      servico({ id: uuid(9504), empresa_id: 'op2', local_servico: 'Rua Esquecida', inicio_previsto: dia(-20), fim_previsto: dia(-19), confirmar_ate: dia(-17) }),
    ],
  };
}

async function abrirPainel(page: Page) {
  await page.goto('/programacao');
  await expect(page.getByRole('heading', { name: 'Serviços das empresas', level: 1 })).toBeVisible();
}

test.describe('painel dos serviços das empresas', () => {
  test('o gestor vê os serviços da semana e as pendências de confirmação, sem envio de programação', async ({ page }) => {
    await instalarBackend(page, cenarioPainel('gestor'));
    await page.goto('/dashboard');
    await page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Serviços' }).click();
    await expect(page.getByRole('heading', { name: 'Serviços das empresas', level: 1 })).toBeVisible();

    await expect(page.getByRole('combobox', { name: 'Semana' })).toHaveValue(segunda);
    // Não há mais programação a enviar: nem tabela de envio, nem prazo de quinta-feira.
    await expect(page.getByRole('region', { name: 'Envio da programação' })).toHaveCount(0);
    await expect(page.getByText('Não enviaram')).toHaveCount(0);
    await expect(page.getByText(/Prazo de envio/)).toHaveCount(0);
    await expect(page.getByText('Serviços programados', { exact: true })).toBeVisible();
    await expect(page.getByText('Emergências', { exact: true })).toBeVisible();

    const vencidas = page.getByRole('list', { name: 'Confirmações vencidas' });
    await expect(vencidas).toContainText('Rua Esquecida');
    await expect(vencidas).toContainText(`prazo ${br(dia(-17))}`);
    await expect(vencidas).not.toContainText('Rua Enviada');

    const servicos = page.getByRole('region', { name: /Serviços da semana/ });
    await expect(servicos).toContainText('Rua Enviada');
    await expect(servicos).toContainText('Rua Atrasada');
    await expect(servicos).not.toContainText('Rua Rascunho');
    await servicos.getByLabel('Filtrar por empresa').selectOption({ label: 'Operadora Dois S.A.' });
    await expect(servicos).not.toContainText('Rua Enviada');
    await expect(servicos).toContainText('Executado');

    // A próxima semana: nada registrado ainda.
    await page.getByRole('combobox', { name: 'Semana' }).selectOption(somar(segunda, 7));
    await expect(servicos).toContainText('Nenhum serviço registrado para esta semana.');
  });

  test('o CISP também acompanha os serviços, só vendo', async ({ page }) => {
    const backend = await instalarBackend(page, cenarioPainel('cisp'));
    await page.goto('/dashboard');
    await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Serviços' })).toBeVisible();
    await abrirPainel(page);
    await expect(page.getByRole('region', { name: /Serviços da semana/ })).toContainText('Rua Enviada');
    // Nada para confirmar, enviar ou remover: o painel é só leitura, e nenhuma gravação sai do navegador.
    await expect(page.getByRole('main').getByRole('button', { name: /Confirmar|Enviar|Remover|Excluir|Salvar|Registrar/ })).toHaveCount(0);
    const gravacoes = backend.chamadas.filter((c) => ['PATCH', 'PUT', 'DELETE'].includes(c.metodo)
      || (c.metodo === 'POST' && !c.caminho.startsWith('rpc/'))
      || /^rpc\/(abrir|enviar|remover|confirmar|registrar|emitir|admin|salvar|aprovar|recusar)_/.test(c.caminho));
    expect(gravacoes).toEqual([]);
  });

  test('o licenciador não vê o painel dos serviços', async ({ page }) => {
    await instalarBackend(page, cenarioPainel('licenciador'));
    // As rotas do licenciador são só as de obras: o endereço do painel cai na lista de obras.
    await page.goto('/programacao');
    await expect(page.getByRole('heading', { name: 'Obras licenciadas', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Serviços das empresas' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Menu principal' }).getByRole('link', { name: 'Serviços' })).toHaveCount(0);
  });

  test('o painel não tem violações de acessibilidade', async ({ page }) => {
    await instalarBackend(page, cenarioPainel('gestor'));
    await abrirPainel(page);
    await expect(page.getByRole('list', { name: 'Confirmações vencidas' })).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  });

  test('as confirmações vencidas também entram nas pendências do gestor', async ({ page }) => {
    await instalarBackend(page, cenarioPainel('gestor'));
    await page.goto('/dashboard/pendencias');
    const lista = page.getByRole('list', { name: 'Empresas com confirmações vencidas' });
    await expect(lista).toContainText('Operadora Dois S.A.');
    await expect(lista).toContainText('1 serviço sem confirmação');
    // 17 dias pela data do teste; 16 quando Brasília ainda está no dia anterior.
    await expect(lista).toContainText(/a mais antiga vencida há 1[67] dias/);
    // O rascunho da ter1 e o serviço da op1 ainda no prazo não são pendência.
    await expect(lista.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Confirmações de execução vencidas' }).getByRole('link', { name: 'Ver os serviços' })).toBeVisible();
  });
});
