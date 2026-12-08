# CADEX design system: rules for Figma ↔ code

Engineering map of the CADEX presentation layer, written for agents that turn Figma
frames into code (Figma MCP `get_design_context`) or push code into Figma.
`DESIGN.md` holds the design *intent*; this file holds what the code *actually renders*
and how to translate a design into it.

Token values below were checked against a production build (`vite build`, 2026-12-08).
Colours and fonts have one source (`base.css`); `visual.css` only adds semantic aliases,
shadows, base rules and `cadex-*` classes.

---

## 0. Precedence, decisions and open conflicts

1. `AGENTS.md`: binding architecture rules (e2e and accessibility contracts).
2. This file: resolved tokens, the primitive map and translation rules.
3. `DESIGN.md`: visual intent of the December 2026 redesign ("Lovable" reference).
4. `docs/PADROES.md`: cross-project standard (NETRANK RJ, OpenLux, CADEX), last
   changed 2026-11-06, before the redesign.
5. Generic skills in `.agents/skills/` (taste, high-end, GSAP…). They push gradients,
   heavy motion and new fonts, which `DESIGN.md` forbids. Repo rules win.

**Owner decisions (2026-12-08):**

- **Brand colour is petrol** (`#0e7482` scale), as in `PADROES.md`. The partial blue OKLCH
  override from the redesign was removed, so UI, map, PDFs and PWA chrome share one hue.
  Do not reintroduce blue or redefine `marca-*`/`tinta-*` in `visual.css`.
- **The municipal crest is authorised in writing.** Its use in the header, sidebar and PDFs is
  an approved exception to `PADROES.md` §5; do not flag or remove it.
- **Font is Public Sans everywhere** (`PADROES.md`), including `font-display` and `font-mono`;
  the system-font override from the redesign was removed.
- **Footer independence notice** (`Rodape`, on every public and staff page): "Sistema de
  desenvolvimento independente, com uso do brasão de Niterói autorizado pela Prefeitura.
  Consultas e extratos do CADEX não substituem documento oficial assinado." It deliberately
  does not say "não é canal oficial": the cadastro serves the Prefeitura under Resolução
  Conjunta SECONSER/SEOP nº 001/2026 (README), so that claim could not be verified. The
  second sentence repeats what the licence sheet and the public extract already state.

**Still divergent from `PADROES.md`** (current behaviour stays until the owner decides; do
not change it inside a feature task):

| Topic | `docs/PADROES.md` | What renders today |
|---|---|---|
| Shadows | none ("cartão… sem sombra") | `cartao` and KPI cards have `shadow-panel`/`shadow-sm`; dialogs `shadow-2xl` |
| Spaced caps labels | forbidden | table headers `uppercase tracking-wide`; map popup `<dt>` uppercase |

---

## 1. Figma → code rules (apply in this order)

1. **Treat MCP output as a reference, not code.** `get_design_context` returns React +
   Tailwind with literal values. Rewrite it with the project tokens and primitives.
   Never commit `bg-[#…]`, `text-[13px]`, `rounded-[10px]` or inline `style={{ color }}`.
2. **Reuse a primitive before writing markup** (§3). A Figma card, pill, notice, KPI,
   dialog, table, field or button almost always exists already. If the design differs
   from the primitive, the primitive wins; report the difference instead of forking it.
3. **Map every colour to a token** with the table in §2.2. If no token is within a
   visibly close distance, stop and report it. Do not add a token inside a feature task.
4. **Map every font to `font-sans`** (Public Sans; titles may use `font-display`, the same
   family). Never add `@font-face`, Google Fonts or a new `@fontsource` package.
   Numbers, CNPJ, dates and codes get the `tabular` utility.
5. **Map every icon to `PublicIcon`** (§6). If it is missing, add one stroke path to
   `PublicIcon.tsx`. No icon packages, no `<img src="*.svg">` for UI icons.
6. **Raster images from Figma**: MCP asset URLs (`http://localhost:…`) are transient. Never
   commit them. Export the image, optimise it (§5), save it in `public/` and reference it
   by absolute path.
7. **Respect structural contracts in `AGENTS.md`** even when the frame shows otherwise:
   one `<table>` that turns into cards below `lg` (never a second mobile list), KPI
   `<dt>`/`<dd>` order, confirmations through `AvisoFlutuante`, long forms in `Dialogo`,
   navigation only in the shared header or `CascaLateral`, no fixed bottom bar, no item
   called "Painel" in the company portal.
