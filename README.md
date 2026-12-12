# Higen

Multi-device previewer for local development. Each device panel is a **real browser context** (Playwright + Chromium / Firefox / WebKit), so layout, media queries and interactions behave exactly as on the target screen. No iframes, no cross-origin restrictions.

![alt text](<Screenshot 2026-12-12 223100.png>)
## Features

- Real rendering per device (iPhone / iPad / Android / MacBook / Windows presets) powered by Playwright (**Chromium, Firefox, and WebKit**), with mouse, wheel, keyboard, and touch-friendly viewports.
- CDP `Page.startScreencast` stream with active/idle frame-rate tiering (25fps active / 2fps idle), CRC32 frame deduplication, `OffscreenCanvas` worker decoding, and automatic offscreen pause.
- **Scroll sync** and **Click + Scroll sync** across panels.
- **Layout Audit** per device (overflow, contrast, etc.) with element highlighting and optional **AI CSS Fixer** (powered by Gemini via `GEMINI_API_KEY`).
- **Engine Diff** & **Screenshot Baselines** for cross-engine and visual regression comparison.
- **Virtual Keyboard** (iOS / iPadOS / Android) and UI localization in 4 languages (`EN`, `VI`, `DE`, `ZH`).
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
npm run setup      # downloads Chromium, Firefox, and WebKit for Playwright (once)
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
| **← / → / ⟳** | Back, forward and reload applied to every panel |
| **Devices (N/6)** | Open popover to add or remove panels (max 6) |
| **Add device…** | Create a custom device (name, width, height, DPR, mobile/tablet/desktop) — saved in your browser and exportable |
| **Save (💾)** | Write the current workspace (URL, open devices, custom devices) to `.higen.json` |
| **Sync icons** | Off — Scroll sync — Click + scroll sync between panels |
| **Sun / Moon** | Toggle light / dark theme |
| **Rotate (⟳ per panel)** | Swap portrait ↔ landscape without closing the panel |
| **Keyboard icon per panel** | Toggle the virtual keyboard |
| **⋯ per panel** | Color-scheme emulation (auto/light/dark) and network throttling (online/3G/offline) |
| **Hide (eye icon, `H`)** | Collapse toolbar to a compact floating pill |
| **`D` (or `Alt+D`)** | Toggle per-device debug stats (FPS, CPU, RAM) |

Panels are focused by clicking. Keyboard input goes to the focused panel.

## Team config (`.higen.json`)

Click the Save button in the toolbar to write the current workspace — URL, open devices and custom devices — to `.higen.json` next to `package.json`. Commit it: teammates who clone the repo start with the same devices and URL. Individual UI state (theme, zoom, sync mode) stays local to each browser.

## Persistent profile (cookies that survive restarts)

By default each panel is an isolated context and all cookies are wiped when the server stops. Run with a persistent profile to keep logins between sessions:

```bash
# Windows (PowerShell)
$env:HIGEN_PERSIST='1'; npm run dev

# macOS / Linux
HIGEN_PERSIST=1 npm run dev
```

The profile lives in `.higen-profile/` (git-ignored). Note: in this mode all panels share one browser context, so a login performed in one panel is shared by the others — handy for testing an authenticated app on multiple screens at once.

## Cloudflare — honest limits

Higen drives a real, stock Chromium (not a stealth-patched one). It reports a consistent device identity (UA + client hints aligned per panel) and, if a mobile profile gets stuck in a Cloudflare challenge, it retries that panel with a desktop identity while keeping the mobile viewport. That is enough for many challenge loops, but **Higen does not bypass Cloudflare or any anti-bot system**, and sites that fingerprint TLS or run aggressive bot detection may still block it. Use it for developing and testing your own sites.

## AI CSS Fixer (optional)

To enable the **"Fix with AI"** button in the Layout Audit panel, set your Gemini API key in `.env` next to `package.json` (or as an environment variable):

```env
GEMINI_API_KEY=your_api_key_here
# Optional: override the default model list
# GEMINI_MODEL=gemini-3-flash-preview
```

> **Note:** `.env` is not ignored by `.gitignore` in this repo—avoid committing real API keys to a public repository. Restart the server after updating the key. The key stays server-side and is never exposed to the browser.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Backend + frontend together |
| `npm run dev:server` | Backend only (`HIGEN_PERSIST=1` for a persistent cookie profile) |
| `npm run dev:web` | Frontend only |
| `npm run setup` | Download Playwright browsers (Chromium, Firefox, WebKit) |
| `npm run build` | Type-check and build the frontend |
| `npm run preview` | Preview the production frontend build |
| `npm run lint` | Run oxlint |
| `npm run test` | Run unit tests (`node --test tests/`) |
| `npm run mcp` | Start the MCP server (stdio) for AI agents |

## Architecture

```
server/index.mjs        HTTP API (/api/health, /api/device/open, /api/device) + WebSocket (/ws)
   Device               one BrowserContext per panel; navigates, relays input, captures frames
src/ResponsivePreview.tsx   canvas per panel, pointer/keyboard relay, sync logic
src/App.tsx             landing page and view switching
src/style.css           theme tokens and workspace styles
```

Frames are streamed as JPEG over WebSocket; each panel paints into its own `<canvas>`, so panels can be scaled by CSS without affecting the emulated viewport.

## MCP Server (AI agents)

Higen ships a Model Context Protocol server (`server/mcp.mjs`) so agents such as Cursor or Claude Desktop can drive the device panels directly. It requires the Higen backend to be running (`npm run dev`).

Register it in your MCP client, or add `.mcp.json` (already included in this repo) to your project:

```json
{
  "mcpServers": {
    "higen": {
      "command": "node",
      "args": ["server/mcp.mjs"],
      "env": { "HIGEN_URL": "http://127.0.0.1:8787" }
    }
  }
}
```

Set `HIGEN_URL` if the controller runs on a different port (`HIGEN_PORT`).

### Tools

| Tool | Description |
| --- | --- |
| `higen_health` | Check the controller is alive and how many panels are open |
| `higen_devices` | List open panels (id, size, mobile flag, URL) |
| `higen_open_url` | Open/navigate a panel with a device spec (width, height, mobile) |
| `higen_navigate` | back / forward / reload on a panel |
| `higen_screenshot` | PNG screenshot of a panel, returned as an image |
| `higen_evaluate` | Run JavaScript in the page (inspect CSS, layout, DOM) |
| `higen_close` | Close a panel and free its browser context |

A typical agent loop: `higen_open_url` → `higen_evaluate` (e.g. `getComputedStyle(document.querySelector("h1")).fontSize`) → `higen_screenshot` to visually verify responsive layout — no browser needed on the agent's side.

## Troubleshooting

- **"Backend unreachable"** – the controller is not running; check that `npm run dev` did not fail on port 8787.
- **Blank panels** – the target page may be blocking scripts or slow to load; press **Reload**.
- **`Chromium is not installed`** – run `npm run setup`.
- **Port already in use** – set `HIGEN_PORT` for the controller, or stop the conflicting process.
- **Private IPs are blocked** – the controller refuses `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x` and `.local` targets; `localhost` / `127.0.0.1` remain allowed.
