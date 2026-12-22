# Fase 3 — Programação semanal de serviços

Este documento registra como as empresas de telecom informam a programação de serviços da semana e depois confirmam o que foi feito.

> **Atualização de 22/12/2026:** o gestor tirou a programação semanal e o lote do portal. Todo serviço é registrado um a
> um, até no próprio dia, em "Serviços e emergências"; a confirmação de execução continua, para toda empresa, e o painel
> virou "Serviços das empresas", sem o envio da programação. As tabelas e funções abaixo ficaram no banco, com o
> histórico. Ver `docs/DECISOES.md`, "Portal sem programação semanal e sem lote".

## Decisões do responsável pelo produto (15/12/2026)
| Tema | Decisão |
| --- | --- |
| Modelo | Agenda periódica. A empresa envia a programação da semana e depois confirma a execução. |
| Quem participa | Só empresas de telecom, como hoje. |
| Período | Semanal, de segunda a domingo. O prazo é quinta-feira 23h59 (Brasília) da semana anterior. |
| Envio atrasado | É aceito e fica marcado "fora do prazo". |
| Item da programação | Cada item é a própria comunicação de serviço programado. Ela aparece no mapa público depois do envio. A comunicação avulsa continua possível e conta como "fora da programação". |
| Confirmação | Prazo de até 2 dias úteis depois do fim previsto. O item fica executado, cancelado ou adiado (com nova data). Item sem resposta vira pendência para a SECONSER (o perfil CISP também lê o painel). |
| Histórico | Guardado por 5 anos depois do fim do serviço. Antes eram 30 dias. **A Procuradoria precisa confirmar esse prazo.** |
| Acesso | A empresa pede o acesso. O CNPJ precisa estar inscrito e o e-mail precisa ser um dos e-mails do cadastro. O gestor aprova. Na aprovação, o gestor recebe uma senha provisória, exibida uma única vez, e a envia pelo e-mail institucional. A senha precisa ser trocada no primeiro acesso. |
| Acesso (revisto em 16/12/2026) | Cada empresa tem um só e-mail no cadastro, e o login não aceita e-mail repetido: a regra do e-mail exato daria uma conta por empresa, com senha compartilhada. Por isso vale o **mesmo domínio** do e-mail do cadastro, com várias contas por empresa, uma por pessoa; quando o cadastro usa webmail (Gmail, Hotmail e semelhantes), só o mesmo e-mail. A resposta do formulário é sempre a mesma. Só o gestor aprova. A senha provisória é imposta pelo banco, só para contas de empresa. |

## Regras no banco (entrega 1: `20261217120000_programacao_semanal`)
- **Programação (`programacoes_semanais`)**
  - Há uma programação por empresa e semana, sempre começando na segunda-feira.
  - A empresa grava só pelas funções. `abrir_programacao(semana)` aceita da semana atual até 4 semanas à frente e só para empresa de telecom. `enviar_programacao(id)` registra o envio.
  - No envio, o `comunicado_em` dos itens passa a ser o momento do envio.
  - Cada item pode ser registrado e enviado até o próprio dia do início (art. 17: antes de a equipe sair). O envio é recusado se algum item começou em dia anterior ao do envio. Até 18/12/2026 eram 24 horas de antecedência (`20261228120000`).
  - Uma programação vazia enviada declara que não haverá serviço na semana.
- **Rascunho**
  - Itens de programação não enviada não aparecem no mapa público.
  - A empresa pode removê-los com `remover_item_programacao`. A remoção fica na auditoria.
  - Depois do envio, a programação fica fechada. Um serviço novo da mesma semana vira comunicação avulsa.
- **Confirmação (`confirmar_execucao`)**
  - A situação só pode ser `executada`, `cancelada` ou `adiada`.
  - `executada` só vale depois do início. Cancelamento e adiamento exigem motivo.
  - O adiamento cria uma nova comunicação com a nova data (a partir de hoje) e o mesmo local ou caminho, ligada à original por `remarcada_de`.
  - A confirmação é definitiva. Nem o gestor a altera depois.
  - Só a empresa confirma os próprios serviços. Gestor, CISP e licenciador só leem (decisão de 16/12/2026, migração `20261219120000_confirmacao_so_empresa`, teste `76_confirmacao_so_empresa`): `confirmar_execucao` aceita apenas quem responde pela empresa, e o gatilho `csp_confirmacao_so_empresa` barra qualquer outra pessoa conectada que tente tirar o serviço de "prevista", inclusive por UPDATE direto. Manutenção sem usuário na requisição (SQL editor, chave de serviço) não é barrada.
  - Emergência já nasce `executada`.
