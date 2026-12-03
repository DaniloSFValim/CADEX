# Design do CADEX Niterói

A apresentação usa o projeto Lovable como referência, sem substituir regras de negócio, permissões ou o mapa MapLibre.

- A tipografia de interface usa a mesma família de sistema do projeto Lovable original. Títulos usam peso 700, texto corrente 400/500; números e códigos mantêm alinhamento tabular. Espaçamento entre letras é zero.
- Azul institucional para navegação e ações; âmbar para obras, verde/vermelho para situações. Situações sempre incluem texto, não apenas cor.
- Tokens de apresentação em `src/visual.css`; os estilos anteriores ficam em `src/base.css`. `src/index.css` reúne ambos.
- Cabeçalho branco com brasão oficial, nome CADEX NITERÓI, navegação por papel e acesso evidente; não usa gradientes nem elementos decorativos.
- Cartões de dados: raio máximo de 8px, bordas suaves e sombra discreta. Seções de página não são cartões.
- Campos e ações mantêm os componentes existentes, com áreas de toque maiores, foco visível e texto legível.
- Entrada pública: mapa em destaque, atalhos para obras/serviços e empresas; consulta detalhada original preservada abaixo. O mapa completo mantém todas as camadas e controles.
- Movimento reduzido respeitado; impressão sem sombras e navegação.
- Não copiar autenticação, banco ou roteamento do outro projeto: esta atualização é exclusivamente de apresentação.

- Navegação pública única no cabeçalho; sem repetição de abas, atalhos e links de rodapé. O mapa completo é uma ação distinta da âncora para a lista local.
- Paleta OKLCH e hierarquia alinhadas ao Lovable: branco, azul institucional, texto escuro e situações com cores semânticas. Ícones discretos acompanham os destinos principais.