8. **Light theme only.** There is no `dark:` variant anywhere. Ignore dark frames unless
   the owner asks for a dark theme as its own project.
9. **Motion only through what exists:** the `cadex-toast`, `cadex-dialogo` and
   `cadex-gaveta` classes, `motion-safe:animate-pulse` for loading placeholders, and short
   Tailwind `transition-*` utilities. A new effect needs a keyframe in `visual.css` with a
   `prefers-reduced-motion` off switch. No animation libraries.
10. **Run the gates in §9** before calling the work done.

---

## 2. Tokens

### 2.1 Where they live and how they are layered

```
src/main.tsx      imports '@fontsource-variable/public-sans' then './index.css'
src/index.css     @import './base.css';  @import './visual.css';
src/base.css      @import 'tailwindcss'; first @theme: THE palette (marca, tinta, alta/atencao/baixa,
                  obra), radius-superficie, Public Sans font stacks
src/visual.css    second @theme: semantic colour roles as var() aliases of the base palette,
                  shadows; then base rules and cadex-* component classes
```

- **Format:** Tailwind CSS v4, CSS-first. Tokens are CSS custom properties in `@theme`
  blocks; Tailwind generates utilities from them (`--color-marca-600` → `bg-marca-600`,
  `text-marca-600`, `ring-marca-600/25`…). There is **no `tailwind.config.js`**.
- **Override rule:** later `@theme` declarations win, so `visual.css` would beat `base.css`
  wherever both define a variable. Today they share none. Keep colours and fonts
  single-sourced in `base.css`: a partial override in `visual.css` produced the half-blue
  brand and the unused Public Sans, both removed on 2026-12-08.
- **No token pipeline:** no Style Dictionary, no Tokens Studio, no JSON export. The CSS
  is the source. Figma variables must be maintained by hand to mirror §2.2.
- **Unused tokens are not emitted:** Tailwind v4 drops theme variables that no class uses
  (`marca-400` and the whole `obra-*` scale are absent from the build).

### 2.2 Resolved colour values

All hex, so they go into Figma variables unchanged. Contrast: against white (`#ffffff`) and
against the page background `tinta-50` (`#f3f5f4`).

**`marca` (brand, petrol)**

| Step | Hex | On white | On page | Typical use |
|---|---|---|---|---|
| 50 | `#eef6f6` | – | – | icon chips, info `Aviso`, active side-menu item, header menu hover (`action-soft`) |
| 100 | `#dcedee` | – | – | `::selection` |
| 200 | `#bfdcde` | – | – | `linkTexto` underline |
| 300 | `#8fc1c6` | 1.98 | – | selected bar ring (`graficos.tsx`) |
| 400 | `#3d8f9a` | | | unused (not emitted) |
| 500 | `#0e7482` | 5.47 | 5.00 | input focus ring (`marca-500/15`), hover borders, map clusters |
| 600 | `#0b6572` | 6.73 | 6.15 | `action`: primary button, links, focus outline |
| 700 | `#0b5b68` | 7.75 | 7.08 | `action-hover`; icon colour in chips; PDF header (`COR_MARCA`) |
| 800 | `#0a4f5b` | 9.20 | 8.40 | primary button hover |
| 900 | `#08404a` | 11.40 | 10.41 | primary button active, info text, PWA `theme-color` |

**`tinta` (neutrals)**

| Step | Hex | On white | On page | Note |
|---|---|---|---|---|
| 50 | `#f3f5f4` | – | – | `surface-muted`: page background, table header, hover rows |
| 100 | `#e1e6e8` | – | – | inner dividers, neutral pill |
| 200 | `#cdd4d8` | 1.50 | – | `line`: card borders |
| 300 | `#a3acb4` | 2.30 | 2.10 | secondary-button outline, decorative and dashed borders. Never a form-field border |
| 400 | `#66717c` | 4.98 | 4.55 | form-field borders (WCAG 1.4.11), placeholders, small captions |
| 500 | `#56626e` | 6.24 | 5.69 | `ink-muted`: secondary text, labels (most-used colour class) |
| 600 | `#44515e` | 8.13 | 7.42 | |
| 700 | `#2e3a46` | 11.60 | 10.60 | form labels, side-menu text |
| 800 | `#1f2a35` | 14.57 | 13.31 | secondary button text |
| 900 | `#141d26` | 17.03 | 15.55 | `ink`: body text, headings |

