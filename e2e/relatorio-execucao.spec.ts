import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { instalarBackend } from './apoio/backend';
import { dia, licenca, uuid } from './apoio/dados';

const comunicacao = (n: number, o: Record<string, unknown>) => ({
  id: uuid(9700 + n), empresa_id: 'ter1', tipo: 'programado', tipo_servico: 'Manutenção de rede', responsavel: 'Fulano',
  placas: ['ABC1234'], local_servico: `Rua ${n}`, descricao: `Serviço ${n}`, inicio_previsto: dia(-40), fim_previsto: dia(-40),
  comunicado_em: new Date().toISOString(), ocorrido_em: null, protocolo_cisp: null, programacao_id: uuid(9800),
  execucao: 'executada', execucao_em: `${dia(-39)}T12:00:00Z`, inicio_lat: -22.9, inicio_lng: -43.1, fim_lat: null, fim_lng: null,
  ...o,
});

/** O servidor emite, na ficha da empresa, o relatório do que ela executou: só o comprovado no CADEX. */
test.describe('relatório de obras e serviços executados por empresa', () => {
  test('sai só o executado da empresa no período, sem placas nem responsável', async ({ page }) => {
    await instalarBackend(page, {
      licencas: [
        licenca({ numero: '901/2026', executora_id: 'ter1', concluida_em: dia(-30), escopo: 'Vala concluída' }),
        licenca({ numero: '902/2026', executora_id: 'ter1', fim_previsto: dia(-20), escopo: 'Prazo vencido' }),
        licenca({ numero: '903/2026', executora_id: 'ter1', escopo: 'Ainda em andamento' }),
        licenca({ numero: '904/2026', executora_id: 'ter1', concluida_em: dia(-30), situacao: 'cancelada', escopo: 'Cancelada' }),
        licenca({ numero: '905/2026', executora_id: 'op3', concluida_em: dia(-30), escopo: 'De outra empresa' }),
      ],
      comunicacoes: [
        comunicacao(1, {}),
        comunicacao(2, { execucao: 'prevista', execucao_em: null, descricao: 'Não confirmado' }),
        comunicacao(3, { tipo: 'emergencia', tipo_servico: 'Rompimento de cabo', protocolo_cisp: 'PROTO-9',
          ocorrido_em: `${dia(-10)}T15:00:00Z`, programacao_id: null }),
        comunicacao(4, { empresa_id: 'op3', descricao: 'Serviço de outra empresa' }),
      ],
    });
    await page.goto('/empresas/ter1');
    await page.getByRole('button', { name: 'Emitir relatório' }).click();

    const janela = page.getByRole('dialog', { name: 'Relatório de obras e serviços executados' });
    await expect(janela.getByLabel('Até')).toHaveValue(dia(0));
    await expect(janela.getByText('4 registros em 3 grupos')).toBeVisible();

    const baixando = page.waitForEvent('download');
    await janela.getByRole('button', { name: 'Baixar planilha' }).click();
    const arquivo = await baixando;
    expect(arquivo.suggestedFilename()).toMatch(/^cadex-executados-ter1-.*\.csv$/);
    const csv = await readFile(await arquivo.path(), 'utf8');
    for (const esperado of ['Vala concluída', 'Prazo vencido', '(fim do prazo)', 'Serviço 1', 'Protocolo CISP PROTO-9']) {
      expect(csv).toContain(esperado);
    }
    for (const fora of ['Ainda em andamento', 'Cancelada', 'De outra empresa', 'Não confirmado', 'Serviço de outra empresa', 'ABC1234', 'Fulano']) {
      expect(csv).not.toContain(fora);
    }

    const pdf = page.waitForEvent('download');
    await janela.getByRole('button', { name: 'Baixar PDF' }).click();
    expect((await pdf).suggestedFilename()).toMatch(/^cadex-executados-ter1-.*\.pdf$/);
  });

  test('período acima de 5 anos é recusado e o recorte segue as datas escolhidas', async ({ page }) => {
    await instalarBackend(page, {
      licencas: [licenca({ numero: '911/2026', executora_id: 'ter1', concluida_em: dia(-30) })],
      comunicacoes: [],
    });
    await page.goto('/empresas/ter1');
    await page.getByRole('button', { name: 'Emitir relatório' }).click();
    const janela = page.getByRole('dialog', { name: 'Relatório de obras e serviços executados' });

    await janela.getByLabel('De').fill('2000-01-01');
    await expect(janela.getByRole('alert')).toHaveText('O período pode ter no máximo 5 anos.');
    await expect(janela.getByRole('button', { name: 'Baixar PDF' })).toHaveCount(0);

    await janela.getByLabel('De').fill(dia(-7));
    await expect(janela.getByText('0 registros, 6 colunas')).toBeVisible();
    await expect(janela.getByRole('button', { name: 'Baixar PDF' })).toBeDisabled();
  });
});
