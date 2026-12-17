# Backup do CADEX

Todo dia às 02:17 (Brasília) o GitHub Actions (`.github/workflows/backup.yml`)
gera uma cópia completa e guarda por **90 dias**:

- **Banco:** esquemas `public` (empresas, inscrição, vínculos, pessoal,
  veículos, documentos, histórico e qualquer tabela futura), `auth`
  (logins) e `storage` (índice dos arquivos).
- **Arquivos:** todos os buckets do Storage, inclusive os criados no futuro.
  Em 17/12/2026 eram `documentos` (privado), `vistorias` (privado, fotos dos
  relatórios fotográficos, cerca de 112 MB), `obras-fotos` (público, cerca de
  20 MB) e `logos` (público, cerca de 3 MB).
- Tudo num `.tar.gz` criptografado (AES-256) com a senha `BACKUP_PASSPHRASE`.
  Sem a senha o arquivo não abre, nem para quem o baixar.

O projeto está no plano **gratuito** do Supabase, sem orçamento para o pago
(decisão de 17/12/2026). Esta rotina é, portanto, a **única** cópia do CADEX:
se ela falhar, não há backup. Até 17/12/2026 ela nunca rodou (faltavam os
segredos), e as 40 falhas passaram sem ninguém ver.

## Configurar (uma vez)

No GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
Os nomes precisam ser exatamente estes. Nunca envie esses valores por chat ou
e-mail.

| Segredo | De onde vem |
|---|---|
| `SUPABASE_DB_URL` | Supabase → **Connect** (no topo do projeto) → *Session pooler* → URI. Troque `[YOUR-PASSWORD]` pela senha do banco. Use o *pooler*: a conexão direta não funciona no GitHub. Se não souber a senha, redefina em **Project Settings → Database**; o site e as funções não usam essa senha. Use senha só com letras e números: símbolos como `@`, `#` e `/` quebram a URI. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → **Project Settings → API Keys** → chave `service_role` (pode estar na aba das chaves antigas, *legacy*). O script dos arquivos (`scripts/backup-storage.mjs`) foi feito para ela. |
| `BACKUP_PASSPHRASE` | Senha aleatória de **30 caracteres ou mais** (o mínimo aceito é 20), gerada num gerenciador de senhas. **Guarde-a fora do GitHub, em dois lugares** (cofre de senhas da SECONSER e uma cópia com a chefia): sem ela nenhum backup abre. |

**Por que a senha forte importa:** o repositório é público, e os arquivos de
backup de um repositório público podem ser baixados por qualquer pessoa logada
no GitHub. O que os protege é só a `BACKUP_PASSPHRASE`, e eles contêm os logins
e os dados pessoais do cadastro (LGPD).

Depois:

1. **Actions → Backup → Run workflow** para gerar o primeiro e conferir no
   resumo da execução o tamanho e, no passo "Banco de dados", quantas tabelas
   têm dados.
2. **Aviso de falha:** em <https://github.com/settings/notifications>, seção
   **Actions**, marque o aviso por e-mail **só de workflows com falha**. Sem
   isso, uma falha passa em silêncio.
3. **Espaço:** cada backup tem cerca de 140 MB (quase tudo fotos). Depois do
   primeiro, veja em **Settings → Billing → Usage** se o armazenamento de
   artefatos (*artifact storage*) conta na cota do plano gratuito. Se contar, a
   cota se esgota em poucos dias e o envio passa a falhar (sem cobrança, porque
   a conta não tem forma de pagamento); nesse caso, reduza a retenção ou separe
   banco diário de fotos semanais.

## Cópia fora do GitHub (mensal)

O GitHub guarda cada backup por no máximo 90 dias. Uma vez por mês, baixe o
backup do dia (abaixo) e guarde o `.zip` num drive da SECONSER, sem abrir. Isso
não custa nada e tira a dependência de um único serviço.

## Baixar um backup

**Actions → Backup →** escolha a execução do dia **→ Artifacts →**
`cadex-backup-AAAA-MM-DD`.

## Abrir

```bash
unzip cadex-backup-AAAA-MM-DD.zip            # o GitHub entrega zipado
gpg -d cadex-backup-AAAA-MM-DD.tar.gz.gpg | tar -xz -C backup/
cd backup && sha256sum -c SHA256SUMS         # confere a integridade
```

Conteúdo: `banco.dump` (formato do `pg_dump`), `banco-conteudo.txt` (lista do
que está no dump), `arquivos/<bucket>/...` e `arquivos/buckets.json`.

## Restaurar

Num projeto Supabase novo (ou no mesmo, após perda de dados):

1. Banco (PostgreSQL 17):
   ```bash
   pg_restore --dbname "<SUPABASE_DB_URL do projeto de destino>" \
     --no-owner --no-privileges --clean --if-exists --schema=public banco.dump
   ```
   Para recuperar também os logins, repita com `--schema=auth` (só em
   projeto novo, antes de qualquer usuário ser criado).
2. Arquivos: recrie cada bucket listado em `arquivos/buckets.json`, com a
   mesma visibilidade (pública ou privada), e envie as pastas de
   `arquivos/<bucket>/` mantendo os mesmos caminhos (Supabase → Storage →
   upload, ou `supabase storage cp -r`). Em 17/12/2026: `documentos` e
   `vistorias` privados, `obras-fotos` e `logos` públicos.
3. Confira no site uma empresa com documentos e logo, uma obra com foto e um
   relatório fotográfico (RVC) com fotos.

Teste uma restauração a cada semestre: backup que nunca foi restaurado não
é garantia.
