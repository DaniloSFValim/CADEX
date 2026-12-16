# Revisão de segurança do Supabase (2026-12-08)

Revisão dos alertas do linter de segurança do Supabase (projeto `cadex-niteroi`), feita
lendo as definições em produção. Resultado: **nenhuma exposição real de dados**. Os
alertas restantes são aceitos por desenho e estão justificados abaixo (e em `comment on`
no próprio banco, migração `20261211120000_higiene_seguranca.sql`).

| Alerta | Nível | Objetos | Decisão |
|---|---|---|---|
| `security_definer_view` | ERROR | `comunicacoes_publicas`, `intervencoes_publicas`, `empresa_licencas` | **Aceito.** As visões rodam com os direitos do dono para expor só linhas filtradas: as duas públicas mostram comunicações e obras dentro da janela (empresas ativas e não-teste; contratante pessoa física oculto pela LGPD; comunicações sem responsável, protocolo nem placas dos veículos, retiradas em `20261222120000`); `empresa_licencas` filtra pela empresa do usuário (`empresa_do_usuario()`) e só `authenticated` lê. Todas têm `security_barrier`. **Corrigido:** as duas públicas tinham INSERT/UPDATE/DELETE/TRUNCATE para `authenticated` (privilégio padrão do Supabase); agora só SELECT. |
| `anon_security_definer_function_executable` | WARN | 12 funções da consulta pública (`consulta_publica`, `ficha_publica_empresa`, `licenca_publica`, `obras_publicas`…) | **Aceito.** São a consulta pública exigida pelo art. 7º, § 2º. Devolvem só dados de cadastro (nome, CNPJ, situação, portaria, nome do representante legal, responsável técnico com conselho e registro); nenhuma devolve e-mail, telefone ou CPF, e contratante pessoa física não é publicado. `solicitar_acesso_empresa` (pedido de acesso ao portal) saiu desta lista em 16/12/2026: só a chave de serviço a executa, pela Edge Function `pedido-acesso`, depois do captcha. |
| `authenticated_security_definer_function_executable` | WARN | 44 funções | **Aceito.** Todas as 26 de acesso restrito conferem o papel no corpo (`is_administrador`, `is_gestor`, `is_servidor` ou `is_licenciador`). As demais são a consulta pública, os auxiliares de identidade (`is_*`, `empresa_do_usuario`, que só leem `auth.uid()`) e `tipos_intervencao_validar`, que **não pode** perder o EXECUTE: os gatilhos de `licencas` e `intervencoes_sem_licenca` rodam com os direitos de quem grava. |
| `rls_enabled_no_policy` | INFO | `configuracao_mapa`, `documentos_numeracao`, `documentos_numeracao_tipo`, `senhas_provisorias`, `sequencias_cadex` | **Aceito.** RLS sem política = ninguém lê pela API; só funções `security definer` usam essas tabelas. |
| `auth_leaked_password_protection` | WARN | Auth | **Pendente (painel).** Ligar em Authentication → configurações de senha no painel do Supabase. A disponibilidade pode depender do plano. |

## Correções posteriores
- **2026-12-16, `comunicacoes_servico`:** `authenticated` tinha DELETE e TRUNCATE (privilégio padrão do Supabase) e a política `csp_gravar` (FOR ALL) deixava gestor e licenciador apagar e alterar comunicações das empresas. Saiu a política e ficaram só SELECT e INSERT (`20261220120000`). As outras tabelas com DELETE para `authenticated` têm política de exclusão explícita e intencional (licenças, trechos, vínculos, cadastro da empresa, documentos e acessos geridos pelo gestor).
- **2026-12-16, auditoria:** continua imutável, com uma única exceção, o expurgo das retenções de 5 anos: `apagar_pedidos_acesso_vencidos` apaga as cópias dos pedidos de acesso expurgados (`20261220130000`) e `apagar_comunicacoes_vencidas` as das comunicações de serviço e programações semanais vencidas (`20261221120000`). Nenhuma das duas tem EXECUTE para a API. O gatilho só deixa apagar com a marca local `cadex.expurgo_auditoria` igual à tabela da cópia e com o registro já apagado; alterar e truncar continuam proibidos.
- **2026-12-16, pedido de acesso:** `solicitar_acesso_empresa` deixou de ser executável por `anon` e `authenticated`. O formulário público chama a Edge Function `pedido-acesso`, que confere o captcha próprio (prova de trabalho com desafio assinado por HMAC, uso único em `captcha_desafios_usados`, tabela sem política e sem privilégio para a API) e só então chama a função com a chave de serviço. Nenhum dado de quem pede acesso vai a serviço de terceiros. Cada empresa tem no máximo 5 contas ativas no portal: o gatilho `empresa_usuarios_limite` recusa a sexta (inclusão, reativação ou troca de empresa) e o pedido é descartado quando contas ativas mais pedidos pendentes chegam a 5 (`20261220140000`).

## Como revisar de novo
1. Rodar o linter de segurança do Supabase (painel ou conector).
2. Para cada função `security definer` nova executável por `authenticated`, confirmar no
   corpo a checagem de papel; para cada uma executável por `anon`, conferir que só devolve
   dado público (sem contato pessoal).
3. Visão nova exposta à API: só SELECT, com `security_barrier` e filtro explícito.