**States.** Always paired with text, never colour alone.

| Token | Hex | On white | On page | Pill background (`-suave`) | Pill text on it | Meaning |
|---|---|---|---|---|---|---|
| `alta` | `#1e7b4c` | 5.26 | 4.80 | `#e9f2ed` | 4.61 | positive (apta, concluída) |
| `atencao` | `#8f5b00` | 5.73 | 5.23 | `#f4efe6` | 5.00 | attention (em análise, sem as-built) |
| `baixa` | `#b3372c` | 6.00 | 5.48 | `#f7ebea` | 5.15 | negative (pendente, desativada, erro) |

**Pill recipe:** state text on its opaque `bg-<estado>-suave` background plus a `/25` ring. Do not
use a translucent `bg-<estado>/10` behind state-coloured text: it blends with what is behind it,
and an `alta` pill in a hovered or focused `tabela.linha` row (which turns `tinta-50`) measured
4.22:1 in the browser, below AA. The opaque role keeps 4.61:1 on any background. Translucent
tints remain fine behind dark text (`Aviso`, status strips) and behind icons.

**Semantic roles (`visual.css`).** Aliases only, used by the `cadex-*` CSS and a few TSX classes:

| Role | Resolves to | | Role | Resolves to |
|---|---|---|---|---|
| `surface` | `#fff` | | `action` | `marca-600` |
| `surface-muted` | `tinta-50` | | `action-hover` | `marca-700` |
| `ink` | `tinta-900` | | `action-soft` | `marca-50` |
| `ink-muted` | `tinta-500` | | `on-action` | `#fff` |
| `line` | `tinta-200` | | `alta-suave` · `atencao-suave` · `baixa-suave` | state colour 10% mixed into white, opaque |

**Declared but unused:** `obra-50…700` (amber, `base.css`). `DESIGN.md` says "âmbar para
obras", but the map draws works with Tailwind yellow `#eab308` hard-coded (§2.7).

### 2.3 Scale or semantic: which to write

- **In TSX use the scales** (`tinta-*`, `marca-*`, `alta/atencao/baixa`). Every primitive in
  `ui.tsx` does, and they dominate the codebase (in `.ts/.tsx` class strings: `tinta-500` ×239,
  `tinta-900` ×156, `tinta-700` ×129, while `surface`/`line` ×8 and `ink` ×4).
- **In `visual.css` component classes use the semantic roles** (`var(--color-line)`,
  `var(--color-action)`), as the header, footer and popup CSS do.
- **Do not mix both in one component.** The values are identical, so mixing only hides intent.
- **A new role is an alias, never a new colour:** add `--color-<role>: var(--color-<scale>-<step>)`
  in `visual.css`. A colour that is not in the scales needs an owner decision first.

### 2.4 Figma variables

No Figma library is linked yet (no Code Connect, no `figma.config.json`). When creating one:

- Collection **`CADEX / Primitivas`**: `marca/50…900`, `tinta/50…900`, `estado/alta`,
  `estado/atencao`, `estado/baixa`, with the hex values from §2.2.
- Collection **`CADEX / Semântica`**: `surface`, `surface-muted`, `ink`, `ink-muted`, `line`,
  `action`, `action-hover`, `action-soft`, `on-action`, each aliased to a primitive exactly as in
  the roles table, so a scale change propagates the same way it does in CSS.
- Name variables after the Tailwind token (`marca-600`, `tinta-500`, `alta`) so the
  variable names that `get_design_context` reports map to classes 1:1.
- One light mode only.

### 2.5 Typography

