# Design do CADEX Niterói

A apresentação usa o projeto Lovable como referência, sem substituir regras de negócio, permissões ou o mapa MapLibre.

- A tipografia é Public Sans em todo o site, como no NETRANK RJ e no OpenLux (`docs/PADROES.md`); a fonte de sistema do Lovable foi revertida em 2026-12-08. Títulos usam peso 700, texto corrente 400/500; números e códigos mantêm alinhamento tabular. Espaçamento entre letras é zero.
- Petróleo da marca (`#0e7482`, o mesmo do NETRANK RJ e do OpenLux, `docs/PADROES.md`) para navegação e ações; no mapa, amarelo de sinalização (`#eab308`) para obras e manutenção, cores próprias das redes; verde/vermelho/âmbar escuro (`alta`, `baixa`, `atencao`) para situações. Situações sempre incluem texto, não apenas cor.
- As cores ficam só em `src/base.css`; `src/visual.css` define fontes, papéis semânticos (apelidos dessa paleta) e as classes `cadex-*`. `src/index.css` reúne ambos.
- Cabeçalho branco com brasão oficial (uso autorizado por escrito, exceção ao `docs/PADROES.md` §5), nome CADEX NITERÓI, navegação por papel e acesso evidente; não usa gradientes nem elementos decorativos.
- Cartões de dados: raio máximo de 8px, bordas suaves e sombra discreta. Seções de página não são cartões.
- Campos e ações mantêm os componentes existentes, com áreas de toque maiores, foco visível e texto legível.
- Entrada pública: mapa em destaque, atalhos para obras/serviços e empresas; consulta detalhada original preservada abaixo. O mapa completo mantém todas as camadas e controles.
- Movimento reduzido respeitado; impressão sem sombras e navegação.
- Não copiar autenticação, banco ou roteamento do outro projeto: esta atualização é exclusivamente de apresentação.

- Navegação pública única no cabeçalho; sem repetição de abas, atalhos e links de rodapé. O mapa completo é uma ação distinta da âncora para a lista local.
- Hierarquia alinhada ao Lovable (branco, texto escuro, situações com cores semânticas), com a paleta petróleo e tinta. O azul do Lovable foi revertido em 2026-12-08: só cobria parte da escala e deixava interface, mapa, PDFs e app instalado com cores diferentes. Ícones discretos acompanham os destinos principais.
