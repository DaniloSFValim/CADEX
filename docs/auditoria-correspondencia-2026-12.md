# Correspondência da auditoria de dezembro de 2026 com o CADEX

A auditoria de dezembro foi feita no protótipo do Lovable (outra base de código). Esta nota diz, item por item, como cada achado fica no CADEX.

| Achado no protótipo | Situação no CADEX |
|---|---|
| Cadastro e edição de empresa sem checagem de papel no servidor | **Já protegido.** As políticas `empresas_gravar` e `empresas_alterar` exigem `is_gestor()` no banco. |
| Exportação de relatórios sem checagem de perfil | **Não se aplica.** As exportações leem só o que as políticas liberam para o usuário. |
| Formulário de nova obra travado para a Prefeitura | **Não se aplica.** `obras/nova` não depende de parâmetro na URL. |
| Tela de vistoria sem guarda de perfil | **Não se aplica.** O CADEX não tem vistoria em campo. As telas Anatel e Administração conferem o papel na tela e no banco. |
| Três caminhos para abrir intervenção | **Não se aplica.** Há um só caminho (`obras/nova`). A obra programada é da Prefeitura, e a comunicação de serviço é das empresas. |
| Painel público por cidade, sem link | **Não se aplica.** O CADEX atende só Niterói. |
| Componentes sem uso | **Corrigido neste PR:** removido `AbasConsulta.tsx`, que nenhuma tela usava desde a navegação unificada. |
| Endereços externos espalhados | **Já organizado.** Os mapas-base ficam em `lib/mapaBase.ts`, as redes em `lib/redesSigeo.ts` e o CEP em `lib/cep.ts`. |
| Arquivos muito grandes | **Corrigido neste PR:** `LicencaPage.tsx` (1.194 → 128 linhas) e `EmpresaPage.tsx` (848 → 119 linhas) divididas em partes em `src/components/licenca/` e `src/components/empresa/`. |
| Faltavam testes de permissão | **Corrigido neste PR:** `src/lib/permissoesEmpresas.test.ts` confere nas migrações que só o gestor grava empresas. |

O plano completo, com as cinco etapas, está em `docs/plano-auditoria-2026-12.md`.
