# Plano de correção da auditoria — dezembro de 2026

> Plano original, escrito para o protótipo do Lovable. A seção "Como fica no CADEX" no fim diz o que cada etapa virou neste repositório.

Objetivo: fechar as brechas de permissão, consertar os caminhos quebrados, eliminar caminhos duplicados ou órfãos e reorganizar os arquivos grandes, sem mudar o que cada perfil pode fazer hoje.

## Etapa 1 — Segurança (prioridade máxima)
1. Cadastro de empresa no CADEX: só gestor público da Prefeitura pode criar empresas.
2. Edição de empresa no CADEX: só gestor público da Prefeitura pode alterar dados.
3. Exportação de relatórios municipais: só servidores da Prefeitura podem gerar relatórios consolidados.
4. Antes de aplicar, conferir no banco que as contas administrativas atuais têm o papel de gestor público, para ninguém perder acesso.

## Etapa 2 — Caminhos quebrados
1. "Nova intervenção" aberta pela Prefeitura sem indicação de tipo passa a assumir automaticamente "obra programada", mostrando a lista de concessionárias e permitindo salvar.
2. Tela de vistoria em campo passa a ser exclusiva de fiscais e gestores da Prefeitura; outros perfis são levados de volta ao seu painel.

## Etapa 3 — Caminhos duplicados e órfãos
1. Unificar a abertura de intervenções em um único ponto de entrada:
   - Menu lateral com um só item "Intervenções".
   - Dentro dele, um botão "Nova" que oferece as opções permitidas ao perfil (Prefeitura: obra programada; empresas: manutenção ou emergência).
   - A página "Solicitações", que só redirecionava, sai do menu e passa a encaminhar para a nova entrada (links antigos continuam funcionando).
   - Remover botões rápidos repetidos de emergência no painel e na lista.
2. "Nova obra programada" fica visível para a Prefeitura no painel inicial e na entrada unificada.
3. Remover o painel público por cidade (estatísticas e mapa de calor), mantendo só o mapa público unificado; o endereço antigo passa a levar ao mapa público.

## Etapa 4 — Organização do código (sem mudança visível)
1. Dividir a tela de detalhe da intervenção (1.111 linhas) em partes: cabeçalho, mapa, documentos/alvará, vistorias, conversa e garantia/defeitos.
2. Dividir as funções de intervenções (698 linhas) por assunto: cadastro, fluxo de aprovação e garantia.
3. Dividir o formulário de empresa (496 linhas) em abas: Dados básicos, Endereço e Contatos.
4. Mover envios de fotos e anexos feitos direto na tela para funções do servidor.
5. Centralizar endereços externos (consulta de CEP/CNPJ, ícones do mapa) num único arquivo de configuração.
6. Remover componentes de interface sem uso.

## Etapa 5 — Verificação
- Testes automáticos para cada regra de permissão (gestor pode, concessionária não pode) em empresas, relatórios e vistoria.
- Teste da nova intervenção aberta pela Prefeitura sem tipo na URL.
- Conferência no navegador com um usuário da Prefeitura e um de empresa: menu, entrada unificada, vistoria e links antigos.

## Detalhes técnicos
- `src/lib/cadex.functions.ts`: `await ensurePrefeituraGestor(supabase, userId)` no início de `createCompany` (l.172) e `updateCompany` (l.203).
- `src/lib/analytics.functions.ts` `exportReport` (l.91): checar membership de org tipo prefeitura antes de consultar.
- `intervencoes/nova.tsx` l.47: `isPrefeituraObra = perms.panel === "prefeitura" && (preset ?? "obra") === "obra"`.
- `campo.vistoria.$id.tsx`: `useRequirePanel({ panel: "prefeitura", roles: ["fiscal","gestor_publico"] })`; a server function de vistoria também valida o papel.
- `/solicitacoes`: rota mantida como `redirect` em `beforeLoad` para `/intervencoes`; item removido de `itensRestritos`/sidebar.
- Refatoração: novos arquivos `interventions.crud.functions.ts`, `interventions.workflow.functions.ts`, `interventions.warranty.functions.ts`; imports atualizados em lote; componentes em `src/components/intervention/`.
- `src/lib/config.ts` com `BRASILAPI_BASE` e URLs de ícones Leaflet.
- Remoção de `aspect-ratio`, `drawer`, `input-otp`, `pagination`, `resizable`, `slider`, `toggle-group` após `rg` confirmar ausência de uso.
- Remover `src/routes/cidade.$uf.$city.tsx` e funções exclusivas dela (conferir `orgs.functions.ts`); adicionar redirect de `/cidade/*` para o mapa público.
- Uma entrega por etapa, nesta ordem, para facilitar revisão.

## Como fica no CADEX

| Etapa | No CADEX |
|---|---|
| 1.1 e 1.2 Cadastro e edição de empresa só pelo gestor | **Já valia no banco** (`empresas_gravar` e `empresas_alterar` exigem `is_gestor()`; exclusão só por `admin_excluir_empresa`). Agora coberto por teste automático: `src/lib/permissoesEmpresas.test.ts`. |
| 1.3 Exportação de relatórios | As exportações rodam no navegador sobre o que as políticas liberam ao usuário; não há rota de servidor a proteger. |
| 1.4 Conferir papéis dos administradores | Sem mudança de papel, nada a migrar. |
| 2.1 Formulário de obra travado | Não existe no CADEX: `obras/nova` não depende de parâmetro na URL. |
| 2.2 Vistoria sem trava | O CADEX não tem vistoria em campo. |
| 3.1 e 3.2 Entrada única de intervenções | Já é única (`obras/nova`): obra programada pela Prefeitura, comunicação de serviço pelas empresas. |
| 3.3 Painel por cidade | Não existe: o CADEX atende só Niterói. |
| 4.1 Dividir a tela de detalhe | **Feito.** `LicencaPage.tsx` caiu de 1.194 para 128 linhas; formulário, validade, conflitos, placa e campos foram para `src/components/licenca/`. `EmpresaPage.tsx` caiu de 848 para 119 linhas; cabeçalho, formulário, logo, vínculos e documentos foram para `src/components/empresa/`. |
| 4.2 Dividir funções de servidor | Não se aplica: o CADEX não tem funções de servidor; as regras de dados ficam em `src/lib/*.ts` e no banco. |
| 4.3 Formulário de empresa em abas | **Não feito de propósito.** O formulário do CADEX abre só para leitura e é curto (uma tela); abas esconderiam campos obrigatórios e quebrariam os testes de navegador que o preenchem. Ficou como arquivo próprio (`EmpresaForm.tsx`). |
| 4.4 Uploads pelo servidor | Mantido envio direto ao armazenamento, protegido por políticas; o CADEX não tem servidor próprio. |
| 4.5 Endereços externos centralizados | Já estavam: `lib/mapaBase.ts`, `lib/redesSigeo.ts`, `lib/cep.ts`. |
| 4.6 Componentes sem uso | **Feito:** removido `AbasConsulta.tsx`. |
| 5 Verificação | Teste de permissão de empresas adicionado; 366 testes unitários, typecheck, ESLint e build passam. Testes de navegador (Playwright) não foram rodados. |
