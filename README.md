# Higen

Multi-device previewer for local development. Each device panel is a **real browser context** (Playwright + Chromium), so layout, media queries and interactions behave exactly as on the target screen. No iframes, no cross-origin restrictions.

![Higen workspace](./docs/screenshot-dark.png)

## Features

- Real rendering per device (iPhone / iPad / Android / MacBook / Windows presets) with mouse, wheel, keyboard and touch-friendly viewports.
- CDP `Page.startScreencast` stream with active/idle frame-rate tiering (25fps active / 2fps idle), CRC32 frame deduplication, `OffscreenCanvas` worker decoding, and automatic offscreen pause.
- **Scroll sync** and **Click + Scroll sync** across panels.
- Back, Forward and Reload for every panel at once.
- Collapsible toolbar (`H`) and `D` debug stats (FPS, CPU, RAM).
- Dark / light theme (remembered).
- Device selection and URL are remembered between sessions.
- Guards against `file://` and private-network URLs.
- Max 6 concurrent devices.

## Requirements

- Node.js 20 or newer
- ~1 GB free RAM per device panel (3 panels ≈ 3 GB is comfortable)
- Windows, macOS or Linux

## Install

```bash
git clone <your-repo-url>
cd higen
npm install
npm run setup      # downloads the Chromium build used by Playwright (~150 MB, once)
```

## Run

```bash
npm run dev
```

Then open <http://localhost:5173>.

`npm run dev` starts both processes:

| Process | Port | Purpose |
| --- | --- | --- |
| `dev:server` | 8787 | Playwright controller, device lifecycle, WebSocket frame stream |
| `dev:web` | 5173 | Vite + React UI (proxies `/api` and `/ws` to the controller) |

Enter the URL of the site you are developing, e.g. `http://localhost:3000`, and press **Load All**.

## Using it

| Control | Meaning |
| --- | --- |
| **Load All** | Open the URL in every panel |
| **Back / Next / Reload** | Navigation applied to every panel |
| **Devices (N/6)** | Open popover to add or remove panels (max 6) |
| **Off / Scroll / Click+Scroll** | Sync mode between panels |
| **Bezel On/Off** | Toggle realistic device frames |
| **Light / Dark** | Toggle theme |
| **Hide (`H`)** | Collapse toolbar to a compact floating pill |
| **`D` (or `Alt+D`)** | Toggle per-device debug stats (FPS, CPU, RAM) |

Panels are focused by clicking. Keyboard input goes to the focused panel.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Backend + frontend together |
| `npm run dev:server` | Backend only |
| `npm run dev:web` | Frontend only |
| `npm run setup` | Download the Playwright Chromium build |
| `npm run build` | Type-check and build the frontend |
| `npm run lint` | Run oxlint |

## Architecture

```
server/index.mjs        HTTP API (/api/health, /api/device/open, /api/device) + WebSocket (/ws)
   Device               one BrowserContext per panel; navigates, relays input, captures frames
src/ResponsivePreview.tsx   canvas per panel, pointer/keyboard relay, sync logic
src/App.tsx             landing page and view switching
src/style.css           theme tokens and workspace styles
```

Frames are streamed as JPEG over WebSocket; each panel paints into its own `<canvas>`, so panels can be scaled by CSS without affecting the emulated viewport.

## Troubleshooting

- **"Backend unreachable"** – the controller is not running; check that `npm run dev` did not fail on port 8787.
- **Blank panels** – the target page may be blocking scripts or slow to load; press **Reload**.
- **`Chromium is not installed`** – run `npm run setup`.
- **Port already in use** – set `HIGEN_PORT` for the controller, or stop the conflicting process.
- **Private IPs are blocked** – the controller refuses `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x` and `.local` targets; `localhost` / `127.0.0.1` remain allowed.
