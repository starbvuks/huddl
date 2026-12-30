# How the best product sites lay out, set type and tilt screenshots

Live-checked 2026-12-29 against the pages below. Huddl measurements describe
the Signal page before the redesign at commit `70ead8c`. This is the input for job 0525 (Claude, Signal redesign)
and  b31f (Kimi, captures). It does not replace `site/REFERENCES.md`; that file picks
references, this one gives the measurable layout/type/tilt values behind them.

## What the live pages actually do

| Site | Layout move worth copying | Type, measured in the live HTML/CSS | Product shot treatment |
|---|---|---|---|
| Synara — https://www.trysynara.com/ | Small claim, then proof by association directly under it: “Works with Claude Code, Codex, Cursor and 7 more”, sponsors, then one big window. Sections are single statements, no numbering: “Ten agents, one window.” / “From first prompt to merged PR.” / “Local-first by design.” | H1 is Inter, **normal weight**, `2.25rem → 2.875rem → 3.625rem`, `leading 1.07–1.08`, `tracking −0.04em`, `max-w 11.75em`. Geist Mono only for code/labels. The product window, not the headline, is the loud thing. | Flat, full-width, legible window. No tilt on the hero shot; it wins by size and by being the real UI at readable scale. |
| Paseo — https://paseo.sh/ | Claim → product scene on a stage with inline 3D tilt values (resting state unverified, see next column) → “Everything on your desktop is on your phone”. Desktop and phone mocks share one stage instead of separate flat cards. | Geist Variable + Plus Jakarta Sans Variable. H1 `text-4xl → md:text-6xl`, semibold, `leading 1.02–1.05`, `tracking −0.025em`. | **Tilt values present in live inline HTML:** wrapper `perspective:1600px`, a panel `transform:rotateY(18deg) scale(0.95)`, other mocks at `scale(0)`. Those inline styles prove the values exist in the page, but they do **not prove** that 18deg is the resting angle after motion ends — verify the rendered end state in a browser before copying it as a settled-at-angle pattern. The mocks are DOM, not pictures, so tilted text stays vector-sharp. |
| Linear — https://linear.app/ | Title set as staggered lines (each line a span with its own delay), then the product window with glow. Later sections are alternating large statements with close-up UI, not a 3-col grid. | Display sans via CSS variables (`--font-monospace` only for code); modest headline sizes, tight leading. Homepage CSS we fetched exposes almost no transforms — the polish is in spacing, glow and type, not effects. | Flat windows, cropped close. No 3D tilt; depth comes from shadow/glow and overlap of the next section. |
| Raycast — https://www.raycast.com/ | Short declarative section headlines: “It’s not about saving time.” / “Don’t repeat yourself.” One idea per screen, product doing the explaining. | Inter for headings (`interHeading` face) with **Instrument Serif** loaded for italic accent words; Geist Mono for labels. Restraint is the point: one serif word carries the elegance. | 285 transform declarations in the homepage CSS (the most of any page checked) — motion/titling is built around live UI, many small moves, not one poster tilt. |
| Attio — https://attio.com/ | H1, then product, then statement sections (“The intelligent system that never sleeps.”) where the sentence continues into the visual instead of a subheading block. | `interDisplay` semibold, `font-size:clamp(64px, calc(16px + 5.333svh), 80px)`, `line-height:0.95`, `letter-spacing:clamp(-2.4px,…,−1.28px)`. Tiempos Text/Serif faces exist for editorial moments; JetBrains Mono for evidence. | Large washed product window first, detailed views after scroll. Cap is 80px — display type never outruns the product. |
| Bloom — https://bloom.security/ | Editorial serif headline over composed product frames on a tinted field (see also `site/REFERENCES.md` §6). | DM Sans / Plus Jakarta Sans body, Libre Baskerville serif for display lines, IBM Plex Mono for labels. | Real tables in matching rounded frames on a blush field — presentation makes flat UI look sculptural without redrawing it. |

