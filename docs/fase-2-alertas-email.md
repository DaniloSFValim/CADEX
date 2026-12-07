# Fase 2 — Alertas regulatórios por e-mail

## O que avisa
| Alerta | Para quem | Quando |
| --- | --- | --- |
| Cadastro vencendo | E-mail da empresa e representantes ativos do portal | 30, 15 e 5 dias antes da validade da inscrição (um aviso por marco) |
| Documento vencendo | E-mail da empresa, representantes do portal e responsáveis técnicos ativos com e-mail | 30, 15 e 5 dias antes da validade de cada documento atual entregue |
| Obra com prazo vencido | Executora (e-mail e representantes) e gestores da Prefeitura | No dia seguinte ao fim previsto de licença deferida sem conclusão (um aviso) |

Empresas só recebem avisos das próprias inscrições, documentos e obras. Se a rotina falhar um dia, o aviso sai no dia seguinte; o mesmo aviso nunca é repetido ao mesmo destinatário.

## Documentos cadastrados
- Considera somente a marcação mais recente de cada tipo (ordem por `enviado_em` e `id`): registros históricos substituídos não geram avisos.
- Documento deve estar entregue, com validade e ser de tipo que exige validade. Pendências, documentos sem prazo, empresas desativadas e empresas de teste não recebem esse alerta.
- Representantes ativos do portal, responsáveis técnicos ativos com e-mail cadastrado e o e-mail da empresa recebem avisos separados; operadores não recebem. E-mails iguais são normalizados e deduplicados.
- Cada aviso identifica empresa, tipo de documento, CNPJ e vencimento; não inclui CPF, arquivos ou contatos de terceiros.
- A chave `marco` de documentos é `30:AAAA-MM-DD`, `15:AAAA-MM-DD` ou `5:AAAA-MM-DD`: a validade identifica o ciclo, inclusive se a renovação alterar o mesmo registro.
- Se o serviço perder um dia, usa o marco mais urgente já alcançado; depois do vencimento não envia lembrete antecipado.
- Reutiliza a verificação diária já existente: não cria outro agendamento. O atraso máximo é de aproximadamente 24 horas, mantendo uma única execução diária para reduzir custo recorrente.
- O envio utiliza chave de idempotência SHA-256 por aviso/destinatário no Resend (janela de 24h). Falha de gravação interrompe a execução; conferir o histórico antes de reexecutar fora dessa janela.

## Peças
- `supabase/migrations/20261149120000_alertas_email.sql`: `alertas_pendentes()` (só chave de serviço) e histórico `alertas_email_envios` (leitura só por gestor).
- `supabase/functions/alertas-email`: envia pelo Resend e registra cada envio; falhas ficam registradas e são tentadas de novo.
- `supabase/migrations/20261207193000_alertas_documentos.sql`: amplia a consulta privada e o histórico existente, sem novas tabelas.
- `supabase/tests/68_alertas_documentos.sql` e `src/lib/alertasDocumentos.test.ts`: documentos atuais, renovação, destinatários, segurança e envio com provedor simulado.
- `supabase/tests/62_alertas_email.sql`: marcos, obra vencida/concluída, não repetição e permissões.

## Ativação (depende de autorização da Prefeitura)
Enquanto `RESEND_API_KEY` ou `ALERTAS_REMETENTE` não existirem, a função só simula e nada é enviado.

1. Aplicar `20261207193000_alertas_documentos.sql` no banco **CADEX** (não no protótipo Lovable). A migração é independente do PR de ficha pública de empresas.
2. Verificar o domínio institucional no Resend e definir os segredos da função:
   `ALERTAS_SEGREDO` (32+ caracteres aleatórios), `RESEND_API_KEY`, `ALERTAS_REMETENTE` (ex.: `CADEX Niterói <alertas@dominio.gov.br>`).
3. Publicar: `supabase functions deploy alertas-email`.
4. Testar em simulação, chamando a função com o cabeçalho `x-alertas-segredo`.
5. Confirmar o agendamento existente antes de criar qualquer outro. Agendar uma vez por dia (07:00 em Niterói = 10:00 UTC), com os valores guardados no Vault:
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
- Preferência individual para desligar avisos: os alertas escolhidos são regulatórios e ficam sempre ligados.