- **Prazo de confirmação**
  - `confirmar_ate` é uma coluna calculada: `dia_util_mais(fim_previsto, 2)`.
  - Uma pendência é um serviço programado `prevista` com `confirmar_ate < hoje`.
  - **Limitação:** o cálculo conta de segunda a sexta, sem feriados, porque o CADEX não tem calendário oficial.
- **Mapa público**
  - Saem do mapa os rascunhos, os cancelados e os adiados. O adiado aparece pela nova comunicação.
  - Colunas e janela não mudam.
- **Consulta pública "Obras e serviços"** (decisão do gestor de 16/12/2026)
  - Obras e serviços ficam juntos, num mapa e numa lista (`/consulta/mapa`, `?vista=lista`). A legenda é o filtro: obra licenciada (em execução ou programada; encerrada), obra pública sem licença, serviço programado e emergência, cada um com contagem e uma definição prática. Camada vazia continua na legenda dizendo que não há nada.
  - Os serviços seguem a janela da view (programado: 15 dias antes até o dia seguinte ao fim; emergência: 24 horas do registro, desde 18/12/2026). O período de 12 meses a 5 anos vale só para as obras licenciadas.
  - As placas dos veículos saíram da view pública (`20261222120000_placas_fora_da_consulta`); o CISP e os servidores continuam vendo-as na área restrita.
  - `/consulta/servicos` leva à lista. Não há página própria por serviço: a comunicação é aviso da empresa, não licença.
- **Painel (`painel_programacao(semana)`)**
  - Só servidores, incluindo o CISP, podem usá-lo.
  - Para cada empresa de telecom ativa, mostra se tem acesso ao portal, se enviou, quando enviou, se foi no prazo, quantos itens tem e quantas confirmações estão vencidas.
- **Retenção (`apagar_comunicacoes_vencidas`, agendamento diário já existente)**
  - Apaga comunicações cujo fim foi há mais de 5 anos.
  - Apaga também programações dessa idade que ficaram sem itens.
  - Apaga as cópias delas na auditoria, inclusive a que o próprio apagamento grava (`20261221120000_expurgo_auditoria_comunicacoes`, teste `79`, decisão do gestor de 16/12/2026). Vale também para comunicação apagada antes por servidor: as cópias saem quando o fim registrado por último passa de 5 anos.

## Entregas
1. **Banco:** esta migração e o teste `74_programacao_semanal`.
2. **Portal** (`components/programacao`, só para empresas de telecom ativas):
   - Seção "Programação semanal": escolher a semana (a atual e as próximas quatro), incluir serviços um a um ou em lote, remover do rascunho e enviar. A programação vazia vira "Declarar semana sem serviços".
   - A programação só é criada no banco quando a empresa inclui o primeiro serviço ou envia. Apenas olhar a semana não registra nada.
   - Seção "Confirmação dos serviços": lista os serviços previstos, com o prazo e destaque para os vencidos. "Executado" só aparece depois do início. Cancelar e adiar pedem motivo, e o adiamento pede nova data.
   - "Serviços e emergências" (antes "Comunicações ao CISP") não mostra o rascunho e indica para cada comunicação se é da programação, fora dela ou a nova data de um adiamento, com a situação da execução.
   - O formulário de comunicação é um só (`FormComunicacao`), usado na comunicação avulsa e no item da programação.
3. **Painel da SECONSER e do CISP** (`/programacao`, menu "Programação" para gestor e CISP; o licenciador não tem a rota). Sem migração: usa `painel_programacao` e a leitura de `comunicacoes_servico` que a política `csp_ler` já dá a servidores.
   - Semana escolhida entre a próxima, a atual (padrão) e as quatro anteriores; o prazo da semana aparece ao lado.
   - Indicadores: empresas de telecom (e quantas têm acesso), enviaram no prazo, fora do prazo, não enviaram (com acesso e prazo vencido), serviços nas programações enviadas e confirmações vencidas de todas as semanas.
   - "Envio da programação": uma linha por empresa, a mais grave primeiro (não enviada, fora do prazo, em montagem, aguardando, no prazo, sem acesso). Itens de programação não enviada aparecem como "em rascunho".
   - "Confirmações vencidas": serviços programados `prevista` com `confirmar_ate` vencido, de qualquer semana, avulsos inclusive.
   - "Serviços da semana": comunicações com algum dia na semana, com origem (programação, fora dela, nova data, emergência) e execução, filtro por empresa. O painel nunca mostra rascunho, embora a RLS deixe o servidor lê-lo.
   - Só leitura: confirmar continua sendo da empresa. Abaixo de `md` as tabelas viram cartões pela mesma marcação.
   - As confirmações vencidas também entram em `/dashboard/pendencias` (só gestor), agrupadas por empresa, com a mais antiga primeiro, e somam no total de itens que pedem atenção.
