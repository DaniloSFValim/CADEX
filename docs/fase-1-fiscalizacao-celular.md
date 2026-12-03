# Fase 1 — fiscalização no celular

Entrega exclusiva no CADEX, por PR, sem publicação automática.

## Entregue
- Leitor no cabeçalho público e na faixa superior compartilhada das áreas restritas. Não adiciona páginas concorrentes nem muda permissões.
- Câmera traseira preferencial, alternância frontal/traseira, BarcodeDetector quando disponível e fallback ZXing carregado apenas ao abrir o leitor.
- Leitura alternativa de imagens PNG/JPG/WebP até 5 MB; nenhuma imagem é enviada ao servidor.
- Somente links públicos conhecidos (`/licenca`, `/documento`, `/consulta/empresa`) no domínio atual ou no domínio oficial do CADEX são abertos. URLs externas, credenciais, scripts, parâmetros e fragmentos são recusados; conteúdo desconhecido é mostrado como texto.
- Câmera encerrada ao fechar, ler um código ou ocultar a página, inclusive quando uma permissão pendente chega após o fechamento.
- Manifesto e ícones de instalação; visual independente do navegador conforme suporte de Android/iOS.
- Worker gerado pelo vite-plugin-pwa; cache de arquivos estáticos e HTML NetworkFirst, sem consultas de empresas/licenças, APIs ou autenticação. A tela informa a impossibilidade de confirmar situação atual sem internet.
- Desenvolvimento, editor/preview Lovable, iframes e previews Vercel do CADEX não registram o worker. `?sw=off` desativa o registro da aplicação sem tocar em workers de outros serviços.
- Número do processo nas fichas da licença, edição, inscrição, dossiê e autos é consultável com cópia do número e abertura do portal oficial.

## Correções do plano inicial
A pesquisa municipal oficial em https://portalsei.rj.gov.br/pesquisaprocessualmunicipios usa formulário POST, seleção de Niterói e captcha. Não existe um contrato de deep link público confirmado: o CADEX preserva o número, oferece cópia e abre a pesquisa, sem inventar parâmetros ou contornar o captcha. Não promete acesso a processos restritos.

Instalar não torna dados regulatórios disponíveis offline. O cache permite abrir a aplicação, mas informações atuais e ações exigem rede. Não se promete carregamento instantâneo, nem substituição de assinatura digital por QR Code.

## Validação
- 402 testes unitários passaram.
- Compilação de produção, lint e verificação de tipos dos testes passaram.
- 11 testes da nova fase: QR real pela câmera e por imagem, QR da licença/documento/empresa, recusa de câmera, URL externa, liberação dos recursos, SEI, ausência de worker no desenvolvimento e aviso sem conexão.
- Suíte completa de navegador: 168 testes passaram; os dois casos acrescentados depois também passaram na suíte da fase.
- Teste persistente de produção em `e2e-pwa/`: abertura offline, cache sem consultas, brasão disponível e desligamento `sw=off`.
- Conferência visual do leitor em 1280, 608 e 390 px e diálogo SEI em 390 px.
- Leitura foi verificada com vídeo de câmera simulado contendo QR real, decodificado pela biblioteca; não houve teste físico de câmera nem instalação manual em aparelhos Android/iOS.

## Executar novamente
- `npm ci`
- `npm run typecheck`
- `npm test -- --maxWorkers=2`
- `npm run test:e2e -- --workers=2`
- `VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=e2e npm run build`
- `npm run test:pwa`

## Dependências
ZXing Browser 0.1.5 mantém compatibilidade com Node 22, usado no CI; a versão mais recente exigia Node 24 em sua dependência. Os dois lockfiles são entregues. O lockfile npm atualiza cross-spawn para remover um alerta crítico transitivo preexistente. Permanecem alertas de dependências preexistentes (incluindo o roteador); sua atualização ampla não faz parte desta fase.
