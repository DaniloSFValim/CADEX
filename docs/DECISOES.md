# Decisões administrativas

Registro das decisões que orientam o sistema e das que ainda estão em aberto.
Atualize ao decidir; o código cita este arquivo onde a regra depende dele.

## Em aberto

### Quem analisa e decide as licenças de obra
Pendente (registrado em 01/10/2026). Até a definição, só o perfil **gestor**
registra e altera licenças; o **CISP** apenas consulta. Se for criado um perfil
próprio (ex.: analista de licenciamento), as políticas de `licencas` e
`licenca_trechos` passam a aceitá-lo.

## Decididas

### Plano de evolução integral (30/11/2026)
- **Validade da inscrição: 12 meses.** Confirma o README e a tela de Administração.
  A menção a 24 meses em documentos de trabalho fica descartada.
- **Escopo: obras públicas entram.** A proibição de "gestão genérica de obras" vale
  para o que fica fora do cadastro de intervenções em via pública.
- **Testes não são removidos nem reduzidos.** Se uma alteração quebra teste existente,
  corrige-se o código, não o teste.
- **Mapa público: só o topográfico.** A base é a mesma do SIGEO (ArcGIS World_Topo_Map).
  Não se usa o OpenStreetMap raster em produção: a política de uso dos tiles da OSM não
  permite tráfego de site público. A opção "Ruas" foi retirada.
- **Exclusões de comunicações e de intervenções sem licença são auditadas** (gatilho
  `zz_auditoria_exclusao`). A regra de quem pode excluir não mudou.

### Painel administrativo (13/10/2026)
- A gestão de contas já existia (`admin_*` e a Edge Function `admin-contas`) e foi
  **aproveitada**: nenhuma conta, senha ou perfil foi recriado. Ela passou a ser
  a aba "Contas e acessos" da Administração (`/admin`); `/contas` redireciona.
- **Desativar em vez de apagar**: `servidores.ativo`. Desativado, o servidor não
  passa em `is_servidor`, `is_gestor`, `is_licenciador` nem `is_administrador`,
  então o banco recusa tudo mesmo com a sessão aberta. A tela passa a tratá-lo
  como sem acesso. A remoção do acesso (`admin_remover_acesso`) segue no banco,
  mas a tela só desativa e reativa.
- **Último administrador ativo protegido** por gatilho em `servidores`, valendo
  para qualquer caminho (função, atualização direta, exclusão da conta de
  login) e serializado por bloqueio consultivo. Verificado com duas sessões
  concorrentes: sem o bloqueio, dois administradores se rebaixam ao mesmo tempo
  e sobram 0; com ele, a segunda mudança espera e é recusada.
- **Empresa desativável** (`empresas.ativa`), só pelo administrador (o banco
  recusa os demais). A empresa desativada não pode ser escolhida em licença nova
  nem passar a ocupar um papel em licença existente; o que já existe não muda.
  A consulta pública não foi alterada.
- **Auditoria imutável e do administrador**: gatilhos recusam alterar, apagar e
  esvaziar `auditoria`, até com acesso direto ao banco. Para uma retenção legal,
  só desligando o gatilho de propósito. A leitura passou de "qualquer gestor"
  para "administrador" (com o código do aplicativo): os valores incluem dados dos
  documentos e CPFs, e nenhuma outra tela lê a tabela.
- **Configurações**: mostram o que existe (perfis com a contagem de contas
  ativas, órgãos públicos, prazos da Resolução). Prazos, categorias de empresa,
  setores e tipos de obra **não são editáveis**: são regras do modelo e do
  banco; um campo de tela que o banco recusasse seria enganoso. Mudá-los exige
  uma migração versionada.
- Eventos de acesso: a tela mostra o último acesso de cada conta e as mudanças
  administrativas (auditoria de `servidores`). O registro de logins do Supabase
  Auth não foi integrado.
- Reversão da migração `20261013130000`: remover os gatilhos e funções novas,
  as colunas `servidores.ativo` e `empresas.ativa`, e reaplicar as quatro
  funções `is_*` sem `and ativo`. Nada existente é alterado: as colunas nascem
  verdadeiras.

### Painel gerencial (13/10/2026)
- Visão geral das licenças em `/dashboard` (gestor e CISP); as pendências de ação
  do gestor ficaram em `/dashboard/pendencias`. Tudo sai do mesmo conjunto
  filtrado, lido do banco.
- O CADEX não registra a data efetiva de início da obra, só o período previsto e
  a conclusão. Por isso nada é dado como começado ou terminado só porque uma data
  passou: "em execução" é deferida, sem conclusão, com o período previsto em curso.

### Licenças: sem "Indeferida", período da obra e papéis (13/10/2026)
- A situação **"Indeferida"** deixou de ser registrável. O banco recusa a entrada
  nova (INSERT ou mudança para "indeferida"); licença que já esteja indeferida
  permanece no histórico e continua editável sem trocar de situação. Na
  produção não havia nenhuma licença na data desta decisão.
- As duas datas do período da intervenção são **"Início da obra ou serviço"** e
  **"Fim da obra ou serviço"** (colunas `inicio_previsto` e `fim_previsto`, sem
  coluna nova). O fim não pode ser anterior ao início.
- **Contratante e executora podem ser a mesma empresa cadastrada**
  (`contratante_id = executora_id`): a titular (operadora, concessionária,
  construtora) executando a própria obra. A terceirizada continua exigindo
  contratante e não contrata a si mesma; a titular continua sem contratante
  diferente de si fora da drenagem e do registro histórico.
