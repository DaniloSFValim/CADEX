import { expect, test, type Page } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { dia, licenca, uuid } from './apoio/dados';

/**
 * O campo de um formulário, achado pelo texto do próprio rótulo (e não por uma dica
 * que cite o mesmo nome).
 */
const rotulo = (page: Page, texto: string) =>
  page.locator(`label:has(> span:text-matches("^${texto}[*]?$"))`).first();
const campo = (page: Page, texto: string) => rotulo(page, texto).locator('input, select, textarea').first();
const lista = campo;
const caixa = (page: Page) => page.getByLabel('A própria contratante executará a obra ou serviço.');

/** Preenche o mínimo que o formulário exige, sem escolher contratante nem executora. */
async function preencherBasico(page: Page) {
  await campo(page, 'Nº do processo').fill('NIT-050120/000900/2026');
  await lista(page, 'Tipo de intervenção').selectOption('obra');
  await page.locator('label:has-text("Abertura de vala") input').check();
  await campo(page, 'Escopo da obra').fill('Vala para rede');
  await campo(page, 'Início da obra ou serviço').fill(dia(0));
  await campo(page, 'Nº da licença').fill('900/2026');
  await campo(page, 'Fim da obra ou serviço').fill(dia(30));
  await campo(page, 'Logradouro').fill('Rua Mem de Sá');
  await campo(page, 'Bairro').fill('Icaraí');
  await page.getByPlaceholder('-22.895000, -43.123000').first().fill('-22.905, -43.110');
  // Trecho novo é segmento: o fim também é preenchido.
  await page.getByPlaceholder('-22.895000, -43.123000').nth(1).fill('-22.906, -43.111');
}

