---
name: editorial-scrollytelling-ui
description: >-
  Design system, CSS tokens, layout patterns, and animation mechanics inspired by
  labs.s1d.me/up-eci. Use this skill whenever the user asks to build an editorial,
  civic-data, archival, broadsheet-style, or scrollytelling website with tactile
  paper textures, typewriter/sans/Devanagari typography, scroll-snap canvas
  storytelling, and pure-CSS micro-interactions.
---

# Editorial Scrollytelling UI (`up-eci` Design System)

Use this design system to build **editorial, archival, broadsheet-inspired scrollytelling websites** using pure semantic HTML, modern CSS, and lightweight vanilla JS (or an equivalent component setup) without heavy UI frameworks.

## 1. Visual Identity & Design Tokens (`:root`)

Set `color-scheme: light;` and define these exact CSS variables:

```css
:root {
  color-scheme: light;

  /* Surfaces */
  --paper: #e2e3df;    /* Primary warm archival paper background */
  --sheet: #f8f8f5;    /* Elevated card, tooltip, and form sheet surface */

  /* Ink & Borders */
  --ink: #17181b;      /* Primary text, sharp 1px/1.5px borders, focus outlines */
  --ink-2: #55575e;    /* Secondary labels, captions, nav links, table headers */
  --ink-3: #8a8c92;    /* Muted hints, progress rail baseline, disabled states */

  /* Brand & Tricolor-Inspired Accents */
  --navy: #121641;     /* Display headings, KPI numbers, drop caps, hard button shadows */
  --saffron: #fb8849;  /* Split accent bar, square bullets, callout borders, underlines */
  --saffron-a: rgba(251, 136, 73, 0.32);
  --hi: var(--saffron-a);
  --green: #437248;    /* Primary CTA buttons, numbered method badges, checkmarks */
  --green-2: #3a6340;
  --blue: #3557b7;     /* Positive delta badge */
  --red: #b8402f;      /* Negative delta badge */
  --err: #b3261e;      /* Error text/state */
  --rule: #6f97cf;     /* Ledger/notebook blue accent */
  --rule-a: rgba(111, 151, 207, 0.3); /* Faint row/table horizontal dividers */

  /* 4-Color Highlighter & Nav Hover Cycle */
  --hl-1: rgba(251, 136, 73, 0.4);   /* Saffron */
  --hl-2: rgba(67, 114, 72, 0.3);    /* Green */
  --hl-3: rgba(242, 226, 53, 0.75);  /* Yellow */
  --hl-4: rgba(120, 174, 235, 0.45); /* Sky Blue */

  /* Typography */
  --type: "Courier Prime", "Courier New", ui-monospace, monospace;
  --sans: "Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --deva: "Tiro Devanagari Hindi", "Noto Serif Devanagari", "Nirmala UI", serif;

  /* Layout & Gutters */
  --gut-l: max(16px, env(safe-area-inset-left, 0px));
  --gut-r: max(16px, env(safe-area-inset-right, 0px));
  --col: clamp(330px, 31vw, 440px);
}
```

### Tactile Paper Grain Overlay (`.grain`)
Overlay the entire viewport with a non-interactive SVG fractal noise texture:
```css
.grain {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 40;
  opacity: 0.32;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .09 0 0 0 0 .09 0 0 0 0 .1 0 0 0 -1.6 1.05'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
```

## 2. Typography Scale & Rules

Load Google Fonts: `Courier Prime` (400, 700), `Public Sans` (400, 500, 600, 700), and `Tiro Devanagari Hindi` (400) when bilingual Hindi/Devanagari copy is used.

- **Body**: `font: 400 17px/1.55 var(--sans); -webkit-font-smoothing: antialiased; color: var(--ink); background: var(--paper);`
- **Selection**: `::selection { background: var(--hi); }`
- **Focus**: `:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }`
- **Hero Display (Bilingual / Primary)**:
  - Devanagari `h1`: `400 clamp(40px, 5.2vw, 74px)/1.08 var(--deva); letter-spacing: -0.01em; color: var(--navy);`
  - Typewriter `h2`: `700 clamp(22px, 2.4vw, 32px)/1.15 var(--type); letter-spacing: -0.03em; color: var(--ink);`
  - Short-height desktop tweak (`@media (min-width: 761px) and (max-height: 820px)`): scale down `h1` to `clamp(34px, 3.5vw, 46px)` and `h2` to `clamp(20px, 1.9vw, 24px)`.