| Role | Classes in use | Source |
|---|---|---|
| Page title `h1` | `font-display text-2xl font-bold leading-tight text-tinta-900 sm:text-3xl` | `Titulo` (`ui.tsx`) |
| Breadcrumb / eyebrow | `text-sm font-medium text-tinta-500` | `Titulo` |
| Section / card title `h2` | `font-display text-lg font-bold text-tinta-900` | `Card`, `SecaoFormulario`, `Dialogo` |
| Body | `text-sm` (body colour is `ink`) | everywhere |
| Field label | `text-sm font-medium text-tinta-700` | `Field` |
| Hint / caption | `text-xs text-tinta-500` | `Field`, `Indicadores` |
| KPI number | `tabular text-2xl font-bold` (+ state colour) | `Indicadores`, `Kpi` |
| Table header | `text-xs font-semibold uppercase tracking-wide text-tinta-500` | `tabela.th` |
| Button | `text-sm font-semibold` | `Button` |

- Families: `--font-sans`, `--font-display` and `--font-mono` are all `'Public Sans Variable'`
  (self-hosted by `@fontsource-variable/public-sans`, weights 100–900), then system fallbacks.
  `font-mono` is therefore not monospaced: fixed-width digits come from `tabular`.
- Global: `h1–h3` letter-spacing 0 and `text-wrap: balance`; `h1` line-height 1.2;
  no `font-feature-settings` on `body` (the `cv02/cv03/cv04/cv11` variants from the reference
  project were removed: rendering Public Sans with and without them gave identical pixels).
- Weights in use: 400, 500, 600, 700. No custom type scale; Tailwind defaults (`text-xs` 12px
  … `text-3xl` 30px).

### 2.6 Radius, elevation, spacing, layering

- **Radius:** controls (buttons, inputs) `rounded-md` (6px; base also sets inputs to
  `.375rem`); data surfaces `rounded-lg` (8px), via the `cartao` utility or `rounded-superficie`
  (`--radius-superficie: .5rem`); pills `rounded-full`; dialog `rounded-xl` (12px). `DESIGN.md`
  caps data cards at 8px. `rounded-xl`/`2xl` also appears in 7 page and component files
  (`ConsultaObrasConteudo`, `LicencaPublica`, `Pendencias`, `DossieEmpresa`, `ObrasDe`,
  `LicencaFicha`, `Dialogo`). Do not copy those into new cards.
- **Elevation:** `--shadow-panel` (0 2px 8px ink 4%) for `cartao`; `--shadow-control`
  (0 1px 3px ink 8%) for map controls; `shadow-sm` on KPI/section cards; `shadow-lg` toast;
  `shadow-xl` drawer; `shadow-2xl` dialog. Print removes card shadows.
- **Spacing:** Tailwind default 4px scale. Card header `px-5 py-4`, body `p-5`; page title
  block `mb-8`; grids `gap-3`/`gap-4`. Staff/portal content `max-w-6xl px-4 py-8 lg:px-8`;
  public header `max-width: 80rem`; footer `max-w-7xl`.
- **Touch targets** (base layer): inputs and selects `min-height: 2.75rem` (44px), buttons
  `2.5rem` (40px), header menu links `2.75rem`.
- **Z-index:** sticky staff top bar `z-30`, mobile drawer `z-40`, skip link `z-50`,
  floating notice `z-[60]`.

### 2.7 Palettes outside the token system

These are hard-coded in TypeScript, so a change to `base.css` does **not** reach them. Keep
them in their modules, never in JSX classes, and keep the brand-coloured ones equal to the
scale step named below:

- **Map base and overlays** (`components/MapaObras.tsx`, `lib/obras.ts`, `lib/redesSigeo.ts`,
  `pages/ConsultaObrasConteudo.tsx` legend data): OSM-like basemap colours, utility networks
  (water `#0284c7`, gas `#c2410c`/`#ea580c`/`#fb923c`…), work categories (public without
  licence `#db2777`, emergency `#b91c1c`, maintenance `#eab308`), licence states
  (`#16a34a`, `#2563eb`, `#9333ea`, `#111827`). Brand-coloured: clusters and programmed works
  `#0e7482` (= `marca-500`); neighbourhood outlines `#0f766e` (Tailwind teal-700, close to but
  not on the scale). Legend swatches in `ConsultaObrasConteudo.tsx` repeat these hexes as
  arbitrary classes (`bg-[#db2777]`). This is the one accepted place for them.
- **PDF documents** (`lib/pdfFolha.ts`, shared by the licence, inspection and company PDFs):
  RGB tuples `COR_MARCA [11,91,104]` = `marca-700`, `COR_TINTA [20,29,38]` = `tinta-900`,
  `COR_CINZA [86,98,110]` = `tinta-500`, `COR_FIO [205,212,216]` = `tinta-200`; font Helvetica
  (jsPDF built-in).
