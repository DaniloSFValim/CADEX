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
| Arquivos muito grandes | Fica para avaliação. `EmpresaPage.tsx` já delega Inscrição e Operacional a arquivos próprios. |
