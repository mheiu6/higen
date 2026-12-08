# Visit 2026-12-08 15:21 — landing + workspace (style material-you)

## Scope
- Screens: landing (App.tsx) + workspace (ResponsivePreview.tsx), `src/style.css`.
- Top tasks: paste a URL and see it rendered on several device screens at once; inspect/audit layout.
- Command: `style material-you` (tokens only — palette, shape, type scale, elevation; no layout, no structure changes).

## Direction (approved by user)
1. Derive a full M3 tonal palette in OKLCH from the existing seed `#5b4bff` (brand kept).
2. Map all `--lp-*` (landing) and `--hi-*` (workspace) tokens onto M3 roles; hex lives only in token blocks.
3. M3 shape scale (`--radius-xs…full`); full-round for toolbar/URL/CTA buttons, `--radius-md` for menus.
4. M3 type scale for hero (57/1.12) and section titles (32/1.25).
5. Neutral shadows + on-accent tokens replacing bare `#fff` on filled controls.

## Changes
- `src/style.css` only. Token remap to M3 roles (light + dark), `--lp-on-accent`/`--hi-on-accent` added, 5 filled controls switched to on-accent text, M3 radius/shape scale, hero/section type scale, neutral shadow tokens, `overflow-x: clip` on `.page-wrapper` (fixes a 9px horizontal overflow at 375px).
- Touch targets: `.device-actions button` min 24×24, `.kb-toggle` height 24px (real product controls; small `.overlay-rerun` buttons inside scaled previews are preview content — accepted).

## Verification
- `npm run build` OK, `npm test` 15/15, `tsc -b` OK.
- Detector (`.agents/skills/unslop-anything/scripts/detect.js`): 0 findings.
- `record.js --check`: wiring intact — 10/10 links, 133/133 handlers, ids/routes/files unchanged.
- Probe of 16 width×theme combos (375/768/1280/1920 × light/dark): no horizontal scroll anywhere (landing 375 previously overflowed 9px).
- Zoom 200%: no horizontal scroll.
- Small-target probe at 1280 and 375: no product controls under 24×24 (only `.overlay-rerun` inside scaled previews — accepted exception below).
- After-screenshots at 1280 and 375, light and dark, eyeballed: M3 tonal surfaces, full-round buttons, dark theme consistent.

## Fresh-look sub-agent
Given only the 4 after screenshots + one-line product description. Verdict: landing reads as its own product, not a template; workspace genre-typical (multi-browser preview tools) but not generic-SaaS. Its concrete complaints were triaged: all were probe artifacts (100% zoom with clipped panes, 2 fake devices so "Devices (3/6)", spinner centered on the device viewport which aligns at Fit) or deliberate brand/illustration choices (skeleton mockup, two distinct EN chips: keyboard layout vs browser locale), or out of the approved tokens-only scope (hero dead zone = 92vh hero, by design). No fix batch needed.

## Not checked
- Performance not profiled (no claims made).
- Screen-reader walk and full keyboard walk not performed.

## Score
Layout/Critical: none open. Visual coherence: improved (single M3 system, contrast ≥4.5 on all key pairs). No regressions found.

## Accepted exceptions
- `.overlay-rerun` buttons inside scaled device previews are < 24×24 — they depict the previewed page's controls (content, not product controls).
- `config.json` ignores stand: `status-dot` (mock MacBook webcam + macOS traffic lights in illustrations), `decorative-pulse` (audit-waiting loading pulse, has reduced-motion fallback).
