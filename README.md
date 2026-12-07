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

On Windows, you can also double-click `start-higen.bat`; it installs dependencies and browser engines when needed, then starts the app.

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

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Backend + frontend together |
| `npm run dev:server` | Backend only (`HIGEN_PERSIST=1` for a persistent cookie profile) |
| `npm run dev:web` | Frontend only |
| `npm run setup` | Download the Playwright Chromium build |
| `npm run build` | Type-check and build the frontend |
| `npm run lint` | Run oxlint |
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

## Quality Lab (Cross-browser + Responsive + Accessibility)

The workspace toolbar includes **Quality Lab**. Enter your development URL and run the full audit against Chrome/Chromium, Firefox and Safari/WebKit.

The audit:
- Opens the same target in each selected browser engine.
- Sweeps 15 viewport widths from 320px to 1920px.
- Reports horizontal overflow, elements outside the viewport, clipped content and likely overlaps between interactive controls.
- Checks image alt text, heading hierarchy, text contrast (WCAG AA thresholds), accessible names, focusable controls and landmark presence.
- Collects browser console errors and uncaught page errors.
- Includes Higen Agent, which explains the findings and suggests debugging directions.

### Install all browser engines

```bash
npm install
npm run setup
npm run build
npm run dev
```

`npm run setup` installs Playwright's Chromium, Firefox and WebKit browser builds. On Linux, Playwright may also ask for system libraries; run `npx playwright install-deps` if the browser installation reports missing OS dependencies.

### Higen Agent configuration (optional)

Without an AI provider, the Agent still summarizes audit findings locally. To enable source-aware conversational answers using an OpenAI-compatible Chat Completions endpoint, set these environment variables before starting the server:

```bash
Copy `.env.example` to `.env`, then set:

HIGEN_AI_BASE_URL=https://your-provider.example/v1
HIGEN_AI_API_KEY=your-api-key
HIGEN_AI_MODEL=your-model-name
```

The API key stays on the backend and is not sent to the browser. Restart Higen after changing the environment variables. Provider compatibility and model availability depend on the endpoint you configure.

### Audit limitations

- Browser engines are real Playwright browser builds, but Safari/WebKit is a WebKit test engine, not Apple's signed Safari application.
- Contrast checks use computed foreground/background colors and are heuristic for complex backgrounds, gradients, images and transparency.
- Overlap/clipping checks identify suspicious geometry; they cannot prove every control is unusable.
- Higen deliberately does not click arbitrary site buttons during an audit, because a click might submit a form, delete data or trigger a purchase. A button's business logic needs explicit functional tests.
- The Agent proposes fixes; it does not silently rewrite the target website's source files. Use the findings and suggested CSS/JS changes in your editor, then rerun the audit.

### Validation performed for this build

- Server JavaScript syntax checked with Node.js.
- Frontend TypeScript/TSX files transpiled for syntax validation.
- The DOM audit evaluator was smoke-tested in Chromium against a fixture containing horizontal overflow, overlapping controls, a missing image alt, a skipped heading level, low-contrast text and a pointer-blocked control.
- Full `npm run build` and Firefox/WebKit end-to-end runs must be completed on the target machine after `npm install` and `npm run setup`; the build environment used to prepare this archive could not reach the npm registry.