Zero (https://zero.inc/) returned HTTP 429 on the check; its pattern is covered in
`site/REFERENCES.md` §5 and was not re-measured here.

## Signal before the redesign (commit `70ead8c`)

- Display face is **Archivo at `font-stretch:62%`**, H1 `min(214px,14.86vw)`, `line-height:.82`,
  `letter-spacing:-.035em`; H2 `clamp(42px,5.5vw,82px)`, `line-height:.92`. No reference above
  uses a condensed poster face or a 214px headline. This is the “main font for headings I hate”.
- The hero shot was **flat and untilted**: `site/index.html:59` is `<div class="win rise">`
  around `shots/hero.webp` (2880×1800) — `.rise` is a translateY entrance, no rotation.
  The tilt keyframe `@keyframes turn` (`perspective(1700px) rotateY(var(--ry,-8deg))
  rotateX(4deg) scale(.95)` → `rotateY(0)`) applies only to **later scenes** (`.turn`,
  `site/site.css:102–105`), as a scroll entrance that ends flat. So the weak hero cannot
  be explained by a tilted WebP: capture/composition quality is one issue, and angling is
  a separate proposal (below), not an existing hero bug.
- Sections still read as claim + subclaim + card grid to the eye, even where the numbering was
  removed: the rhythm repeats at the same width. The references vary width and put the visual first.

## Spec Claude can build from (0525) and Kimi can shoot for (b31f)

### Type — replace the poster face, keep the yellow

- Display: Geist (already loaded) at weight 500–600, or Inter if Geist reads generic in situ.
  **Drop Archivo condensed for headings.** Keep Archivo, if at all, only for the giant closing word.
- Sizes: hero `clamp(44px, 5vw, 64px)`, leading `1.0–1.05`, tracking `−0.025em` to `−0.04em`,
  `max-w: 11–13em`, left-aligned or centred consistently — not both.
- Section statements: `clamp(32px, 3.4vw, 48px)`, same face/weight, one sentence, no kicker above it.
- Optional Raycast move: italicise **one word per headline** in Instrument Serif (load it; it is
  free and small at one weight). Do not set whole headlines in serif.
- Mono (Geist Mono, already loaded) only for: numbers, labels under shots, evidence lines.
  Numbers in tabular figures in the sans, never in the display face.

### Layout — kill the repeated template

- No numbered kickers, no “small label / big heading / paragraph / 3 cards” repeated at one width.
  Rhythm instead: **statement (left, narrow) → full-bleed visual → annotation pins on the visual**
  (the Mecka/Bloom pattern already in `site/REFERENCES.md`), then one section that breaks the
  pattern entirely (poster scale or a single huge number from job c318).
- Under the hero CTAs, put the “works with” row (Synara pattern): **Claude, Codex, Cursor, Kimi
  and OpenCode** — the sign-ins Huddl actually has (`README.md:7`; provider labels in
  `src/providers.mjs:2331–2335`). It costs one line and replaces a features strip. Grok and
  Muse Ember appear in example rooms, but they are **not sign-ins** and must not be listed
  as providers in this row; if a demo names the participants, label the row as the example,
  not as what you can sign in with.
- Stats (c318’s job) should sit **inside** the scene they prove — a counter, a timer, “44 of 60”
  pinned to the chart — not in a separate numbers grid that looks like every other SaaS page.
- Each visual 70–100% of content width, cropped close enough that its text is readable at 1024px.
  If text needs a caption to be understood, the crop is wrong.

### Tilt — settle at the angle, and tilt DOM not pixels

- Hero only, as our design choice (not a proven Paseo resting state — see the table): wrapper
  `perspective: 1400–1600px`; panel *resting* at `rotateY(14deg) rotateX(4deg) scale(0.95)`
  (Paseo's inline HTML contains 18deg/1600px values to verify in the rendered page),
  `transform-origin: 50% 50%`, entering from `rotateY(24deg) scale(0.9)` over ~0.9s.
  **Do not animate to 0deg** — that is the original `.turn` behaviour on later scenes.
- Tilting a raster `.webp` would soften it — a risk of this proposal, not an explanation of
  the original hero, which was flat (`.win.rise`) and weak for capture/composition reasons.
  Either (a) rebuild the hero scene as live DOM (Paseo/Raycast do this), or (b) capture at 3× the
  displayed size and downscale under the tilt. Kimi (b31f): shoot the hero window at ≥2400px wide
  with the room’s own artwork visible, empty margins clipped in the editor, not in CSS.
- Second window (phone or map) tilted the opposite way at `rotateY(-10deg)`, overlapping the hero
  by ~8% of its width, shares the same shadow plane. One shadow, one light direction, no card borders.
- Below 620px: flatten everything (`rotateY(0)`) — tilted text at phone width is unreadable,
  which is the same failure as the original phone crops. The narrow capture (b31f) stays flat.
- Respect `prefers-reduced-motion`: settle directly at the resting angle, no entrance move.

### What to delete

- Archivo condensed as the heading face; any remaining `01/02/03` or kicker-label section headers.
- Feature cards for basic capabilities (stats belong to c318; if a feature fits in a 3-col grid
  unchanged, it is not distinctive enough for a section).
- The separate “numbers” section if its figures can live inside the scenes (decide with c318).

## Sources

All URLs above fetched live in this session (2026-12-29): homepage HTML for headings/classes,
homepage CSS bundles for `font-family`, `@font-face`, sizes and transform counts; Paseo’s
`perspective:1600px` / `rotateY(18deg) scale(0.95)` values are inline styles in its live HTML,
which does not prove they are the resting state after motion ends.
Huddl values from `site/site.css:3–5,25–30,102–105`, `site/index.html:59`, `README.md:7` and
`src/providers.mjs:2331–2335` at commit `70ead8c`.
