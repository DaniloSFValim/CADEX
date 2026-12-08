# Migrações: como aplicar e estado do histórico

## Como as migrações chegam à produção
- O CI só **testa** as migrações (`scripts/test-db.sh`, Postgres efêmero). Nada é aplicado
  automaticamente na produção, e a Vercel publica o front a cada merge no `main`.
- Migração que o front novo usa é aplicada **antes** do merge, pelo conector do Supabase
  (`apply_migration`) ou pelo editor SQL. O histórico de produção grava a versão com a
  hora da aplicação, não a do nome do arquivo.
- **Não use `supabase db push`** enquanto o histórico não for alinhado (abaixo): ele tentaria
  reaplicar migrações que já estão em produção e falharia.

## Estado do histórico (alinhado em 2026-12-08)
- `supabase_migrations.schema_migrations` de produção tem **exatamente as versões dos arquivos**
  de `supabase/migrations/`, exceto `20261149120000_alertas_email.sql`, que não foi aplicada
  de propósito: os alertas só entram quando a Prefeitura autorizar o envio
  (`docs/fase-2-alertas-email.md`). Não há agendamento do envio em produção.
- Cópia do histórico anterior (101 linhas): `supabase_migrations.schema_migrations_backup_20261208`.
  Pode ser apagada depois de algumas semanas sem problema.
- Como foi feito: o esquema de produção foi comparado objeto a objeto com
  `scripts/impressao-esquema.sql` e era equivalente ao do repositório (a convergência das
  vistorias foi aplicada antes, por `20261211130000_convergencia_vistorias.sql`). Então as
  versões gravadas com a hora da aplicação foram trocadas pelas dos arquivos, as 20 que tinham
  efeito em produção mas não constavam foram registradas, e saíram 4 entradas sem arquivo
  (`trecho_area_colunas`, `validar_links_publicos_https`,
  `links_publicos_https_validacao_estrita`, `reverte_is_servidor_sem_mfa`), cujo efeito já
  está no esquema descrito pelos arquivos (a comparação não achou diferença).
  `statements` fica vazio nas entradas registradas assim; o CLI só usa a versão.
- Corrigido no repositório: duas migrações tinham a mesma versão `20261104120000`;
  `prazo_de_acao` passou a `20261104120001` (a ordem de aplicação não muda).

## Manter alinhado
- Toda migração nova aplicada pelo conector (`apply_migration`) ganha a hora da aplicação
  como versão. Logo depois, troque pela versão do arquivo:
  `update supabase_migrations.schema_migrations set version = '<versão do arquivo>' where version = '<gravada>';`
  Ou aplique pelo CLI (`supabase db push`), que já grava a versão do arquivo.
- `alertas_email` é anterior à última versão aplicada: quando for ativada, `db push` precisa de
  `--include-all`, ou aplique pelo conector e ajuste a versão como acima.
- Confira com `select version from supabase_migrations.schema_migrations order by 1` contra
  `ls supabase/migrations`.
