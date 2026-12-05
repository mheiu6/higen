# AGENTS.md

Guidance for AI coding agents working in this repository (**Higen** — multi-device remote-browser previewer).

## Architecture & Directory Structure

This project uses `"type": "module"` in `package.json` and splits frontend and backend into two directories:

- **`src/` — Frontend (React 19 + TypeScript + Vite)**
  - `src/main.tsx`: Application entry point mounting `<App />`.
  - `src/App.tsx`: Landing page, theme (`light` / `dark`), and view switching (`landing` / `app`).
  - `src/ResponsivePreview.tsx`: Main multi-device workspace, canvas panels, pointer/keyboard relay, and cross-device sync logic.
  - `src/DeviceChrome.tsx`: Device bezel, shell, and notch/safe-area chrome.
  - `src/VirtualKeyboard.tsx`: Emulated mobile virtual keyboard component.
  - `src/CheckPanel.tsx` & `src/checkpanel.css`: UI panel displaying responsive check results.
  - `src/devices.ts`: `DevicePreset` types, `DEVICE_PRESETS`, and `DEVICE_GROUPS`.
  - `src/frameWorker.ts`: Web Worker decoding streamed frames onto `OffscreenCanvas`.
  - `src/webgl/heroCanvas.ts`: Landing hero canvas helper.
  - `src/style.css`: Theme tokens and workspace styles.
  - `src/assets/`: Static assets (`hero.png`, `vite.svg`).

- **`server/` — Backend (Node.js ESM + Playwright + WebSocket)**
  - `server/index.mjs`: HTTP API (`/api/...`) and WebSocket (`/ws`) controller on port `8787` (override via `HIGEN_PORT`). Manages Playwright Chromium browser contexts per device panel and streams frames.
  - `server/checks.mjs`: Responsive issue checks (`runChecks`) executed inside target pages via `page.evaluate`.
  - `server/ai.mjs`: Lightweight AI assistant (`runAiAssist`) powering `/api/ai` for responsive issue explanations and chat (built-in local analyzer with optional Gemini / OpenAI-compatible API support).

- **Config files**
  - `vite.config.ts`: Vite dev server on port `5173`, proxying `/api` and `/ws` to `http://127.0.0.1:8787`.
  - `tsconfig.json`: Root TypeScript project references pointing to `tsconfig.app.json` (`src/`) and `tsconfig.node.json` (`vite.config.ts`).
  - `.oxlintrc.json`: Oxlint configuration (`react`, `typescript`, `oxc`).

## Commands

- **Start development (backend + frontend):**
  ```bash
  npm run dev
  ```
  Runs `npm run dev:server` (`node server/index.mjs`) and `npm run dev:web` (`vite`) concurrently.
- **Individual dev processes:** `npm run dev:server`, `npm run dev:web`
- **First-time browser setup:** `npm run setup` (`playwright install chromium`)
- **Type-check & production build:** `npm run build` (`tsc -b && vite build`)
- **Lint:** `npm run lint` (`oxlint`)

## Coding Rules & Verification

1. **Always keep the `.mjs` extension in `server/`:**
   - All Node.js ESM files inside `server/` must use the `.mjs` extension (e.g., `server/index.mjs`, `server/checks.mjs`). Do not rename them to `.js` or `.ts`, and always include `.mjs` in relative imports between server modules.
2. **Always run `npx tsc --noEmit` after editing `.tsx` files:**
   - After modifying any `.tsx` (or `.ts`) file, run:
     ```bash
     npx tsc --noEmit
     ```
   - Because `tsconfig.json` uses project references (`"files": []` referencing `tsconfig.app.json` and `tsconfig.node.json`), also run `npx tsc -p tsconfig.app.json --noEmit` or `npm run build` (`tsc -b && vite build`) when you need full type-checking of `src/`.