- Reversão: reaplicar `licencas_antes_de_gravar()` de
  `20261010120000_recomposicao_e_conflitos.sql`. Nenhum dado é alterado.

### Licenças de obra (01/10/2026)
- O CADEX **registra** licenças; o pedido tramita e é decidido no **SEI**.
- Nº do processo em **texto livre** (01/10/2026): o SEI usa
  `NIT-050120/000000/2026` (setor, número do SEI, ano), mas as licenças até
  2025/início de 2026 seguem outra numeração.
- Nº da licença: numeração própria da SECONSER, **digitada** no deferimento
  (o sistema não gera a sequência).
- Documentos (planta, cronograma, ART, As Built) ficam **só no SEI**; o CADEX
  guarda o nº do processo e, no As Built, o nº do documento SEI.
- ~~Deferir exige executora e subcontratada **APTAS** no CADEX (arts. 4º e 8º,
  § 2º): o banco bloqueia.~~ Flexibilizado em 07/10/2026 (o banco deixou de
  exigir) e, em 16/12/2026, também no formulário: a licença pode ser registrada
  com executora sem inscrição APTA, por decisão discricionária da Administração.
  O formulário mostra a situação da empresa na lista e, sob a Resolução, avisa
  que o art. 8º, § 2º impede a inapta de requerer licença e que a decisão deve
  constar motivada no SEI; a obra aberta com executora não APTA segue nas
  pendências. Empresa com cadastro **desativado** continua fora (o banco recusa).
- Serviços de manutenção rotineira (art. 15) ficam para depois, quando houver
  acesso das empresas ao sistema.
- Ainda não há contas de empresa: só servidores usam o sistema nesta etapa.

### Licenças anteriores à Resolução (01/10/2026)
- A SECONSER cadastra, **uma a uma**, as licenças emitidas nos últimos 5 anos
  ("emitiu licença, cadastramos").
- Licença com decisão **anterior a 09/09/2026** é registro histórico (calculado
  pela data da decisão, não marcado à mão): não exige empresa APTA, vínculo da
  subcontratada nem ART; executora e contratante podem ser só razão social e
  CNPJ, sem entrar no cadastro nem na consulta pública de empresas.
- Número, cronograma, trechos com coordenadas e data da decisão continuam
  obrigatórios.

### Mapa público de obras (01/10/2026)
- Mostra **todas** as licenças cadastradas; base de mapa **gratuita**.
- Abre com todas as licenças e um resumo por situação; a lista é uma tabela (licença, local, executora, período, situação). O filtro de vigentes e as que vão começar continua disponível, e o que ele esconde é avisado. (Antes abria só nas vigentes, o que deixava a página vazia quando não havia licença vigente.)
- Base do mapa: recorte de Niterói do OpenStreetMap (Protomaps), gerado pela
  automação "Base do mapa" e servido pelo próprio site (`public/mapa`), sem
  serviço de terceiros. Se o arquivo faltar, o mapa usa os blocos públicos do
  OpenStreetMap, que não têm garantia de disponibilidade.
- Fica na consulta pública, aba "Obras licenciadas" (`/consulta/obras`).

### Outros setores: gás, saneamento, drenagem e construção (01/10/2026)
- A Resolução nº 001/2026 vale **só para telecom**. Nos outros setores a
  licença não exige empresa APTA, ART nem vínculo da subcontratada; os
  documentos da inscrição ficam como registro (opção "b" da SECONSER).
- Tipos de empresa: **operadora** (telecom), **concessionária** (um setor:
  gás = Naturgy, saneamento = Águas de Niterói), **construtora** (pessoa
  jurídica que constrói imóveis, com licença de obra da Prefeitura) e
  **terceirizada** (um ou mais setores: telecom, gás, saneamento, drenagem).
- Códigos CADEX: OPE (operadora), GAS e SAN (concessionárias), CON
  (construtora), TER (terceirizada). Tipo, CNPJ, código e o setor da
  concessionária não mudam depois do cadastro.
- Documentos (O = obrigatório, Q = quando aplicável):
  - todos os perfis: cartão CNPJ, contrato social, documentos dos sócios,
    certidões negativas federal, estadual e municipal, registro do RT e
    ART/RRT de cargo (O);
  - operadora e concessionárias: declaração de regularidade no órgão
    regulador (O; Anatel ou AGENERSA) e mapa da infraestrutura (Q);
  - operadora: contrato de compartilhamento e comprovante de adimplência (Q);
  - terceirizadas não entregam a declaração do regulador: ela é da
    concessionária.
  - CRF/FGTS, CNDT e relação de equipamentos e pessoal deixam de ser
    exigidos de todos.
- "Contratada por" só é obrigatório para terceirizada de telecom. Quem contrata
  terceirizadas: operadora, concessionária ou construtora.
- Drenagem: ligação de imóvel particular à rede pública, executada por
  terceirizada ou pela própria construtora. Exige o endereço do imóvel, o
  processo de licenciamento da obra no Urbanismo e o contratante (construtora
  cadastrada ou dono do imóvel com CPF ou CNPJ), salvo quando a própria
  construtora executa. Nome de pessoa física não aparece nas páginas públicas.
- Novos tipos de obra: ligação predial, galeria de drenagem, boca de lobo e
  recomposição de pavimento.
- Mapa e consulta pública ganham filtro por setor.