4. **Pedido de acesso** (`20261218120000_solicitacoes_acesso`, teste `75_solicitacoes_acesso`):
   - Página pública `/empresa/acesso` (link na entrada do portal): CNPJ, nome, cargo e e-mail corporativo. `solicitar_acesso_empresa` (anon) só grava quando o CNPJ é de empresa ativa e o e-mail confere (`email_confere_cadastro`); qualquer outro caso é descartado em silêncio e a resposta é a mesma. Também descarta e-mail que já tem conta e repetição de pedido pendente.
   - Tela `/acessos` (menu "Acessos", só gestor): pedidos pendentes, com a conferência do e-mail, e histórico das decisões. Aprovar chama a Edge Function `admin-contas` (`aprovar_solicitacao`, exige `is_gestor`), que gera a senha provisória no servidor, cria a conta e grava vínculo e decisão com o token do gestor (`aprovar_solicitacao_acesso`). A senha aparece uma vez, com a mensagem pronta para o e-mail institucional. Recusar exige motivo.
   - Senha provisória: `senhas_provisorias` guarda um resumo do hash da senha em `auth.users`. Enquanto a senha for a mesma, `empresa_do_usuario()` devolve nulo e o banco não entrega dados da empresa; a tela pede a troca depois da verificação em duas etapas. Trocar a senha muda o hash e libera o acesso sem gatilho no schema `auth`. Acesso criado à mão pelo administrador e senha redefinida também ficam provisórios; contas de servidor nunca.
   - O portal ganhou "Minha conta", com a troca de senha.
   - Captcha e limite (`20261220140000_limite_acessos_e_captcha`, teste `78_limite_acessos_empresa`): o captcha é próprio, por prova de trabalho, sem serviço de terceiros (decisão do gestor de 16/12/2026, para não enviar dados de quem pede acesso a outra empresa). A Edge Function `pedido-acesso` emite um desafio assinado (HMAC com chave derivada da chave de serviço, válido por 10 minutos); o navegador acha, enquanto a pessoa preenche, um número cujo SHA-256 com o desafio começa com 18 bits zero (em média cerca de 1 s num computador e alguns segundos num celular); a função confere, gasta o desafio uma única vez (`consumir_desafio_captcha`, tabela `captcha_desafios_usados`) e só então chama `solicitar_acesso_empresa` com a chave de serviço, que não é mais executável pela API pública. Não depende de configuração nova. A prova de trabalho encarece o envio automatizado em massa, mas não barra um robô dedicado; as barreiras principais continuam sendo CNPJ ativo, domínio do e-mail, a resposta sempre igual e o limite por empresa. Cada empresa tem até 5 pessoas com acesso: o banco recusa a sexta conta ativa (gatilho `empresa_usuarios_limite`, que vale também para o administrador) e descarta o pedido quando contas ativas mais pedidos pendentes chegam a 5. Para liberar outra pessoa, o gestor desativa um acesso.
5. **Servidor não grava comunicação** (`20261220120000_comunicacoes_sem_gravacao_servidor`, decisão de 16/12/2026, "gestor não intervém"): saiu a política `csp_gravar`, que deixava gestor e licenciador inserir, alterar e apagar comunicações, e `authenticated` ficou só com SELECT e INSERT (INSERT só da empresa, por `csp_empresa_inserir`). O resto passa pelas funções da programação. Em produção nenhum servidor tinha usado esse caminho.

## Pendências jurídicas
- Pedidos de acesso: guarda de 5 anos decidida pelo gestor em 16/12/2026 (migração `20261220130000_guarda_pedidos_acesso`). O agendamento diário `cadex-apagar-pedidos-acesso` apaga o pedido 5 anos depois da decisão (ou do pedido, se nunca decidido) e as cópias dele na auditoria. Fica para a Procuradoria só confirmar o prazo.
- Prazo de guarda de 5 anos: confirmar com a Procuradoria.
- A emergência continua com o prazo de 72 horas do CADEX, que diverge do art. 20 da Resolução (24 horas depois da conclusão e protocolo CISP obrigatório; ver `docs/legislacao/README.md`). Esta fase não muda isso.
