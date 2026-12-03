# Presentation architecture

- Keep legacy styling in `src/base.css` and shared visual tokens in `src/visual.css`, imported through `src/index.css`, so presentation changes do not rewrite business code.
- Compose the public entry from `MapaDestaque` and `ConsultaObrasConteudo`; keep the existing full-map behavior in the latter to preserve advanced controls and domain logic.
- Keep the existing Public Sans asset and MapLibre engine; presentation upgrades must not replace working map infrastructure or authentication.