### Encerramento automático da sessão (01/10/2026)
- Sem uso por **30 minutos**, a sessão encerra (aviso com contagem no último
  minuto, "Continuar conectado"); **12 horas** depois do login com senha, pede
  login de novo mesmo em uso. Vale para todas as abas do navegador.
- "Sair" encerra só este navegador; "Sair de todos os dispositivos" (Minha
  conta) encerra a sessão em todos os computadores e celulares.
- A proteção roda no navegador (computador esquecido aberto). Limite de sessão
  no servidor depende das configurações do Supabase (Authentication → Sessions).

### Exportação em PDF e planilha (03/10/2026)
- Empresas, licenças de obra e o cruzamento Anatel × CADEX saem em **PDF**
  (para anexar ao SEI) ou em planilha, com o mesmo conteúdo.
- Empresas: filtros por tipo e situação, colunas à escolha e agrupamento por
  tipo, setor, situação ou contratante (terceirizada aparece sob cada
  contratante). Licenças: sai a lista da tela (busca e filtros aplicados),
  com colunas à escolha e agrupamento por setor, situação, executora,
  contratante, bairro ou ano da decisão.
- O PDF traz cabeçalho da Prefeitura/SECONSER, filtros, total, data e hora da
  emissão, quem emitiu e "Página X de Y". Contratante pessoa física (dono de
  imóvel na drenagem) sai como "Particular".

### Titular que executa a própria obra: marca no cadastro (14/10/2026)
- O cadastro da empresa (operadora, concessionária, construtora) ganhou a opção
  "Esta empresa também executa obras ou serviços por conta própria"
  (`empresas.executa_obras`, padrão desmarcado). Terceirizada não usa: o banco recusa.