test.describe('registro de licença', () => {
  test('o bicicletário aparece para viário / mobilidade e some em telecomunicações', async ({ page }) => {
    await instalarBackend(page);
    await page.goto('/obras/nova');
    await campo(page, 'Setor').selectOption('viario');
    await expect(page.getByLabel('Bicicletário')).toBeVisible();
    await campo(page, 'Setor').selectOption('telecom');
    await expect(page.getByLabel('Bicicletário')).toHaveCount(0);
  });

  test('"Outros" pede a descrição e vai ao banco junto com a licença', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await campo(page, 'Setor').selectOption('viario');
    await preencherBasico(page);
    await page.locator('label:has-text("Outros (descrever)") input').check();
    await page.getByRole('button', { name: 'Criar licença' }).click();
    // Pelo navegador (campo obrigatório) e, sem ele, pela regra da aplicação.
    expect(await page.getByLabel(/Descreva o tipo/).evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('Descreva o tipo "Outros"');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);

    await page.getByLabel(/Descreva o tipo/).fill('Poste de sinalização');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca.tipos_obra).toEqual(['vala', 'outros']);
    expect(p_licenca.outros_descricao).toBe('Poste de sinalização');
  });

  test('não oferece "Indeferida" e nomeia as datas do período', async ({ page }) => {
    await instalarBackend(page);
    await page.goto('/obras/nova');
    await expect(page.getByRole('heading', { name: 'Criar licença nova' })).toBeVisible();

    // Criar ou registrar já autoriza a execução: não há campo de situação na criação.
    await expect(page.locator('label:has(> span:text-matches("^Situação[*]?$"))')).toHaveCount(0);
    await expect(rotulo(page, 'Início da obra ou serviço')).toBeVisible();
    await expect(rotulo(page, 'Fim da obra ou serviço')).toBeVisible();
    await expect(page.getByText('Fim do cronograma')).toHaveCount(0);
  });

  test('licença que já está indeferida (histórico) continua mostrando a situação gravada', async ({ page }) => {
    const l = licenca({ situacao: 'indeferida', concluida_em: null });
    await instalarBackend(page, { licencas: [l] });
    await page.goto(`/obras/${l.id}`);
    // A ficha é só leitura: mostra a situação gravada, sem lista de situações nem formulário.
    await expect(page.getByRole('heading', { name: new RegExp(`^Licença ${l.numero}`) })).toBeVisible();
    await expect(page.locator('#ficha-impressa').getByText('Indeferida', { exact: true })).toBeVisible();
    await expect(lista(page, 'Situação')).toHaveCount(0);
  });

  test('licença emitida no sistema anterior: só registro, sem PDF, prévia nem QR Code', async ({ page }) => {
    const l = licenca({ emitida_em_sistema_anterior: true });
    await instalarBackend(page, { licencas: [l] });
    await page.goto(`/obras/${l.id}`);
    await expect(page.getByText('Licença emitida no sistema anterior. Aqui ela é só o registro dos dados: não há PDF, prévia nem QR Code.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gerar PDF da licença' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Visualizar prévia' })).toHaveCount(0);
  });

  test('registrar licença já emitida tem título próprio e não pede a criação', async ({ page }) => {
    await instalarBackend(page);
    await page.goto('/obras/nova?anterior=1');
    await expect(page.getByRole('heading', { name: 'Registrar licença já emitida' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Registrar licença' })).toBeVisible();
  });

  test('fim anterior ao início é barrado, antes de enviar', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await campo(page, 'Início da obra ou serviço').fill(dia(40));

    // Pelo navegador: o campo de fim tem o início como mínimo.
    const fim = campo(page, 'Fim da obra ou serviço');
    expect(await fim.evaluate((el: HTMLInputElement) => el.validity.rangeUnderflow)).toBe(true);

    // Pela regra da aplicação, mesmo sem a validação do navegador.
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('O fim da obra ou serviço não pode ser anterior ao início.');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);
  });

  test('número fora do padrão 000/AAAA é barrado, antes de enviar', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await campo(page, 'Nº da licença').fill('84/2026');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('Nº da licença no padrão 000/AAAA');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);
  });

  test('trecho novo sem bairro é barrado; bairro digitado sem acento vai com a grafia oficial', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await campo(page, 'Bairro').fill('');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('Trecho: informe o bairro.');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);

    await campo(page, 'Bairro').fill('icarai');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    expect(JSON.stringify(backend.de('rpc/salvar_licenca')[0].corpo)).toContain('"bairro":"Icaraí"');
  });

  test('a própria contratante executa: a executora acompanha, trava, e o envio leva a mesma empresa', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');

    // Sem contratante a opção não está disponível.
    await expect(caixa(page)).toBeDisabled();
    await expect(page.getByText('Escolha a contratante entre as empresas cadastradas.')).toBeVisible();

    await lista(page, 'Contratante').selectOption('op1');
    await expect(caixa(page)).toBeEnabled();
    await caixa(page).check();
    await expect(lista(page, 'Executora')).toHaveValue('op1');
    await expect(lista(page, 'Executora')).toBeDisabled();

    // Trocar a contratante leva a executora junto.
    await lista(page, 'Contratante').selectOption('op2');
    await expect(lista(page, 'Executora')).toHaveValue('op2');
    await expect(caixa(page)).toBeChecked();

    await lista(page, 'Contratante').selectOption('op1');
    await preencherBasico(page);
    await page.getByRole('button', { name: 'Criar licença' }).click();

    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca.contratante_id).toBe('op1');
    expect(p_licenca.executora_id).toBe('op1');
    expect(p_licenca.situacao).toBe('deferida');
  });

  test('desmarcar libera a executora; mudar para origem pública desfaz a execução própria', async ({ page }) => {
    await instalarBackend(page, {
      orgaos: [{ id: 'og1', nome: 'Secretaria de Mobilidade', sigla: 'SEMOB', esfera: 'municipal', cnpj: null, setores: [],
        natureza: 'administracao_direta', criado_em: '2026-01-01', atualizado_em: '2026-01-01' }],
    });
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op1');
    await caixa(page).check();
    await caixa(page).uncheck();
    await expect(lista(page, 'Executora')).toBeEnabled();
    await expect(lista(page, 'Executora')).toHaveValue('');

    await caixa(page).check();
    await lista(page, 'Origem da intervenção').selectOption('municipio');
    // Em contrato público a execução é da empresa contratada: a opção some e a executora é escolhida de novo.
    await expect(caixa(page)).toHaveCount(0);
    await expect(lista(page, 'Contratante')).toHaveValue('');
    await expect(lista(page, 'Executora')).toHaveValue('');
    await expect(lista(page, 'Contratante').locator('option')).toHaveText(['Selecione', 'SEMOB — Secretaria de Mobilidade']);
  });

  test('empresa sem inscrição APTA pode ser a executora: a lista mostra a situação, o formulário avisa e a licença é registrada', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await expect(lista(page, 'Executora').locator('option', { hasText: 'Operadora Inapta S.A.' }))
      .toHaveText('Operadora Inapta S.A. — PENDENTE DE DOCUMENTOS');
    await expect(page.getByText('A executora não está APTA no CADEX')).toHaveCount(0);
    await lista(page, 'Executora').selectOption('inap');
    await expect(page.getByRole('note')).toContainText('A executora não está APTA no CADEX (PENDENTE DE DOCUMENTOS).');
    await expect(page.getByRole('note')).toContainText('motivada no processo SEI');
    await preencherBasico(page);
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca.executora_id).toBe('inap');
  });

  test('de 2027 em diante o número fica em branco e o CADEX numera; número de 2027 digitado é recusado', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-01-05T12:00:00-03:00'));
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    const numero = campo(page, 'Nº da licença');
    await expect(numero).toHaveAttribute('placeholder', 'Gerado ao gravar');
    await expect(numero).not.toHaveAttribute('required', '');
    await expect(page.getByText('O CADEX numera ao gravar a licença deferida.')).toBeVisible();
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await campo(page, 'Início da obra ou serviço').fill('2027-01-06');
    await campo(page, 'Fim da obra ou serviço').fill('2027-02-06');

    await numero.fill('001/2027');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('De 2027 em diante o número da licença é gerado pelo CADEX');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);

    await numero.fill('');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca.numero).toBeNull();
  });

  test('ainda em 2026 o número é digitado, mas o de 2027 já é recusado', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await expect(campo(page, 'Nº da licença')).toHaveAttribute('required', '');
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await campo(page, 'Nº da licença').fill('001/2027');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('De 2027 em diante o número da licença é gerado pelo CADEX');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);
  });

  test('empresa cujo cadastro não marca execução própria não pode ser a própria executora', async ({ page }) => {
    await instalarBackend(page);
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op3');
    await expect(caixa(page)).toBeDisabled();
    await expect(page.getByText('O cadastro desta empresa não marca que ela executa obras ou serviços por conta própria.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Abrir o cadastro' })).toHaveAttribute('href', '/empresas/op3');
    // A executora só pode ser terceirizada: a própria contratante não está na lista.
    await expect(lista(page, 'Executora').locator('option')).toHaveText(['Selecione', 'Terceirizada Alfa Ltda.']);
  });

  test('tipo de intervenção é obrigatório e vai ao banco; serviço muda o rótulo do escopo', async ({ page }) => {
    const backend = await instalarBackend(page);
    await page.goto('/obras/nova');
    await expect(lista(page, 'Tipo de intervenção').locator('option')).toHaveText(['Selecione', 'Obra', 'Serviço']);
    await expect(lista(page, 'Origem da intervenção').locator('option')).toHaveText([
      'Concessionária ou prestadora de serviço', 'Prefeitura ou órgão municipal', 'Autarquia municipal', 'Órgão estadual ou federal']);
    await lista(page, 'Contratante').selectOption('op1');
    await lista(page, 'Executora').selectOption('ter1');
    await preencherBasico(page);
    await lista(page, 'Tipo de intervenção').selectOption('');
    await page.getByRole('button', { name: 'Criar licença' }).click();
    // Pelo navegador (select obrigatório) e, sem ele, pela regra da aplicação.
    expect(await lista(page, 'Tipo de intervenção').evaluate((el: HTMLSelectElement) => el.validity.valueMissing)).toBe(true);
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect(page.getByRole('alert')).toContainText('Escolha o tipo de intervenção: obra ou serviço.');
    expect(backend.de('rpc/salvar_licenca')).toHaveLength(0);

    await lista(page, 'Tipo de intervenção').selectOption('servico');
    await expect(rotulo(page, 'Escopo do serviço')).toBeVisible();
    await page.getByRole('button', { name: 'Criar licença' }).click();
    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca).toMatchObject({ tipo_intervencao: 'servico', origem_intervencao: 'concessionaria' });
  });

  test('obra pública: o contratante é o órgão certo, a executora é a empreiteira, e há campos de contrato', async ({ page }) => {
    const backend = await instalarBackend(page, {
      orgaos: [
        { id: 'prefeitura', nome: 'Secretaria de Obras', sigla: 'SMO', esfera: 'municipal', cnpj: null, setores: [], natureza: 'administracao_direta', criado_em: '2026-01-01', atualizado_em: '2026-01-01' },
        { id: 'autarquia', nome: 'Autarquia de Obras', sigla: 'AUTOB', esfera: 'municipal', cnpj: null, setores: [], natureza: 'autarquia', criado_em: '2026-01-01', atualizado_em: '2026-01-01' },
        { id: 'estado', nome: 'Governo do Estado', sigla: 'GERJ', esfera: 'estadual', cnpj: null, setores: [], natureza: 'administracao_direta', criado_em: '2026-01-01', atualizado_em: '2026-01-01' },
      ],
    });
    await page.goto('/obras/nova');
    await expect(page.getByRole('heading', { name: 'Contrato público' })).toHaveCount(0);

    await lista(page, 'Origem da intervenção').selectOption('municipio');
    await expect(lista(page, 'Contratante').locator('option')).toHaveText(['Selecione', 'SMO — Secretaria de Obras']);
    await lista(page, 'Origem da intervenção').selectOption('autarquia');
    await expect(lista(page, 'Contratante').locator('option')).toHaveText(['Selecione', 'AUTOB — Autarquia de Obras']);
    await lista(page, 'Origem da intervenção').selectOption('outro_ente');
    await expect(lista(page, 'Contratante').locator('option')).toHaveText(['Selecione', 'GERJ — Governo do Estado']);

    await lista(page, 'Origem da intervenção').selectOption('autarquia');
    await lista(page, 'Contratante').selectOption('orgao:autarquia');
    await lista(page, 'Executora').selectOption('ter1');
    await expect(page.getByRole('heading', { name: 'Contrato público' })).toBeVisible();
    await campo(page, 'Nº do contrato').fill('CT 12/2026');
    await preencherBasico(page);
    await page.getByRole('button', { name: 'Criar licença' }).click();

    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca).toMatchObject({
      tipo_intervencao: 'obra', origem_intervencao: 'autarquia', orgao_contratante_id: 'autarquia',
      contratante_id: null, executora_id: 'ter1', contrato_numero: 'CT 12/2026',
    });
  });

  test('havendo contratante, a executora é terceirizada ou a própria contratante', async ({ page }) => {
    await instalarBackend(page);
    await page.goto('/obras/nova');
    await lista(page, 'Contratante').selectOption('op1');
    // Operadora Dois não pode executar para a Operadora Um.
    await expect(lista(page, 'Executora').locator('option')).toHaveText(['Selecione', 'OpUm', 'Terceirizada Alfa Ltda.']);
  });
});

