# Relatório fotográfico de vistoria (RVC)

Local único no sistema: menu **Vistorias** (`/vistorias`, só gestores da SECONSER). O antigo endereço `/obras/:id/vistoria` redireciona para lá; as páginas de empresas e de obras não emitem relatório.

- O fiscal informa identificação (processo, demanda, demandante, empresa, responsável, prazos, GPS), os fatos verificados e até 6 fotos ordenadas e legendadas.
- Não há IA: nenhuma análise, rascunho ou chamada a modelo. As funções `vistoria-ia` e `despacho-ia` foram removidas do repositório.
- PDF (`src/lib/vistoriaPdf.ts`): sem limite de fotos; **todas as folhas em A4 retrato**. As fotos aparecem sempre inteiras e são reagrupadas por formato (em pé e deitadas) para usar menos folhas, com quantas couberem em cada uma; cada foto mantém no PDF o número que tem no formulário. Cabeçalho idêntico ao modelo SECONSER em todas as folhas: Subsecretaria de Serviços Concedidos, Relatório nº, Data do relatório, Dia da semana, Processo, Demanda, Local, Demandante, Resp. Téc., Prazo decorrido, Prazo a vencer, Coordenadas e faixa "Fotos (NN de TT)" (fotos desta folha e total do relatório). A **última folha é sempre de Informações complementares** (fatos verificados, parecer do fiscal, empresa).
- Pré-visualização (`PreviewRelatorio.tsx`): "Visualizar PDF" gera o PDF uma vez (`prepararVistoriaPdf`), mostra folhas, orientação e hash; "Baixar PDF" baixa o mesmo arquivo. Fotos recortadas para preencher cada célula. Sem página de despacho.
- Rodapé de cada folha: hash de autenticação SHA-256 do conteúdo do relatório (identificação, fatos, fotos e legendas), número do RVC e paginação. Qualquer alteração no conteúdo muda o hash.

A tabela continua se chamando `vistorias_ia` por compatibilidade com as migrações já aplicadas; as colunas da antiga análise (`relatorio`, `modelo`, `status`) não são mais usadas pela tela.
