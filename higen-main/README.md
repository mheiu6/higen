# Higen

Multi-device previewer for local development. Each device panel is a **real browser context** (Playwright + Chromium, Firefox, or WebKit), so layout, media queries and interactions behave exactly as on the target screen. No iframes, no cross-origin restrictions.

![Higen workspace](./docs/screenshot-dark.png)

## Features

- Real rendering per device (iPhone / iPad / Android / MacBook / Windows presets) with mouse, wheel, keyboard and touch-friendly viewports.
- Switch the browser engine between Chromium, Firefox (Gecko), and WebKit (Safari-compatible) for all active device panels.
- Browser-specific frame streaming: Chromium uses CDP screencast (up to 25fps active / 2fps idle); Firefox and WebKit use Playwright screenshot polling (about 10fps active / 2fps idle). Includes CRC32 frame deduplication and automatic offscreen pause.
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
npm run setup      # downloads Chromium, Firefox, and WebKit browser builds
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
| **Browser** | Select Chromium, Firefox, or WebKit. Existing panels reconnect automatically when the engine changes. |
| **Load All** | Open the URL in every panel using the selected browser engine |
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
| `npm run setup` | Download Chromium, Firefox, and WebKit browser builds |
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
- **A browser engine is not installed** – run `npm run setup`, or `npx playwright install firefox` / `npx playwright install webkit` for the missing engine.
- **Port already in use** – set `HIGEN_PORT` for the controller, or stop the conflicting process.
- **Private IPs are blocked** – the controller refuses `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x` and `.local` targets; `localhost` / `127.0.0.1` remain allowed.


## Browser engine notes

- **Chromium** uses the Chromium build and Chrome DevTools Protocol (CDP) screencasting for the low-latency frame stream.
- **Firefox** uses Playwright's Firefox build (Gecko). Because Firefox does not expose Chromium's CDP screencast API, Higen captures JPEG frames through Playwright screenshots while keeping mouse, keyboard, navigation, and page interaction active.
- **WebKit** uses Playwright's WebKit build (Safari-compatible engine), with the same screenshot-stream fallback. This is not the branded Safari application or a physical Apple device.
- Firefox does not support Playwright's `isMobile` context option. Higen still applies the selected viewport and touch capability, but mobile browser chrome and some mobile-specific behavior are not reproduced.
- Install all three browser binaries with `npm run setup`. If a browser fails to launch, run `npx playwright install <chromium|firefox|webkit>` for that engine.
- The Browser selector applies to all panels. Changing it reconnects all currently open panels using the newly selected engine.