test.describe('administrador corrige licença de outro cadastro', () => {
  test('administrador abre a licença cadastrada por outra pessoa e corrige o escopo', async ({ page }) => {
    const alheia = licenca({ id: uuid(4242), escopo: 'Escopo com erro de digitação' });
    const backend = await instalarBackend(page, { administrador: true, licencas: [alheia] });
    await page.goto(`/obras/${alheia.id}`);
    await page.getByRole('button', { name: 'Editar licença' }).click();
    await campo(page, 'Escopo da obra').fill('Escopo corrigido pelo administrador');
    await page.getByRole('button', { name: 'Salvar alterações' }).click();

    await expect.poll(() => backend.de('rpc/salvar_licenca').length).toBe(1);
    const { p_licenca } = backend.de('rpc/salvar_licenca')[0].corpo as { p_licenca: Record<string, unknown> };
    expect(p_licenca.id).toBe(alheia.id);
    expect(p_licenca.escopo).toBe('Escopo corrigido pelo administrador');
  });
});

test('lista: "Nova licença ou obra" reúne os três caminhos', async ({ page }) => {
  await instalarBackend(page);
  await page.goto('/obras');
  await page.getByText('Nova licença ou obra').click();
  await expect(page.getByRole('link', { name: /Criar licença nova/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Registrar licença já emitida/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Registrar obra sem licença/ })).toBeVisible();
});