- **Scrollytelling Heading (`.col h3`)**: `700 clamp(28px, 2.7vw, 38px)/1.05 var(--type); letter-spacing: -0.04em; color: var(--navy);`
- **KPI Figures (`.num`)**: `700 clamp(34px, 3.6vw, 50px)/1 var(--type); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; color: var(--navy);`
- **Editorial Section Heading (`.part > h2`)**: `700 clamp(30px, 3.6vw, 48px)/1.05 var(--type); letter-spacing: -0.04em; color: var(--navy);`
  - Precede with a two-tone split bar: `::before { content: ""; display: block; width: 54px; height: 5px; background: linear-gradient(90deg, var(--saffron) 50%, var(--green) 50%); margin-bottom: 16px; }`
- **Newspaper Drop Cap**: `.cols3 p:first-child::first-letter { float: left; font: 700 64px/0.8 var(--type); margin: 6px 8px 0 0; color: var(--navy); }`
- **Metadata & Table Headers**: `11.5px`–`13px` `var(--type)`, uppercase with `letter-spacing: 0.05em`–`0.06em` and `font-variant-numeric: tabular-nums`.

## 3. Page Architecture & Layout Patterns

1. **Fixed Masthead (`header.mast`, `z-index: 30`)**:
   - Top bar with `background: linear-gradient(var(--paper) 70%, rgba(226, 227, 223, 0))` (no `backdrop-filter`).
   - Left: Brand logo + uppercase monospace slug (`DATA RELEASE · ...`).
   - Right: Inline nav links cycling `--hl-1` through `--hl-4` on `:hover` (`nth-child(4n+1..4)`), plus a solid `--green` CTA button.
2. **Cover Section (`#s0.cover`)**:
   - 2-column grid (`minmax(0, 1fr) minmax(0, 1.05fr)`).
   - Left (`.front`, `max-width: 620px`): `.dateline` (`border-top: 3px double var(--ink); border-bottom: 1px solid var(--ink)`), hero headings, `.dek` (`max-width: 56ch; text-wrap: pretty`), `.files` download rows (`grid-template-columns: 1fr auto auto` with `--rule-a` bottom borders), and `.also` quick links.
   - Right: Open viewport showing the interactive `<canvas>` visual behind `main#story` (`pointer-events: none` on story wrapper, `pointer-events: auto` on `.stop > *`).
3. **Full-Viewport Thesis Section (`.basics`, `z-index: 3`)**:
   - Opaque `--paper` background covering the canvas.
   - 2-column grid (`minmax(0, 1.25fr) minmax(0, 0.9fr); gap: 0 5vw; align-content: center`).
   - Left: 4 numbered thesis statements (`clamp(21px, 2.15vw, 31px)` navy Courier Prime) with bilingual/secondary subtitles and animated `<mark class="m1..m4">` highlights.
   - Right (`.so`): Editorial context + `.sig` callout (`border-left: 3px solid var(--green); padding-left: 10px`).
4. **Scroll-Snap Scrollytelling (`html { scroll-snap-type: y mandatory }`)**:
   - Each `.stop` is `height: 100svh; scroll-snap-align: start; scroll-snap-stop: always;`.
   - Floating right column (`.col`): `position: absolute; right: var(--gut-r); top: 50%; width: var(--col); transform: translateY(-54%);`.
   - Top `.when` bar (`border-top: 3px double var(--ink)`), heading, prose, `.num`, `.delta.up` / `.delta.dn` badge, `.gap` notice (`border-left: 3px solid var(--saffron)`), or `.key` gradient legend.
   - Fixed bottom progress rail (`nav#rail`, `z-index: 20`): fades in (`.rail.on`) during map/canvas stops, showing milestone icons/buttons, active translucent halo (`--hl-1`..`--hl-4`), and a `3px` `--ink` progress `.fill` over a `1px` `--ink-3` track.