- Só com a marca a licença aceita a mesma empresa como contratante e executora ("A
  própria contratante executará a obra ou serviço"). Sem ela, a caixa fica
  desabilitada com o motivo e um atalho para o cadastro; o banco também recusa.
- A regra vale para a licença nova ou para a que troca de contratante/executora.
  Licença já registrada continua editável mesmo que a marca seja tirada depois; a
  Administração → Licenças aponta esse caso para revisão.
- Na migração, empresa que já constava como contratante e executora de alguma
  licença foi marcada, para o cadastro refletir o que já estava registrado.

### Tipo e origem da intervenção; obra pública; correção do mapa (15/10/2026)
- Todo registro tem **tipo de intervenção** (obra ou serviço, obrigatório no formulário) e **origem**
  (concessionária ou prestadora; Prefeitura ou órgão municipal; autarquia municipal; órgão estadual ou federal).
  As licenças existentes ficaram como "obra" e "concessionária" (ou pela esfera do órgão, se já tinham órgão).
  A quarta origem existe porque órgão estadual ou federal já podia contratar; sem ela essas licenças ficariam sem categoria.
- Origem pública exige o **órgão certo** (cadastro de Órgãos públicos, agora com "natureza": administração direta ou
  autarquia); concessionária não aceita órgão. O banco confere; a tela só oferece as combinações válidas.
- Obra pública: contratante = órgão ou autarquia, executora = empresa (empreiteira) do cadastro. **Não existe** "a própria
  Prefeitura executa": a executora é sempre uma empresa. Se esse caso aparecer, é regra nova a decidir.
- Dados do contrato (nº do contrato, processo administrativo, ordem de serviço, objeto) são opcionais e **não vão à consulta
  pública**. Os órgãos e autarquias não foram cadastrados por mim: são dados da Prefeitura (Órgãos públicos).
- **Mapa.** Causa confirmada de um defeito: licença cancelada sem data de decisão (o banco permite) derrubava a página
  inteira (`decisao_data.slice` em nulo). Corrigido, com teste que reproduz. Também: o que o filtro inicial esconde
  agora é avisado ("N fora dos filtros", "Mostrar tudo"); obra sem localização é marcada na lista; coordenada inválida
  não é desenhada nem inventada; o balão mostra tipo, descrição, contratante, executora, período e situação.

### Exclusão de licenças: lixeira e exclusão definitiva (15/10/2026)
- Só o administrador exclui, em duas etapas: **Excluir** (vai para a lixeira, com motivo, quem e quando) e, dali,
  **Restaurar** ou **Apagar de vez**. Não se apaga definitivamente o que não passou pela lixeira.
- Na lixeira a licença sai das listas, do painel, dos gráficos, do mapa, dos dados abertos, da consulta pública e da
  checagem de conflito de obras. Gestor e licenciador deixam de enxergá-la e de editá-la (RLS); o banco recusa marcar,
  restaurar ou apagar por fora das funções do administrador (gatilho), então a regra não depende da tela.
- Empresas, órgãos e demais cadastros nunca são apagados com a licença. Os trechos acompanham a licença na exclusão definitiva.
  A licença não tem documentos nem arquivos próprios. A auditoria guarda cada passo, inclusive o estado completo antes da exclusão definitiva.
- O nº da licença é único só entre as licenças fora da lixeira: quem lançou por engano pode lançar de novo o mesmo número.
  Restaurar é recusado se outra licença ativa já usa o número. O nº do processo SEI **não** é único: um processo pode originar
  mais de uma licença (números distintos).
- Registro na lixeira não passa pelas validações de gravação (o lançado errado pode estar incompleto).
- Passo destrutivo da migração: a troca das duas restrições únicas por índices parciais (`DROP CONSTRAINT`), que não perde dado.

### Exclusão de usuário (15/10/2026)
- Só administrador, em "Contas e acessos" (conta com acesso, desativada ou sem acesso): mostra quem é, avisa das consequências,
  conta os registros ligados à conta e exige digitar o e-mail para confirmar.
- Duas metades, nesta ordem: o banco (`admin_excluir_conta`) confere as proteções, guarda a identificação em
  `usuarios_excluidos`, registra na auditoria e **remove o acesso**; depois a função de borda `admin-contas` (ação `excluir`)
  apaga a conta de login. Se a segunda falhar, a conta fica sem acesso (aparece em "Sem acesso") e a exclusão pode ser repetida.
- Ninguém exclui a própria conta; o último administrador ativo não é excluído (a segunda proteção é o gatilho de `servidores`).
- A autoria do histórico fica: a auditoria guarda o id e o **nome no momento** da ação, sem chave estrangeira. Os únicos campos que
  perdem o vínculo são `documentos.enviado_por` e `historico_situacao.por` (a chave estrangeira os zera ao apagar a conta);
  a tela informa quantos são antes de confirmar. Desativar continua disponível para quem só quer barrar o acesso e manter o cadastro.
- A função de borda precisa ser **implantada** junto com a migração (`supabase functions deploy admin-contas`); sem isso o botão
  responde com erro, sem excluir nada.

### Mapa de obras: carta de trabalho (14/10/2026)
- O mapa ocupa a largura toda. Clicar numa obra abre a ficha sobre o mapa (no celular, na parte de baixo); o balão antigo saiu.
- Faixa do tempo do ano corrente: uma linha por obra, barra na cor da situação, cortada nas bordas do ano, com a linha de hoje. Mostra até 30 obras; o resto fica na lista, com aviso.
- Cores de situação mantidas (iguais ao restante do sistema). Situação também aparece em texto, não só na cor.
- A faixa usa os mesmos filtros da lista. Sem obra com período no ano, a faixa diz isso.
- Limites: as barras não trazem rótulo visível (o nome aparece na ficha e na lista); a renderização do mapa (canvas) não é coberta por teste automatizado.

### Obras e serviços sem licença (14/10/2026)
- Acréscimo ao fluxo de obras licenciadas, que não muda: tabela própria `intervencoes_sem_licenca`, sem alterar `licencas` nem `obras_publicas`.
- Não aparece como licenciada no mapa público nem nos dados abertos, e não entra nas contagens das licenças.
- Campos obrigatórios: setor, tipo (obra ou serviço), órgão contratante, executora, local (coordenadas dentro de Niterói) e escopo.
  Período e processo SEI são opcionais.
- Executora em três modos: o próprio órgão; empresa cadastrada (deve atuar no setor); empresa fora do cadastro (razão social e CNPJ de 14 dígitos).
- Situação própria (em execução, concluída, cancelada). Regularização posterior pelo vínculo `licenca_id`.
- Pendente de decisão da SECONSER: a base legal da dispensa de licença quando a obra é própria da Prefeitura. Não há presunção no sistema.
- Sem exclusão nesta entrega (decidir se haverá lixeira).
- Migração `20261019120000` aplicada em produção (14/10/2026), antes do merge.

### Relatório de obras e serviços executados por empresa (16/12/2026)
- Emitido por servidor na ficha da empresa (`/empresas/:id`, botão "Emitir relatório"), em PDF ou planilha. É informativo,
  como as relações em tabela: sem registro de emissão nem conferência de arquivo.
- Período livre (de/até), padrão dos últimos 12 meses, no máximo 5 anos (a guarda das comunicações).
- Só entra o comprovado no CADEX: obra licenciada com conclusão registrada no período ou, sem ela, licença cujo prazo terminou
  no período (a linha diz "fim do prazo"), com a empresa como executora ou subcontratada, licença cancelada fora; serviço
  programado com execução confirmada pela empresa (rascunho nunca é confirmado); emergência registrada (já nasce executada).
- Sem placas nem responsável, embora o servidor os veja: o relatório pode sair do órgão.
- Fora desta entrega: obras e serviços sem licença (`intervencoes_sem_licenca`) executados pela empresa.

### Numeração automática das licenças a partir de 01/01/2027 (16/12/2026)
- De 01/01/2027 (Brasília) em diante o CADEX gera o número da licença, no padrão 000/AAAA, ao gravar a licença deferida
  sem número (na criação ou na deferição). A sequência é de cada ano, começa depois do maior número já gravado no ano
  (inclusive na lixeira) e nunca reaproveita número (`licencas_numeracao`, gatilho `licencas_a_numerar`).
- Número com ano de 2027 em diante nunca é digitado (o banco recusa já em 2026), e o número gerado não muda nem some.
- Número de 2026 ou anterior continua aceito, digitado, porque licenças emitidas antes do CADEX ainda precisam ser
  registradas. Risco residual: em 2027 alguém pode digitar um número "de 2026" para uma licença nova; o banco não tem
  como distinguir. A marca "emitida no sistema anterior" é posta depois de gravar, então não serve de trava.
- A sequência de 2027 começa em 001/2027: não há número de 2027 gravado, e o gestor confirmou em 16/12/2026.
- Migração `20261224120000`, aplicada em produção em 16/12/2026, antes do merge.

### Ficha interna da empresa em PDF no padrão (16/12/2026)
- `/empresas/:id/ficha` deixa de usar a impressão do navegador: o arquivo é um PDF no padrão dos documentos do CADEX
  (brasão, órgão, faixa, campos e tabelas com borda em Public Sans; continua em outras folhas com brasão e órgão no topo,
  e "Página X de Y"). A tela mostra o mesmo conteúdo (`montarFicha`) e, se impressa, sai só um aviso apontando o PDF.
- É uso interno, com dados pessoais (CPF de responsáveis técnicos, contatos): o rodapé diz "não divulgar" e "não é
  certidão nem ato oficial". Sem registro de emissão nem conferência de arquivo; o rodapé traz quem gerou e quando.
- O logo da empresa sai do documento: só o brasão oficial.
- Situação dos documentos só para quem edita, como antes.

### Senha e duas etapas das contas de empresa (16/12/2026)
- O administrador redefine a senha e zera a verificação em duas etapas de um acesso de empresa no próprio cartão
  "Acessos de empresas" (`/admin`), como já fazia com servidores. A função `admin-contas` já aceitava as duas ações
  para qualquer conta e marca a senha como provisória; faltava só o botão.
- A senha provisória é gerada pelo CADEX e fica na tela até o administrador fechar o aviso (antes, na criação do acesso,
  sumia com o aviso flutuante em 8 segundos). A empresa troca a senha no próximo acesso, antes de ver o portal.

### Serviço programado não é comunicação ao CISP (16/12/2026)
- O gestor apontou que o portal chamava tudo de "Comunicações ao CISP". Pela Resolução Conjunta nº 001/2026, art. 9º:
  a manutenção rotineira é **autodeclaração prévia** no CADEX, antes de a equipe sair (art. 17), e não passa pelo CISP;
  a emergência segue o **acionamento do CISP** pelo 153 ao sair para o atendimento (art. 19), e o registro no CADEX vem
  depois, com o protocolo do CISP (art. 20): é pró-forma e não substitui a ligação.
- O serviço programado pode ser registrado em lote ou um por um (programação semanal, para telecom, e fora dela).
  A emergência é registrada uma a uma: o lote não oferece mais emergência.
- O portal passa a ter a seção "Serviços e emergências", com um botão para cada coisa; a programação, a confirmação e a
  consulta pública deixam de dizer que o serviço programado é comunicado ao CISP.
- O protocolo do CISP passa a ser obrigatório no formulário da emergência (no banco também, desde a entrada seguinte).
- Sem mudança: o prazo de 72 horas do CADEX para registrar a emergência, que diverge das 24 horas após a conclusão do
  art. 20 (mantido por decisão do gestor, ver "Prazo da emergência" abaixo), e a leitura do perfil CISP no painel da
  programação.

### Protocolo do CISP exigido pelo banco (16/12/2026)
- O gestor pediu que a regra do protocolo saísse só da tela e fosse ao banco. Migração `20261225120000`: o trigger
  `csp_antes_de_gravar` recusa a emergência sem protocolo do CISP (em branco vale como ausente), com a mesma mensagem
  da tela, e o CHECK `csp_emergencia_tem_protocolo` impede apagá-lo depois. O serviço programado segue sem protocolo.
- A produção não tinha nenhuma comunicação gravada nesta data, então o CHECK foi validado de imediato, sem exceção para
  registros antigos.

### Prazo da emergência: 72 horas a partir do fato (16/12/2026)
- O gestor decidiu manter o prazo do CADEX: a emergência é registrada em até **72 horas a partir do fato**
  (`ocorrido_em`), sem campo de conclusão. Motivo: menor custo; a regra já está em uso no portal.
- Divergência conhecida e aceita: o art. 20 da Resolução Conjunta nº 001/2026 manda registrar em até **24 horas após
  a conclusão**. Por contar de outro marco, o CADEX aceita registros que a Resolução considera atrasados (atendimento
  curto registrado entre 24 e 72 horas depois) e recusa registros que ela admite (atendimento de mais de 72 horas
  registrado logo após a conclusão). O CADEX não afere o cumprimento do art. 20 e não deve ser citado como prova dele.
- Alternativa considerada e não adotada agora: gravar data e hora da conclusão e marcar como "fora do prazo do art. 20"
  o registro feito mais de 24 horas depois, sem recusá-lo. Reabrir se a SECONSER precisar aferir o prazo legal ou se a
  Resolução mudar.

### Acesso das empresas no cabeçalho público (17/12/2026)
- A página de pedido de acesso (`/empresa/acesso`) só era alcançada pela entrada do portal (`/empresa/entrar`), e
  nenhuma página pública levava a ela: a empresa dependia de receber o endereço.
- Primeiro se testou uma faixa "Portal das empresas" na página inicial, entre a apresentação e o mapa. O gestor achou
  a página misturada e pediu a entrada ao lado de "Área restrita".
- O cabeçalho público passa a ter "Acesso empresas", com contorno (a área restrita segue cheia), levando à entrada do
  portal, onde está o link do pedido. No celular vira ícone, como o cadeado, com o nome para leitor de tela. Cada
  entrada some na própria tela de login.

### Rodapé institucional, "Obra da Prefeitura" e volta ao mapa no celular (17/12/2026)
- **Rodapé:** só institucional. Mostra o sistema (CADEX Niterói, Cadastro de Executores), a Prefeitura de Niterói e
  a SECONSER, a base legal (Resolução Conjunta SECONSER/SEOP nº 001/2026) e o aviso de que consultas e extratos não
  substituem documento oficial assinado. Saem do site o crédito pessoal, o ORCID, a licença, o DOI e o aviso de que o
  sistema é independente; o crédito continua no README, no `CITATION.cff` e no Zenodo. O gestor escolheu esta opção
  sabendo que ela contraria o `docs/PADROES.md` §5, que foi ajustado como exceção do CADEX.
- **"Obra pública sem licença" vira "Obra da Prefeitura"** em todo o público (legenda, mapa, lista, "Agora na cidade" e
  resumo da página inicial). Em 17/12/2026 as duas obras desse tipo em produção eram da ION (municipal). Se for
  registrada obra de órgão estadual ou federal, o nome fica errado e precisa ser revisto.
- **Celular, mapa em tela cheia:** a legenda fica abaixo do mapa. Quem filtrava não tinha como voltar, porque o botão
  "Mapa" já estava ativo. Agora um botão "Ver no mapa" acompanha a legenda e o próprio "Mapa" leva de volta ao mapa.


### Serviços nas vias como mapa principal, obras como segundo mapa (17/12/2026)
- O gestor lembrou que o CADEX nasceu para controlar os serviços nas vias públicas: a concessionária só pode executar
  estando inscrita e com o serviço comunicado antes ao Município. O mapa único de 16/12, que abria no histórico de
  obras, não respondia à pergunta de quem fiscaliza: "esta equipe está inscrita e comunicou o serviço, aqui, hoje?".
- A consulta passa a ter dois mapas, trocados por um botão no topo e com endereço próprio (`?mapa=servicos|obras`):
  - **Serviços nas vias** (padrão): serviços programados e emergências, e junto as obras licenciadas em execução ou
    programadas e as obras da Prefeitura, para a fiscalização conferir qualquer equipe num mapa só (o gestor
    confirmou que as obras em andamento aparecem nele). Não tem período nem as encerradas.
  - **Obras**: obras licenciadas ativas e encerradas, com o período (12, 24, 36 meses, 5 anos), as obras da
    Prefeitura, o download dos dados abertos e as camadas de redes (gás, água, esgoto etc.), que o gestor pediu só
    neste mapa.
- Links antigos continuam: `?obra=`, `?periodo=` e `?categoria=` de obras abrem o mapa de obras; `?categoria=` de
  serviço abre o de serviços.
- O mapa de serviços avisa: "Não encontrou a equipe no mapa? A manutenção programada precisa estar no CADEX antes de a
  equipe sair. A emergência é comunicada primeiro ao CISP (153) e pode entrar no CADEX até 72 horas depois do fato."
  Sem isso, a ausência de uma emergência no mapa seria lida como falta de comunicação.
- A página inicial e o mapa-resumo seguem a mesma ordem: o mapa-resumo abre em "Serviços nas vias", mostrando sempre a
  contagem dos serviços de hoje (zero também), e a aba do cabeçalho passa a se chamar "Serviços e obras".
- Em aberto: qual canal o cidadão ou a guarda usa quando a equipe não está no mapa. O CADEX não indica nenhum até o
  gestor definir.

### Mapa de serviços só com serviços (17/12/2026)
- Ao ver no ar o mapa "Serviços nas vias" com obras licenciadas e da Prefeitura (pontos verdes e rosa, o grupo
  "Obras em andamento" na legenda e "As obras em andamento aparecem junto" na descrição), o gestor decidiu que ele
  mostra só serviços programados e emergências. Isso revoga a parte da decisão anterior que punha as obras em
  andamento nele.
- As obras (licenciadas, em andamento ou encerradas, e as da Prefeitura) ficam só no mapa "Obras". O mapa-resumo da
  página inicial segue a mesma regra e diz só "N serviços programados hoje · N emergências".
- Custo aceito: quem fiscaliza uma equipe de obra confere no mapa "Obras"; o de serviços não responde por ela.
- A lista "Agora na cidade", abaixo dos dois mapas, continua reunindo o que acontece hoje, obras e serviços, porque
  não é o mapa de serviços. (Revogado no mesmo dia: ver "Entrada pública como uma ferramenta só".)

### Entrada pública como uma ferramenta só (17/12/2026)
- O gestor achou a entrada confusa e pouco funcional, com muita informação e muitos links para o mesmo lugar. Havia
  seis caminhos para o mapa em tela cheia (botão "Tela cheia", "Buscar no mapa", "Ver no mapa" de cada cartão, clique
  num ponto, "Ver a lista" e a aba do cabeçalho), três contagens parecidas (ao lado do mapa, em "Agora na cidade" e
  nos números do registro), uma busca abaixo do mapa que só achava obras licenciadas e levava para outra página, e
  "Agora na cidade" misturando obras e serviços, que os dois mapas tinham acabado de separar.
- Agora a entrada é: qual mapa, busca por bairro ou rua (no próprio mapa, nos registros dele), o mapa e, abaixo
  dele, a relação curta do que ele mostra (até seis linhas, o que é de hoje primeiro), com "Ver no mapa" levando o
  próprio mapa ao ponto e abrindo o cartão. No pé, os números do registro. Saíram "O que está acontecendo na sua
  região?", "Usar minha localização" (o mapa já tem o botão de localização), "Agora na cidade", "Ver a lista de obras
  e serviços" e o link dos dados abertos (fica no mapa "Obras" em tela cheia).
- O mapa em tela cheia ganhou a mesma relação no painel (no celular, logo abaixo do mapa), além da vista em lista.
- Datas de serviço em dd/mm/aaaa no cartão do mapa e na relação (estavam em AAAA-MM-DD); a emergência mostra dia e
  hora em Brasília.

### Empresas executoras sem repetição (17/12/2026)
- Na mesma revisão, a lista e a ficha pública das empresas: a lista perdeu o "← Início" (a aba do cabeçalho
  já leva), o ícone do título, o ícone repetido em cada linha sem logo e dois dos quatro números ("Em análise" está
  no filtro; "Setores atendidos" dizia pouco). O título passou a "Empresas executoras", o nome da aba.
- A ficha perdeu o botão "← Empresas registradas" (a aba fica marcada na ficha) e o "Imprimir ficha" (o extrato em
  PDF é a cópia para imprimir; um print do navegador já foi confundido com documento oficial). O quadro da situação
  deixou de repetir "Cadastrada no CADEX" e a validade; os campos vazios ("Não informado") só aparecem quando dizem
  algo (validade sem data, portaria não publicada); o mapa e a relação das obras ficam no mesmo quadro; o número de
  obras aparecia quatro vezes e agora aparece uma, e os indicadores somem quando a empresa não tem obra.

### Backup sem plano pago (17/12/2026)
- Não há orçamento para o plano pago do Supabase. O backup do CADEX é só a rotina diária do GitHub Actions
  (`docs/BACKUP.md`), que até então nunca tinha rodado: faltavam os três segredos, e as 40 falhas passaram sem
  aviso. O gestor cadastra os segredos no GitHub (nunca por chat), liga o aviso de workflow com falha e guarda
  uma cópia mensal num drive da SECONSER.

### CISP só consulta (17/12/2026)
- O gestor pediu o painel da programação para o CISP, que só pode ver: não altera nem cria nada. O painel já era
  aberto ao CISP (tela e banco liberam qualquer servidor) e é só leitura.
- Auditoria em produção: toda política de gravação das tabelas e do storage e toda função privilegiada que grava
  exigem gestor, licenciador, administrador ou a própria empresa; o CISP não passa em nenhuma. A única porta era
  `is_administrador()`, que não olha o perfil: o banco aceitava um CISP administrador, que então criaria contas e
  mudaria perfis. A migração `20261226120000` impõe `servidores_administrador_so_gestor` (só a SECONSER administra,
  como a tela de contas já dizia), e o teste `83` confere, para tabelas e funções futuras também, que nenhuma
  gravação deixa de checar o perfil.
- Telas: "Criar licença nova" e "Registrar obra ou serviço sem licença" abriam o formulário travado para o CISP;
  agora dizem "Seu perfil é só de consulta.", como já fazia a de empresa nova. Na ficha da licença, o CISP vê só a
  prévia com marca d'água, sem aparecer como fiscal emissor nem preencher o nome da secretária.
- O CISP continua trocando a própria senha em "Minha conta": é segurança da conta dele, não alteração do cadastro.

### Serviço até o dia, caminho do cabo e mapa curto (18/12/2026)
- Uma empresa de telecom (cliente novo, serviço que surge na véspera) disse que é difícil saber os serviços com tanta
  antecedência. Conferido no Diário Oficial: o art. 17 da Resolução Conjunta nº 001/2026 manda registrar "antes do
  deslocamento das equipes" e não fixa 24 horas. O CADEX exigia 24 horas contadas da meia-noite do dia do serviço (na
  prática, até o fim do dia retrasado) e recusava todo serviço para o dia seguinte, enquanto a tela deixava escolher a
  data e o erro só vinha no fim. O gestor decidiu aceitar até a véspera ou o próprio dia do serviço. O banco grava o
  momento do registro (`comunicado_em`), que prova se ele veio antes ou depois da equipe na rua; não há campo de hora.
  Vale para o avulso, para o item de programação (no envio, nenhum item pode ter começado antes) e para a nova data de
  um adiamento (migração `20261228120000`, teste `85`). A programação semanal e o prazo de quinta continuam.