- **PWA chrome:** `index.html` `theme-color` and `manifest.webmanifest` `theme_color` are
  `#08404a` (= `marca-900`).

---

## 3. Component library

React function components with props, no component library (no shadcn, Radix, MUI), no
`clsx`/`cva`, no Storybook. Variants are `Record<Variant, string>` maps of Tailwind classes,
and some primitives are exported **class strings** instead of components. Use counts are
`.tsx` occurrences on 2026-12-08.

| Figma concept | Code | File | Uses | Notes |
|---|---|---|---|---|
| Button primary/secondary/danger | `Button variant` | `components/ui.tsx` | 173 | `type="button"` default; `px-4 py-2.5 rounded-md text-sm font-semibold` |
| Link styled as button | `botaoLink.primary/secondary` | `ui.tsx` | 16 | for react-router `<Link>` |
| Text link | `linkTexto` | `ui.tsx` | 37 | underline `decoration-marca-200` |
| Text input/select/textarea | `inputClass` | `ui.tsx` | 244 | border `tinta-400` (4.98:1), hover `tinta-600`, focus ring `marca-500/15` |
| Form field (label + hint) | `Field` | `ui.tsx` | 146 | wraps the control in `<label>` |
| Data table | `tabela.{moldura,tabela,cabeca,th,linha,td}` | `ui.tsx` | 248 in 14 files | `moldura` must stay `relative` (sr-only overflow) |
| Card / panel | `Card` (`cartao` utility) | `ui.tsx` | 52 | optional `icone`, `action`, `semPadding` |
| Form section card | `SecaoFormulario` | `components/SecaoFormulario.tsx` | 2 | icon chip + title + description |
| Page header | `Titulo` | `ui.tsx` | 16 | trail, `h1`, description, actions |
| KPI tiles, public/portal | `Indicadores` | `components/Indicadores.tsx` | 4 files | no icon, `<dl>`, `flex-col-reverse` (AGENTS.md) |
| KPI tile, staff | `Kpi` | `ui.tsx` | 22 in 4 staff pages | has an icon chip; see §10 |
| Generic pill | `Badge tom` | `ui.tsx` | 39 | `neutro/bom/alerta/ruim` |
| Inscription status pill | `SituacaoBadge` | `components/Situacao.tsx` | 8 | staff, sentence case |
| Public status pill | `SeloSituacao` | `components/SeloSituacao.tsx` | 2 | dot + label, uses `seloPublico` (AGENTS.md) |
| Inline notice | `Aviso tom` | `components/Aviso.tsx` | 4 | `info/atencao/erro/sucesso` |
| Toast / confirmation | `AvisoFlutuante` | `components/AvisoFlutuante.tsx` | 8 | portal, `role="status"`, auto-dismiss 8s |
| Error message | `ErrorNote` | `ui.tsx` | 78 | `role="alert"`, maps Supabase errors to Portuguese |
| Modal | `Dialogo` | `components/Dialogo.tsx` | 6 | native `<dialog>` + `showModal` |
| Empty / loading | `Empty`, `Spinner` | `ui.tsx` | | text; page-level placeholders use `motion-safe:animate-pulse` blocks with `aria-busy` (`ConsultaObrasConteudo`, `LicencaPublica`, `MiniMapaEmpresa`) |
| Public header | `FaixaMarca` via `Cabecalho` | `components/FaixaMarca.tsx`, `Cabecalho.tsx` | | crest, name, nav tabs, access button |
| Staff/portal shell | `CascaLateral` via `Layout`, `PortalEmpresa` | `components/CascaLateral.tsx` | | collapsible sidebar, drawer on mobile |
| Footer | `Rodape` | `components/Rodape.tsx` | | credit, licence and DOI lines (model in `PADROES.md` §3) |
| Charts | `BarrasHorizontais`, `COR_ESTADO` | `components/graficos.tsx` | | HTML/CSS bars, no chart library, value always written |
| Map popup | `.cadex-popup` markup | `MapaObras.tsx` + `visual.css` | | type pill + `<dl>` |

Patterns to copy:

```tsx
// Variant map + template string (no clsx). Source: components/Aviso.tsx
const ESTILO: Record<TomAviso, { caixa: string; icone: 'info' | 'alert' | 'check' }> = {
  info: { caixa: 'border-marca-500/25 bg-marca-50 text-marca-900', icone: 'info' },
  erro: { caixa: 'border-baixa/30 bg-baixa/10 text-tinta-900', icone: 'alert' },
  // …
};
<div role={role} className={`flex items-start gap-3 rounded-lg border p-4 text-sm ${e.caixa}`}>
```

```tsx
// State pill recipe: text colour + opaque -suave background + /25 ring. Source: components/ui.tsx (Badge)
bom: 'ring-alta/25 bg-alta-suave text-alta',
<span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${TOM[tom]}`}>
```

```tsx
// Icon chip used by Card, SecaoFormulario and CascaLateral.
<span className="grid h-9 w-9 flex-none place-items-center rounded-md bg-marca-50 text-marca-700">
  <PublicIcon name={icone} />
</span>
```

```tsx
// Composing a staff page from primitives (pages only compose, per AGENTS.md).
<Titulo trilha="Obras" titulo="Licenças" acoes={<Button>Nova licença</Button>} />
<Card title="Em execução" icone="works" semPadding>
  <div className={tabela.moldura}>
    <table className={tabela.tabela}>
      <thead className={tabela.cabeca}><tr><th className={tabela.th}>Número</th></tr></thead>
      <tbody><tr className={tabela.linha}><td className={`${tabela.td} tabular`}>…</td></tr></tbody>
    </table>
  </div>
