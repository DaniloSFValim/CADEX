# Presentation architecture

- Keep legacy styling in `src/base.css` and shared visual tokens in `src/visual.css`, imported through `src/index.css`, so presentation changes do not rewrite business code.
- Compose the public entry from `MapaDestaque` and explicitly embedded `ConsultaObrasConteudo`; omit embedded headers and landmarks structurally, never through CSS hiding.
- Keep public navigation in the shared header; in-content actions must open a specific record or perform a distinct task to avoid duplicate destinations.
- Use `PublicIcon` for decorative public-navigation icons so icon sizing and accessibility stay consistent.
- Keep MapLibre and authentication unchanged; shared typography is controlled by semantic font tokens in the presentation stylesheet.
- Company portal (`PortalEmpresa`) uses a collapsible icon sidebar whose items are anchors to sections of one page; never name a portal item "Painel" (e2e asserts companies see no staff panel link).
- Shared visual pieces live in `SeloSituacao`, `Indicadores`, `Aviso` and `SecaoFormulario`; reuse them instead of re-styling status pills, KPI cards, notices or section cards, so public pages and the portal stay consistent.
- KPI `<dl>` items keep `<dt>`/`<dd>` as direct children of the item div (axe definition-list rule).
