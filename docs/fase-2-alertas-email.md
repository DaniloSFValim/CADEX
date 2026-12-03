# Fase 2 — Alertas regulatórios por e-mail

## O que avisa
| Alerta | Para quem | Quando |
| --- | --- | --- |
| Cadastro vencendo | E-mail da empresa e representantes ativos do portal | 30, 15 e 5 dias antes da validade da inscrição (um aviso por marco) |
| Obra com prazo vencido | Executora (e-mail e representantes) e gestores da Prefeitura | No dia seguinte ao fim previsto de licença deferida sem conclusão (um aviso) |

Empresas só recebem avisos das próprias inscrições e obras. Se a rotina falhar um dia, o aviso sai no dia seguinte; o mesmo aviso nunca é repetido ao mesmo destinatário.

## Peças
- `supabase/migrations/20261149120000_alertas_email.sql`: `alertas_pendentes()` (só chave de serviço) e histórico `alertas_email_envios` (leitura só por gestor).
- `supabase/functions/alertas-email`: envia pelo Resend e registra cada envio; falhas ficam registradas e são tentadas de novo.
- `supabase/tests/62_alertas_email.sql`: marcos, obra vencida/concluída, não repetição e permissões.

## Ativação (depende de autorização da Prefeitura)
Enquanto `RESEND_API_KEY` ou `ALERTAS_REMETENTE` não existirem, a função só simula e nada é enviado.

1. Verificar o domínio institucional no Resend e definir os segredos da função:
   `ALERTAS_SEGREDO` (32+ caracteres aleatórios), `RESEND_API_KEY`, `ALERTAS_REMETENTE` (ex.: `CADEX Niterói <alertas@dominio.gov.br>`).
2. Publicar: `supabase functions deploy alertas-email`.
3. Testar em simulação, chamando a função com o cabeçalho `x-alertas-segredo`.
4. Agendar uma vez por dia (07:00 em Niterói = 10:00 UTC), com os valores guardados no Vault:
```sql
select cron.schedule('cadex-alertas-email', '0 10 * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cadex_url') || '/functions/v1/alertas-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cadex_service_key'),
      'x-alertas-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'cadex_alertas_segredo')),
    body := '{}'::jsonb);
$$);
```
Trocar o Resend pelo SMTP institucional exige alterar só o trecho de envio da função.

## Fora desta fase
- Tela de histórico de envios no painel (a tabela já existe e só gestores a leem).
- Preferência individual para desligar avisos: os dois alertas escolhidos são regulatórios e ficam sempre ligados.