</Card>
```

Naming: components, props and class constants are Portuguese (`titulo`, `acoes`, `tom`,
`rotulo`, `semPadding`); `PublicIcon` names and a few legacy props (`title`, `action`) are
English. Follow the file you are editing.

---

## 4. Frameworks, libraries, build

| Concern | Choice (from `package.json`) |
|---|---|
| UI | React `^18.3.1`, function components and hooks; TypeScript `^5.6.2` |
| Routing | react-router-dom `^7.18.7`; every page is `lazy()`-loaded in `App.tsx` |
| Styling | Tailwind CSS `^4.3.3` through `@tailwindcss/vite`; plain CSS in `base.css`/`visual.css` |
| Bundler | Vite `^8.3.5` (Rolldown), `@vitejs/plugin-react`; `build` = `tsc -b && vite build`, sourcemaps on |
| PWA | `vite-plugin-pwa` `^2.0.0`, `generateSW`; registration only in `lib/pwa` (AGENTS.md) |
| Map | `maplibre-gl` `^6.11.2`, `pmtiles`, `@protomaps/basemaps`; self-hosted tiles, glyphs, sprites |
| PDF / QR | `jspdf` + `jspdf-autotable`; `qrcode`; `@zxing/browser` (lazy, `components/qr/`) |
| Data | `@supabase/supabase-js` |
| Tests | Vitest (`src/**/*.test.ts`, node env); Playwright + `@axe-core/playwright` (`e2e/`, `e2e-pwa/`) |
| Hosting | Vercel (`vercel.json`): SPA rewrite, security headers, `camera=(self)` |

Not present: CSS Modules, styled-components/emotion, Sass, PostCSS config, CSS-in-JS,
UI kit, icon package, animation library, chart library, i18n library (UI is pt-BR only).

---

## 5. Assets

- **Location:** `public/`, served from the site root and referenced by **absolute string
  paths** (`<img src="/brasao-niteroi.png">`, `fetch('/brasao-oficial.png')`). No image is
  imported through the bundler, and there is no image optimisation plugin, no `<picture>`,
  no responsive `srcset` and no CDN beyond Vercel's static hosting.
- **Inventory:** `brasao-niteroi.png` (header and sidebar crest, 260×322), `brasao-oficial.png`
  (PDF headers, 500×620, read at runtime into a data URL by `lib/brasao.ts`), PWA icons
  (`favicon-32`, `icon-192`, `icon-512`, `icon-maskable-512`, `apple-touch-icon`),
  `og-brasao.png` (1200×630), `logo-prefeitura-seconser.png`, and `public/mapa/`
  (`niteroi.pmtiles` 8.9 MB, `bairros-niteroi.geojson`, `fontes/` glyphs, `sprites/`).
- **Offline:** the service worker precaches only the files listed in
  `vite.config.ts` `globPatterns` (bundled JS/CSS/woff2 plus named icons and the crest).
  A new public image is not available offline unless it is added there, and API data must
  never be cached (AGENTS.md).
- **Missing files do not 404:** `vercel.json` rewrites every non-`/assets/` path to
  `index.html`, so a wrong asset path returns HTML with status 200. Check that the file exists.
- **Rules for assets coming from Figma:**
  - UI icons become `PublicIcon` paths (§6), never SVG files.
  - Raster images: 8-bit PNG (or WebP if no PWA/PDF consumer needs PNG), at most 2× the
    rendered size, explicit `width`/`height` on `<img>` to avoid layout shift, meaningful `alt`
    (or `alt=""` if decorative).
  - Never commit an MCP `localhost` URL.

---

## 6. Icon system

`src/components/PublicIcon.tsx` is the whole icon system: a `paths` record of 32 single-`d`
SVG path strings drawn on a 24×24 grid, rendered as a stroke icon.

```tsx
export function PublicIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
           <path d={paths[name]} /></svg>;
}
```

- **Names (English camelCase):** `qr switchCamera copy print map works company lock expand
  search check layers arrow home file megaphone user logout menu close sidebar info alert
  calendar clock chart signal settings filter pin`.
- **Usage:** `<PublicIcon name="works" />`; the type is `ComponentProps<typeof PublicIcon>['name']`
  for props that accept an icon. Colour comes from `currentColor`; size from `width`/`height`
  (default 18, 16 in compact controls).
- **Always decorative** (`aria-hidden`). An icon-only button needs `aria-label` on the button
  (see `Dialogo` and `AvisoFlutuante` close buttons).
- **Adding an icon from Figma:** redraw or simplify it to a stroke-only outline on the 24 grid
  with round caps and joins, merge subpaths into one `d` string, add it to `paths` with an
  English camelCase key. Filled glyphs must be converted to outline.
- **Known exceptions:** one inline `<svg>` in `pages/LicencaPublica.tsx` (with stray
  `text-blue-700`); map markers are drawn on canvas (`desenhaMarca` in `MapaObras.tsx`) or
  come from `public/mapa/sprites`. Leave map icons in that pipeline.

---

## 7. Styling approach and responsiveness

- **Methodology:** Tailwind utilities inline in JSX, shared through `ui.tsx` primitives and
  exported class strings. A small set of `cadex-*` component classes in `visual.css` covers
  what utilities express badly: header and menu (`cadex-brand*`, `cadex-menu`, `cadex-access`),
  map popup (`cadex-popup*`), motion (`cadex-toast`, `cadex-dialogo`, `cadex-gaveta`), print
  scopes (`cadex-company-sheet`), container-query sheets (`cadex-work-sheet`).
- **Custom utilities:** `cartao` (defined in both files; the compiled rule ends with radius
  `.5rem`, border `line`, background `surface`, `shadow-panel`) and `tabular`.
- **Global base:** focus ring `:focus-visible` 2px `action`, offset 3px; Tailwind v3 border
  compatibility; pointer cursor on buttons; input radius and min-heights; table header tint;
  smooth scroll with `scroll-margin-top: 2rem` on `[id]`; reduced motion turns off all
  animations and transitions; `@page A4 15mm`.
- **Tailwind v4 syntax in use:** opacity modifiers on custom colours (`bg-alta/10`),
  important suffix (`px-3!`), `shadow-xs`, `outline-hidden`, `max-lg:`/`max-sm:` ranges,
  `last:odd:` stacking. Keep v4 syntax; v3 `!px-3` prefix is wrong here.
- **Breakpoints:** Tailwind defaults, mobile-first: `sm` 40rem (640px, 167 uses), `md` 48rem
  (28), `lg` 64rem (69, plus 40 `max-lg:`), `xl` 80rem (2). `lg` is the structural switch:
  sidebar vs drawer, table vs cards.
- **Header-only media queries** in `visual.css`: `max-width: 39rem` (mobile tabs, lock button),
  `22rem` (320px: drop tab icons), `min-width: 64rem` (single-row header).
- **Container queries:** `.cadex-work-sheet` (`container-type: inline-size`; two columns from
  34rem) because the map sidebar stays narrow on wide screens. Use the same approach for any
  component that lives in a panel of variable width.
- **Tested widths:** `e2e/responsivo.spec.ts` checks 390 and 820 px for horizontal overflow.
  Design and verify at 390, 820 and ≥1280.
- **Print:** company sheet hides header, footer, actions and mini-map; cards lose shadows.

---

## 8. Project structure

```
src/
  main.tsx, App.tsx          entry, router (all pages lazy), auth provider, PWA init
  index.css → base.css, visual.css
  components/                shared UI: ui.tsx primitives, Aviso*, Dialogo, Indicadores,
                             SeloSituacao, SecaoFormulario, CascaLateral, FaixaMarca,
                             Cabecalho, Layout, Rodape, graficos, MapaObras, PublicIcon…
    empresa/                 company page parts (form, documents, dossier, public actions)
    licenca/                 licence page parts (form, fields, plate, validity, conflicts)
    vistoria/                inspection report (form, photos, PDF preview); no AI (AGENTS.md)
    qr/                      lazy QR reader and camera hook
  pages/                     route screens: compose only, no business rules
  lib/                       domain logic, Supabase access, PDF builders, map data, tests
