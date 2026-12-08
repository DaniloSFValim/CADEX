# Presentation architecture

- Keep legacy styling in `src/base.css` and shared visual tokens in `src/visual.css`, imported through `src/index.css`, so presentation changes do not rewrite business code.
- Figma design-to-code and code-to-design work follows `docs/DESIGN-SYSTEM.md` (resolved token values, primitive map, icon and asset rules, known debt). Why: it records what the build actually renders and which owner decisions are settled.
- The brand is petrol and the font is Public Sans (`marca-*`, `tinta-*` and `--font-*` live only in `base.css`, as `docs/PADROES.md`); `visual.css` only aliases them through semantic roles and never redefines a colour scale or font stack. Why: partial overrides once left the scale half blue, half petrol, and shipped Public Sans without ever rendering it.
- Compose the public entry from `MapaDestaque` and explicitly embedded `ConsultaObrasConteudo`; omit embedded headers and landmarks structurally, never through CSS hiding.
- Keep public navigation in the shared header; in-content actions must open a specific record or perform a distinct task to avoid duplicate destinations.
- Use `PublicIcon` for decorative public-navigation icons so icon sizing and accessibility stay consistent.
- Keep MapLibre and authentication unchanged; shared typography is controlled by semantic font tokens in the presentation stylesheet.
- Company portal (`PortalEmpresa`) uses a collapsible icon sidebar whose items are anchors to sections of one page; never name a portal item "Painel" (e2e asserts companies see no staff panel link).
- Shared visual pieces live in `SeloSituacao`, `Indicadores`, `Aviso` and `SecaoFormulario`; reuse them instead of re-styling status pills, KPI cards, notices or section cards, so public pages and the portal stay consistent.
- KPI `<dl>` items keep `<dt>`/`<dd>` as direct children of the item div (axe definition-list rule).
- Staff area (`Layout`) and company portal share `CascaLateral` (sidebar nav named "Menu principal" for staff); menu items still come from `itensRestritos`, so permissions live in one place.
- Shared primitives in `ui.tsx` (`Card`, `Badge`, `ErrorNote`, `tabela`) carry the renewed card/pill look; restyle there instead of per page.
- State-coloured text sits on an opaque `bg-alta-suave`/`bg-atencao-suave`/`bg-baixa-suave`, never on a translucent `bg-<estado>/10`; form-field borders use `tinta-400` or darker. Why: the translucent green pill measured 4.22:1 on hovered table rows and `tinta-300` field borders 2.30:1, both below WCAG AA (axe checks neither hover nor non-text contrast).
- Full-screen map (`/consulta/mapa`): one control bar above the map, network layers floating inside the map, legend and numbers in the side panel; keep legends visible (e2e queries them by role).
- Action confirmations use `AvisoFlutuante` (floating, auto-dismiss, keeps `role="status"` so e2e and screen readers still find it); context/rule notices stay inline with `Aviso`. Why: confirmations must not push page content.
- Long forms open in `Dialogo` (native `<dialog>` with showModal: focus trap, Esc, focus return) instead of expanding inline. Why: keeps panels focused on indicators and lists without new dependencies.
- Motion lives in `visual.css`: the classes `cadex-toast`, `cadex-dialogo` and `cadex-gaveta` run the keyframes `cadex-subir`, `cadex-surgir` and `cadex-deslizar`, all disabled under `prefers-reduced-motion`.
- Map popups are built as `.cadex-popup` cards (type pill + `<dl>`), matching system cards.
- Page files in `src/pages/` only compose; licence and company page parts live in `src/components/licenca/` and `src/components/empresa/`. Why: the 1k-line pages were hard to review and change safely.

- Public company actions live in `components/empresa/AcoesFichaPublica`; print styles are scoped to `.cadex-company-sheet`. Why: share and print must not change permissions or other document layouts.
- Work detail columns respond to their container width, not viewport breakpoints. Why: the desktop map sidebar remains narrow on wide screens.
- QR decoding is lazy-loaded in `components/qr/`; `lib/leitorQr` only accepts known public paths on approved origins and camera sessions own their tracks. Why: scanning must not execute arbitrary URLs or leave the camera running.
- PWA registration belongs only in `lib/pwa`, with preview/dev/iframe guards; generated Workbox caches static shell assets and NetworkFirst HTML only, never API data. Why: offline screens must not attest current regulatory status.
- Process links use `LinkSei` and the official search portal, preserving the recorded number and requiring municipal/captcha input. Why: the official portal has no documented public deep-link contract.