- O formulário troca "Ponto / Trecho em linha reta" por "Um ponto / Um caminho: de onde o cabo sai até onde chega":
  cada clique no mapa acrescenta um ponto (ou cola-se um ponto por linha), com o comprimento aproximado. O caminho
  (`trajeto`, 2 a 100 pontos em Niterói) é o "roteiro do serviço" do art. 17; início e fim repetem as pontas. A dica
  "O local exato é marcado no mapa" saiu: confundia o endereço do cliente com o lugar do serviço.
- Na seção da programação há "Registrar serviço fora da programação", e "Serviços e emergências" lembra que cliente
  novo é serviço programado, não emergência (art. 18): sem o registro no próprio dia, a saída fácil seria a emergência.
- Mapa público: o gestor decidiu que o serviço fica pouco tempo. Programado: até o fim do dia seguinte ao último dia
  (antes, 7 dias depois do fim), para não sumir com a equipe ainda na rua num serviço de vários dias. Emergência: 24
  horas contadas do registro no CADEX (antes, 15 dias do fato), porque o registro chega até 72 horas depois do fato e
  contar do fato esconderia a emergência registrada no dia seguinte.
- Tipo de serviço virou lista suspensa (`TIPOS_SERVICO`): para o programado, a manutenção do art. 15 (lançamento ou
  passagem de cabos em rede existente, emenda, ajuste ou troca de componentes, manutenção em rede aérea e em dutos ou
  caixas existentes, retirada de cabos sem uso); para a emergência, o que o art. 18 descreve. "Outro" abre um campo
  para descrever. O banco segue guardando texto, então a lista muda sem migração e os registros antigos ficam. O
  lote continua com o tipo escrito em cada linha.
