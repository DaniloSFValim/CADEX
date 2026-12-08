# Migrações: como aplicar e estado do histórico

## Como as migrações chegam à produção
- O CI só **testa** as migrações (`scripts/test-db.sh`, Postgres efêmero). Nada é aplicado
  automaticamente na produção, e a Vercel publica o front a cada merge no `main`.
- Migração que o front novo usa é aplicada **antes** do merge, pelo conector do Supabase
  (`apply_migration`) ou pelo editor SQL. O histórico de produção grava a versão com a
  hora da aplicação, não a do nome do arquivo.
- **Não use `supabase db push`** enquanto o histórico não for alinhado (abaixo): ele tentaria
  reaplicar migrações que já estão em produção e falharia.

## Estado do histórico (revisão de 2026-12-08)
Comparação feita objeto a objeto com `scripts/impressao-esquema.sql` (colunas, funções,
restrições, políticas, gatilhos, índices e visões do esquema `public`).

- **O esquema de produção equivale ao do repositório**, com estas exceções:
  - `20261149120000_alertas_email.sql` **não foi aplicada**: faltam `alertas_email_envios`,
    `alertas_pendentes()` e `alerta_marco_cadastro()`. Não há agendamento do envio em
    produção (o único job do `pg_cron` é `cadex-apagar-comunicacoes`), então nada falha hoje.
    Aplicar junto com a ativação dos alertas (`docs/fase-2-alertas-email.md`).
  - A tabela de cópia `licencas_decisao_backup` (de `remover_data_decisao`) não existe em
    produção; a remoção da coluna já está lá. Nada a restaurar.
  - Vistorias: gatilho e políticas com outros nomes e a inserção com outro código de erro;
    a migração `20261211130000_convergencia_vistorias.sql` iguala os dois lados.
  - Cinco funções diferem só por comentários SQL dentro do corpo; outras 26, só por espaços.
- **Histórico (metadados), não esquema:** 40 migrações têm em produção versão diferente da do
  arquivo; 20 do repositório não aparecem no histórico de produção, embora os efeitos estejam
  lá (exceto `alertas_email`); 4 entradas existem só em produção (`trecho_area_colunas`,
  `validar_links_publicos_https`, `links_publicos_https_validacao_estrita`,
  `reverte_is_servidor_sem_mfa`), com efeito equivalente ao do repositório.
- Corrigido no repositório: duas migrações tinham a mesma versão `20261104120000`;
  `prazo_de_acao` passou a `20261104120001` (a ordem de aplicação não muda).

## Para voltar a usar `supabase db push` (opcional)
Alinhar a tabela `supabase_migrations.schema_migrations` às versões dos arquivos: atualizar
as 40 versões, registrar como aplicadas as que já têm efeito em produção e tratar as 4 que
existem só lá (arquivo local equivalente ou `migration repair --status reverted`). Antes,
guardar uma cópia da tabela. É só metadado, mas é a referência que o CLI usa.
