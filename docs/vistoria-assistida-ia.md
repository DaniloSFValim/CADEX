# Vistoria assistida por IA

O fiscal da SECONSER (gestor, com verificação em duas etapas) abre a ficha da licença → **Vistoria assistida**, descreve o que viu e envia até 6 fotos (no celular, abre a câmera). A IA compara com a licença (serviços autorizados, trechos, período, situação), aponta inconsistências com a evidência (foto ou trecho da descrição) e ordena as ações por prioridade: imediata, alta, média, baixa.

O relatório é **apoio à decisão**: não é ato oficial, não altera a licença e não é visto por empresas nem pelo público.

## Peças
- `supabase/migrations/20261150120000_vistoria_ia.sql`: tabela `vistorias_ia` (só gestor lê/cria; navegador não altera relatório) e bucket privado `vistorias`.
- `supabase/functions/vistoria-ia`: confere o gestor com o token de quem chamou, envia descrição + fotos + dados da licença à OpenAI (Responses API, saída estruturada) e grava o relatório.
- Tela `/obras/:id/vistoria` (`pages/VistoriaIaPage`, `components/vistoria/`).
- Testes: `supabase/tests/63_vistoria_ia.sql` e `src/lib/vistoriaIa.test.ts`.

## Ativação
1. Aplicar a migração.
2. Segredos da função: `OPENAI_API_KEY` (chave da Prefeitura) e, opcional, `OPENAI_MODEL` (padrão `gpt-4.1-mini`, com visão). `ORIGENS_PERMITIDAS` igual à da `admin-contas`.
3. `supabase functions deploy vistoria-ia`.

Sem a chave, a vistoria é registrada e marcada como "não concluída" com o motivo. As fotos são enviadas ao provedor de IA; avaliar com a Prefeitura a adequação à LGPD (evitar rostos e placas de veículos).