public/                      static assets (§5)
e2e/, e2e-pwa/               Playwright suites (axe, responsive, flows)
supabase/                    migrations, functions
docs/                        decisions, standards (PADROES.md), audits, this file
```

Feature rule (AGENTS.md): pages compose; licence and company parts live in their folders;
shared visual pieces are reused, not re-styled per page.

---

## 9. Verification gates for UI changes

```bash
npm run typecheck && npm run lint && npm test
npx playwright test e2e/acessibilidade-axe.spec.ts e2e/responsivo.spec.ts   # plus the specs of touched screens
npm run build && npm run test:pwa                                            # only if PWA/service worker changed
```

- axe runs WCAG 2.0/2.1 A and AA rules (`acessibilidade-axe.spec.ts`), including text contrast.
  New text must reach 4.5:1 (3:1 for ≥24px or bold ≥18.66px). Use the contrast column in §2.2.
- axe does **not** check non-text contrast (WCAG 1.4.11) nor hover/focus states. Form-field
  borders must reach 3:1 against their background (`tinta-400` does; `tinta-300` does not), and
  pill text must be checked on the row's hover colour too.
- e2e locates elements by role and text (legends, `role="status"`, table rows), so keep
  semantics when restyling.

---

## 10. Known design debt (report it; fix only in a dedicated PR)

Ranked by impact. Each item was verified in source or in the compiled CSS. Resolved on
2026-12-08: the half-blue `marca` scale, the three simultaneous brand colours and the collapsed
`tinta-400 = tinta-500` step (all came from the OKLCH overrides removed from `visual.css`), the
imported-but-unused Public Sans (the system-font override was removed), the `alta` pill at
4.22:1 on hovered rows (now opaque `-suave` backgrounds, 4.61:1) and form-field borders at
2.30:1 (now `tinta-400`, 4.98:1).

1. **Two KPI primitives:** `Indicadores` (no icon, AGENTS.md rule) on public/portal pages and
   `Kpi` (icon chip) on four staff pages (`Empresas`, `Licencas`, `Pendencias`,
   `CruzamentoAnatel`).
2. **Stray raw Tailwind colours:** `text-red-700`/`border-red-200` in
   `components/vistoria/GerenciadorFotos.tsx`, `text-blue-700` in `pages/LicencaPublica.tsx`.
   They should be `baixa` and `marca-*`.
3. **Stale comments:** `base.css` says `cartao` has no shadow and controls use `rounded-sm`;
   neither is true. `AGENTS.md` calls `cadex-toast/-dialogo/-gaveta` keyframes; they are classes
   (keyframes are `cadex-subir`, `cadex-surgir`, `cadex-deslizar`).
4. **Assets:** `brasao-niteroi.png` is 278 KB, 16-bit RGBA, shown at 40–48 px tall.
   `og-brasao.png` and `logo-prefeitura-seconser.png` are not referenced anywhere, and
   `index.html` declares a `summary_large_image` card without an `og:image`.
5. **Unused `obra-*` amber scale** while the map uses Tailwind yellow `#eab308`.