- Nova "ordem de serviço interna" (`ordem_servico`, até 60 caracteres; opcional até 22/12/2026, ver abaixo): o número da ordem que a equipe leva
  em campo (art. 25), para o fiscal conferir o registro com o papel da equipe. Fica fora da consulta pública, como
  placas e responsável, e o adiamento a copia.
- Em aberto: placas e responsável continuam obrigatórios já na programação da semana anterior, embora o art. 17 não
  os exija para a manutenção (aparecem nos arts. 19 e 25). Se as empresas reclamarem, decidir se podem ser
  completados até a saída da equipe. Também em aberto: se "lançamento de rede" para cliente novo é manutenção
  (art. 15, passagem de cabos) ou obra (art. 10, expansão estrutural de redes, com licença).

### Páginas públicas mais limpas, sem perder função (21/12/2026)

O gestor achou o sistema "robusto até demais" e pediu páginas mais limpas, sem perder funcionalidade; começou pelas
públicas. Nada saiu: mudou o peso visual do que repetia ou ocupava a tela à toa.
- Banner de avisos: sem a linha "Avisos da Prefeitura · 1 de 2" acima do aviso (o nome segue na região, para leitor
  de tela); barra de tempo, pontos, setas e pausa numa linha só, discreta, abaixo dele. O pulso do ponto saiu.
