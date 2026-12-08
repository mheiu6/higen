# Higen — chart

## Product
Higen previews a URL on up to six real device screens side by side, streamed from a local Chromium. Landing page (App.tsx) + workspace (ResponsivePreview.tsx). Server: Node `server/index.mjs` on :8787; frontend Vite :5173.

## Stack and platforms
- Web app. React 19 + Vite, plain CSS (`src/style.css`), TypeScript.
- Platforms: web (desktop + mobile browsers). No native targets.

## Stack identity
- Accent seed `#5b4bff` (brand). Material You 3 token system applied 2026-12-08 (tokens only).
- Typefaces: Plus Jakarta Sans (display) + Inter (body).
- Device-chrome mockups (MacBook frame, macOS traffic lights, skeleton bars) are product illustrations — Keep.

## Top tasks
1. Paste a URL, load it on several device screens at once.
2. Interact with a device pane (click/scroll/type) and inspect layout (audit, measure, styles).

## Brand decisions
- Seed purple is the brand accent; M3 palette is derived from it, never replaced.
- Full-round (pill) buttons on toolbar, URL input and landing CTAs; `--radius-md` menus.
- Dark is the default workspace theme (tokens on `:root`), light via `[data-theme]`.

## Accepted exceptions
- `.overlay-rerun` buttons inside scaled device previews < 24×24 — preview content, not product controls.
- `status-dot` ignore: `.macbook-camera-lens` and `.macos-lights` depict real hardware in illustrations.
- `decorative-pulse` ignore: `.audit-waiting` pulses only while the audit waits for load; has `prefers-reduced-motion` fallback.
- Hero dead zone at large viewports: `.hero { min-height: min(92vh, 860px) }` centered — by design.

## Off limits
- Do not change business logic, data flow, WS protocol, or device wiring.
- Do not change the seed accent or typefaces.

## Visits
- 2026-12-08 15:21 — landing + workspace, `style material-you` (tokens only). See `visits/2026-12-08-1521-landing-workspace.md`.

Visits: on.
