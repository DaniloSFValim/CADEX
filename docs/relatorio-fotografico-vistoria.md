# Relatório fotográfico de vistoria (RVC)

Local único no sistema: menu **Vistorias** (`/vistorias`, só gestores da SECONSER). O antigo endereço `/obras/:id/vistoria` redireciona para lá; as páginas de empresas e de obras não emitem relatório.

- O fiscal informa identificação (processo, demanda, demandante, empresa, responsável, prazos, GPS), os fatos verificados, o parecer e as fotos (sem limite) ordenadas e legendadas.
- Não há IA: nenhuma análise, rascunho ou chamada a modelo. As funções `vistoria-ia` e `despacho-ia` foram removidas do repositório.
- PDF (`src/lib/vistoriaPdf.ts`): estética do modelo em Word da SECONSER com as cores e a fonte do CADEX (Public Sans, `src/lib/pdfFonte.ts`; Helvetica se a fonte não carregar). **Todas as folhas em A4 retrato**, com brasão e órgão no topo.
  - Primeira folha: tabela do RVC (Subsecretaria de Serviços Concedidos, Relatório nº, Data do relatório, Dia da semana, Processo, Demanda — ou o tipo da vistoria, se vazia —, Local, Demandante, Resp. Vist., Prazo decorrido, Prazo a vencer, Coordenadas) e faixa "Fotos (NN de TT)" (fotos desta folha e total do relatório). Nas folhas seguintes, só a faixa.
  - Fotos sem limite, sempre inteiras, numa grade com bordas; as folhas seguem a ordem do formulário e só fotos em pé se juntam em pares para aproveitar o espaço. Cada foto mantém o número do formulário, com a legenda no pé do quadro.
  - A **última folha** tem só o quadro de **Informações complementares** (fatos verificados e, abaixo, o parecer do fiscal) e a **assinatura de quem gerou o PDF**: nome, cargo e matrícula do cadastro, gravados na emissão, com data, hora e código de verificação.
- Pré-visualização (`PreviewRelatorio.tsx`): "Visualizar PDF" gera o PDF uma vez (`prepararVistoriaPdf`), mostra a distribuição das folhas e o hash; "Baixar PDF" baixa o mesmo arquivo. Sem página de despacho.
- Assinatura: o RVC é juntado ao processo e **assinado no SEI**. O CADEX não assina; o relatório diz "Emitido e registrado no CADEX" com nome, cargo e matrícula de quem gerou, data, hora e código.
- Conferência pública: o rodapé e um QR na última folha apontam para `/documento/<código>`. A página mostra número, data, tipo, emissor e hash do conteúdo, e compara no navegador (sem enviar) o PDF recebido com o SHA-256 do arquivo gravado na emissão.
- Rodapé de cada folha: hash de autenticação SHA-256 do conteúdo do relatório (identificação, fatos, parecer, fotos e legendas), número do RVC e paginação. Qualquer alteração no conteúdo muda o hash.

A tabela continua se chamando `vistorias_ia` por compatibilidade com as migrações já aplicadas; as colunas da antiga análise (`relatorio`, `modelo`, `status`) não são mais usadas pela tela.