- Mapa em tela cheia: descrição de uma frase, sem a dica "clique num ponto"; no celular, "Qual mapa" e "Mapa | Lista"
  cabem numa linha (os ícones de Mapa e Lista somem ali), e o mapa sobe.
- Créditos do mapa-base começam recolhidos no "i" (abertos, cobriam quatro linhas do mapa no celular); o "i" abre os
  créditos inteiros, como pede a licença do mapa-base.
- Legenda: definições de uma frase; a camada vazia diz que não há nada numa linha própria (antes o texto ficava por
  cima do nome "Emergência"); sem o título do grupo, porque cada mapa tem um grupo só.
- Relação: o selo "Hoje/Próximo" fica junto do local; no celular, "Ver no mapa" vai para a linha de baixo.
- Ficha pública da empresa: sem o quadro "Obras licenciadas e executadas / Em andamento hoje", que repetia a frase do
  quadro de obras ("24 obras licenciadas (24 encerradas)").

### Ordem de serviço interna obrigatória (22/12/2026)

O gestor decidiu que a ordem de serviço interna é obrigatória. Sem ela, o fiscal não tem como conferir o papel que a
equipe leva em campo (art. 25) com o que a empresa declarou no CADEX.
- Vale para todo registro novo: serviço programado (avulso, em lote ou na programação semanal) e emergência. Na
  emergência, o registro no CADEX vem depois do fato, quando a ordem já foi emitida.