5. **Long-Form Editorial & Form Document (`#doc`)**:
   - **3-Column Prose (`.cols3`)**: Newspaper columns (`break-inside: avoid-column`).
   - **Spec Tables (`.spec`)**: `border-collapse: collapse`, `1px solid var(--ink)` header underline, `--rule-a` row borders, inline horizontal progress bars.
   - **2-Column Ordered Method List (`.method`)**: CSS counter badges (`22px` circle, `border: 1px solid var(--green); color: var(--green)`).
   - **2-Column Limits List (`.limits`)**: `7px × 7px` `--saffron` square `::before` bullets.
   - **Request Sheet (`.form-sheet`)**: `--sheet` (`#f8f8f5`) card with 2-column CSS grid form, transparent underline inputs (`border-bottom: 1.5px solid var(--ink)`), custom `appearance: none` `<select>`, custom `18px × 18px` checkboxes with `clip-path` `--green` checkmark, and tactile submit button.
   - **Footer (`footer.foot`)**: `border-top: 3px double var(--ink); display: flex; justify-content: space-between;`.

## 4. CSS Animations & Micro-Interactions

Use pure CSS transitions and `IntersectionObserver` (adding `.on` / `.seen` classes):

1. **Staggered Column Reveal (`.js .stop .col > *`)**:
   - Hidden: `opacity: 0; transform: translateY(16px);`
   - Active (`.stop.on`): `opacity: 1; transform: none;`
   - Transition: `opacity 0.9s cubic-bezier(0.22, 0.61, 0.36, 1), transform 1.1s cubic-bezier(0.16, 1, 0.3, 1);`
   - Stagger delays: `0.12s`, `0.22s`, `0.32s`, `0.42s`, `0.52s`.
2. **Highlighter-Pen `<mark>` Sweep**:
   ```css
   .basics mark {
     background: linear-gradient(var(--mk), var(--mk)) 0 88% / 0% 42% no-repeat;
     color: inherit;
     transition: background-size 0.8s cubic-bezier(0.22, 0.61, 0.36, 1);
   }
   .basics.on mark,
   .basics.seen mark {
     background-size: 100% 42%;
   }
   ```
3. **Tactile Offset-Shadow Buttons (`.btn`, `button.go`)**:
   - Rest: `background: var(--green); color: #fff; border: 1.5px solid var(--green); border-radius: 2px; box-shadow: 2px 2px 0 var(--navy); transition: transform 0.1s, box-shadow 0.1s;`
   - Hover: `transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--ink);`
4. **Tooltip Pop (`.tip`)**:
   - `background: var(--sheet); border: 1px solid var(--ink); box-shadow: 4px 4px 0 rgba(23, 24, 27, 0.12); opacity: 0; transform: translateY(4px); transition: opacity 0.15s, transform 0.15s;` -> `.tip.on { opacity: 1; transform: none; }`.
5. **KPI Number Tweening**: Interpolate numeric values on `requestAnimationFrame` with `toLocaleString("en-IN")` (or locale-appropriate `tabular-nums`) when switching stops.

## 5. Responsive Breakpoint (`@media (max-width: 760px)`)

- **Masthead**: Hide `.slug` and secondary nav links; keep brand logo + primary `Download` CTA.
- **Cover (`#s0`)**: Collapse to single column; compact `.file` rows.
- **Thesis (`.basics`)**: Collapse to `grid-template-columns: 1fr; align-content: start; padding-top: 72px;`.
- **Scrollytelling**: Set `--col: auto`, place the `<canvas>` visual in the top half of the viewport and `.col` in the bottom half, and shorten `.rail` labels to compact year/step tokens.
- **Editorial & Form**: Collapse `.cols3`, `.spec` pairs, `.method`, `.limits`, and `.form-sheet` grids to 1 column.
