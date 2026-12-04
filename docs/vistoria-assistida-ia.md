# Vistoria assistida por IA

Serve para **qualquer vistoria**: obra licenciada, obra sem licença, denúncia ou reclamação, fiscalização de rotina, pós-obra (garantia) ou outra. O fiscal da SECONSER (gestor, com verificação em duas etapas) abre **Vistorias** no menu (ou, para uma obra licenciada, a ficha da licença → **Vistoria assistida**), escolhe o tipo, informa o local, descreve o que viu e envia até 6 fotos (no celular, abre a câmera). A licença é opcional: quando vinculada, a IA compara com ela (serviços autorizados, trechos, período, situação); sem licença, avalia pelo tipo, local e boas práticas. A IA aponta inconsistências com a evidência (foto ou trecho da descrição) e ordena as ações por prioridade: imediata, alta, média, baixa.

O relatório é **apoio à decisão**: não é ato oficial, não altera a licença e não é visto por empresas nem pelo público.

## Peças
- `supabase/migrations/20261150120000_vistoria_ia.sql`: tabela `vistorias_ia` (só gestor lê/cria; navegador não altera relatório) e bucket privado `vistorias`.
- `supabase/functions/vistoria-ia`: confere o gestor com o token de quem chamou, envia descrição + fotos + dados da licença à OpenAI (Chat Completions API, saída estruturada) e grava o relatório.
- Telas `/vistorias` (qualquer tipo, sem licença; `pages/VistoriasPage`) e `/obras/:id/vistoria` (vinculada à licença; `pages/VistoriaIaPage`), com `components/vistoria/`. Fotos sem licença ficam em `vistorias/avulsas/`.
- Testes: `supabase/tests/63_vistoria_ia.sql` e `src/lib/vistoriaIa.test.ts`.

## Ativação
1. Aplicar a migração.
2. Segredos da função: `OPENAI_API_KEY` (chave da Prefeitura) e, opcional, `OPENAI_MODEL` (padrão `gpt-4o-mini`, com visão). `ORIGENS_PERMITIDAS` igual à da `admin-contas`.
3. `supabase functions deploy vistoria-ia`.

Sem a chave, a vistoria é registrada e marcada como "não concluída" com o motivo. As fotos são enviadas ao provedor de IA; avaliar com a Prefeitura a adequação à LGPD (evitar rostos e placas de veículos).

## GPS, edição e PDF
- GPS depende de HTTPS e da permissão do dispositivo; captura coordenadas e precisão, sem conversão automática para endereço. O endereço pode ser informado manualmente.
- Empresa (cadastrada ou nome livre), processo SEI/protocolo, gravidade (rotina, atenção, emergência) e parecer do fiscal.
- Editar permite corrigir dados e acrescentar fotos, mantendo o limite total de 6. Alterar evidências invalida o diagnóstico anterior; o botão Reexecutar IA solicita nova análise. Parecer humano não invalida o diagnóstico.
- Exportar PDF gera o Relatório de Vistoria de Campo (RVC) no modelo da SECONSER: logo Prefeitura | SECONSER, quadro com Relatório nº (sequencial do banco), data, dia da semana, processo, demanda, local, demandante, responsável técnico, prazos e coordenadas; grade de 6 fotos por folha, cada uma recortada para preencher a célula; página de DESPACHO (parecer do fiscal) com data por extenso e assinatura (nome, cargo, matrícula); análise da IA como anexo, apenas quando concluída. Rodapé institucional em todas as folhas.
- O responsável técnico é pré-preenchido com o da última vistoria do mesmo fiscal. Editar a identificação do RVC não invalida o diagnóstico da IA.
- Migração: `supabase/migrations/20261204000000_vistoria_rvc.sql` (aplicar antes do novo frontend).
- Aplicar `20261203220000_vistoria_campos_edicao.sql` **antes de publicar o novo frontend**. O workflow existente publica funções, não migrações. A migração é entregue no PR, não aplicada automaticamente à produção.
- Trocar o endpoint não resolve falta de créditos. `insufficient_quota` é distinguido de limitação temporária. A validação com chave e sessão reais de produção depende de uma vistoria de teste após a publicação.

## Fotos: ordem e legenda

- O fiscal escolhe **Tirar foto** (abre a câmera traseira) ou **Escolher da galeria** (várias de uma vez).
- As fotos novas são convertidas para JPEG no navegador (máx. 2048 px), o que também aceita HEIC do iPhone quando o navegador o abre.
- Setas ↑/↓ reordenam; ✕ remove. A ordem é a da grade do PDF e a legenda (até 120 caracteres) sai abaixo de cada foto como "Foto N – legenda".
- Coluna `legendas text[]`, na mesma ordem de `fotos`. Mudar só legendas não apaga o diagnóstico da IA; reordenar fotos apaga (a numeração citada pela IA muda).
- A câmera depende de `Permissions-Policy: camera=(self)` em `vercel.json`. Com `camera=()` o navegador bloqueia a câmera (tela preta) e também o leitor de QR Code.

## Rascunho de despacho (IA)

- No formulário, o fiscal preenche **Constatações** e **Evidências** e clica em **Gerar rascunho do despacho**.
- A função `despacho-ia` (gestor apenas, mesma `OPENAI_API_KEY`) devolve um texto formal sem título, data nem assinatura (o PDF já os coloca). Nada é gravado: o texto vai para o campo do despacho para revisão.

## Exclusão

- **Excluir relatório** (com confirmação) apaga a vistoria e as fotos do bucket. Só gestores (política `vistorias_ia_gestor_exclui`).

## Antes de publicar

Aplicar `supabase/migrations/20261204010000_vistoria_legendas_exclusao.sql`. A função `despacho-ia` é publicada pelo workflow ao entrar na `main`.