- No lote, cada linha trazia a sua (`latitude; longitude; tipo de serviço; nº da OS`); o lote saiu do portal no mesmo
  dia (ver abaixo).
- O banco impõe a regra no gatilho `comunicacoes_servico_exige_ordem_servico` (migração `20261229120000`, teste `86`),
  só na inclusão: o serviço já gravado sem ordem (havia um em produção) continua válido, e a nova data de um adiamento
  copia o que o original tinha, porque `confirmar_execucao` não pede a ordem de novo.

### Portal sem programação semanal e sem lote (22/12/2026)

O gestor decidiu que, no portal das empresas, não há "serviço programado por semana": todo serviço é programado e pode
ser registrado até no próprio dia, antes de a equipe sair (art. 17). Saiu também o envio de "vários locais de uma vez".
O objetivo é facilitar o trabalho das empresas e da fiscalização.
- **Portal:** saíram a seção "Programação semanal" (escolha da semana, envio até quinta-feira, "fora do prazo",
  "Declarar semana sem serviços", rascunho) e os botões "Vários locais de uma vez" e "Vários serviços de uma vez". Cada
  serviço é um registro em "Serviços e emergências", com o formulário que já existia (ponto ou caminho no mapa, OS
  obrigatória).
- **Confirmação de execução:** continua (executado, cancelado ou adiado, em até 2 dias úteis depois do fim). Antes só
  aparecia para empresas de telecom, dentro da programação; agora é uma seção própria, "Confirmação dos serviços", para
  toda empresa ativa, porque qualquer serviço programado vira pendência quando não é confirmado.
- **Painel da SECONSER e do CISP:** o menu "Programação" virou "Serviços" e a página, "Serviços das empresas". Saíram a
  tabela "Envio da programação", o prazo de quinta-feira e os indicadores de envio (no prazo, fora do prazo, não
  enviaram), que passariam a marcar toda empresa como atrasada. Ficam os serviços da semana, as emergências e as
  confirmações vencidas.
- **Banco:** sem migração. `programacoes_semanais`, `abrir_programacao`, `enviar_programacao`,
  `remover_item_programacao` e `painel_programacao` ficam, sem uso pela tela, com o histórico (3 programações enviadas
  em produção em 22/12/2026, nenhuma em rascunho). Os itens de programações enviadas seguem como registros comuns e
  aparecem como "Programação semanal" no histórico e no relatório de execução.