- Run PWA production regression separately with `playwright.pwa.config.ts` after building; keep ordinary e2e in development. Why: service-worker lifecycle cannot be tested against a dev server.

- Regulatory e-mail alerts: the database computes recipients (`alertas_pendentes`, service key only) and `alertas_email_envios` dedupes; the `alertas-email` function only sends and logs, and simulates without provider secrets. Why: companies must only receive their own alerts and nothing is sent before the Prefeitura authorizes activation.

- Field inspection reports (`components/vistoria`, single entry point `/vistorias`) have no AI: no model calls, drafts or analysis; browser UPDATE grants cover inputs only and edits compare `atualizado_em`. Why: the user requires the photographic report to be a purely human record, reachable from one place only.
- Inspection PDFs use paginated tables and private storage downloads with the shared document palette; AI stays decision support and never becomes an official act through export. Why: long evidence and photos must remain legible without changing regulatory authority.
- The inspection PDF (`lib/vistoriaPdf.ts`) is a photographic RVC: official crest/header and field table, then photos cover-cropped to fixed cells — 4 per sheet in portrait (2x2) or 6 per sheet in landscape (3x2), chosen automatically by `paginarFotos`; no DESPACHO page; every footer carries the SHA-256 authentication hash of the report content instead of the institutional address. Why: municipal model for SEI filing.
- Fotos da vistoria: a ordem de `fotos` é a ordem do PDF e `legendas` segue a mesma ordem; o form nunca usa `capture` no seletor de galeria (só no botão de câmera) e `vercel.json` mantém `camera=(self)`, senão a câmera abre preta.

- Inspection forms order identification, findings, photographic evidence and technical opinion using shared form primitives. Why: inspections belong to the same official-document family without changing saved data or authority.
- Relatório fotográfico: todas as folhas em A4 retrato com até 4 fotos (`paginarFotos`), cabeçalho RVC do modelo SECONSER (`cabecalhoRvc`) em todas e a última sempre de informações complementares; o PDF é pré-visualizado e o download reutiliza o mesmo Blob, para o hash conferido ser o do arquivo baixado.

- Public company extracts use a narrow database RPC and `empresaPublicaPdf` with the shared document primitives; never read private company/document tables from public pages. Why: public status must be shareable without leaking files or personal contacts.

- `Indicadores` is the only KPI primitive, on public, portal and staff pages alike (the icon-chip `Kpi` was removed). Cards carry no icon: bold number above, muted label below, two columns from phone width (an odd last item spans the row); the reversal is visual only (`flex-col-reverse`), `<dt>` stays before `<dd>`; an optional `detalhe` is a second `<dd>` shown last through `order-first`, and `plano` drops the card for indicators that already sit inside a `Card`. Why: four stacked icon cards pushed the list off the first phone screen.
- The public company list is one `<table>` that becomes cards below `lg` through `max-lg:` utilities (type and status pill on top, full CNPJ under the CADEX code, sectors and validity at the foot); never add a second mobile-only list. Why: e2e locates companies by `tr`, and a hidden duplicate would double every record in the DOM.
- Mobile header (up to 39rem): brand subtitle hidden, "Área restrita" becomes the lock button with its label kept for screen readers (`cadex-access-rotulo`), and navigation becomes full-width tabs sized by `--cadex-menu-colunas`; no fixed bottom bar. Why: public navigation stays in the shared header and a bottom bar would cover map controls and toasts.
- Public "can act" has one rule, `habilitadaParaAtuar` (apta and active registration), and the status pill shows `seloPublico`, where a deactivated registration overrides the inscription status as a red "CADASTRO DESATIVADO"; KPIs, `oQueAEmpresaFaz`, the public sheet and the extract PDF all use them. The public filter derives its options from `FILTRO_SITUACAO` only; deactivated registrations remain visible without a filter but are excluded from every specific situation. Why: a deactivated company once read APTA in the pill and "Pode executar" in texts while the KPI already excluded it.
