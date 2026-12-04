# Relatório fotográfico de vistoria (RVC)

Local único no sistema: menu **Vistorias** (`/vistorias`, só gestores da SECONSER). O antigo endereço `/obras/:id/vistoria` redireciona para lá; as páginas de empresas e de obras não emitem relatório.

- O fiscal informa identificação (processo, demanda, demandante, empresa, responsável, prazos, GPS), os fatos verificados e até 6 fotos ordenadas e legendadas.
- Não há IA: nenhuma análise, rascunho ou chamada a modelo. As funções `vistoria-ia` e `despacho-ia` foram removidas do repositório.
- PDF (`src/lib/vistoriaPdf.ts`): sem limite de fotos; folhas A4 **paisagem** (grade 3×2, 6 fotos) e, quando sobram até 4, uma folha A4 **retrato** (grade 2×2). Fotos recortadas para preencher cada célula. Sem página de despacho.
- Rodapé de cada folha: hash de autenticação SHA-256 do conteúdo do relatório (identificação, fatos, fotos e legendas), número do RVC e paginação. Qualquer alteração no conteúdo muda o hash.

A tabela continua se chamando `vistorias_ia` por compatibilidade com as migrações já aplicadas; as colunas da antiga análise (`relatorio`, `modelo`, `status`) não são mais usadas pela tela.
