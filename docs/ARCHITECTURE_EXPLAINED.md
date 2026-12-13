# How Higen Works (Simple Guide)

Higen is a **multi-device web previewer**. Instead of using `<iframe>` tags (which break on many websites due to security headers and don't accurately simulate mobile viewports), Higen runs **real headless browsers** on the backend and streams their screens to your browser as live images.

---

## 1. The Big Picture (2 Processes)

When you run `npm run dev`, two processes start:

1. **Backend (`server/index.mjs` on port `8787`):**
   Controls real browsers using **Playwright** (Chromium, Firefox, WebKit).
2. **Frontend (`vite` on port `5173`):**
   A **React** web app that displays each device as a `<canvas>` and forwards your clicks, scrolls, and keystrokes back to the backend.

```text
[Your Mouse / Keyboard]
        │
        ▼
Frontend (React + <canvas>)  ── WebSocket (/ws) ──▶  Backend (Node.js + Playwright)
        ▲                                                    │
        └────────── Live JPEG Frames (WebSocket) ────────────┘
```

---

## 2. Backend (`server/`)

### `server/index.mjs` — The Controller
- **Device Contexts:** Each device panel (iPhone, MacBook, etc., max 6) gets its own isolated Playwright `BrowserContext` with its own screen size, DPR, and user-agent.
- **Screen Streaming:** Uses Chrome DevTools Protocol (`Page.startScreencast`) to capture the page as JPEG frames (25fps when active, 2fps when idle) and skips duplicate frames using a CRC32 hash.
- **Input Relay:** Receives mouse, wheel, keyboard, and tap events over WebSocket (`/ws`) and dispatches them to the matching device's browser page.
- **HTTP API (`/api/*`):** Handles opening/closing devices, navigating URLs, running in-page JavaScript (`eval`), and calling `POST /api/ai/fix` (which sends a layout issue to the Gemini API using `GEMINI_API_KEY` from `.env`).

### `server/mcp.mjs` — AI Agent Bridge
- Exposes the backend's HTTP API as a **Model Context Protocol (MCP)** server over `stdio`, allowing AI assistants (like Cursor or Claude) to open devices, navigate, and inspect pages.

---

## 3. Frontend (`src/`)

- **`src/App.tsx`:** The main shell—URL bar, device selector, theme toggle (dark/light), and language switcher (`EN`, `VI`, `DE`, `ZH`).
- **`src/ResponsivePreview.tsx`:**
  - Renders each device frame and its `<canvas>`.
  - Converts your mouse/click coordinates on the scaled `<canvas>` into the real viewport coordinates of that device (`toViewport`).
  - Handles **Scroll Sync** and **Click + Scroll Sync** across all open devices.
- **`src/frameWorker.ts`:** A **Web Worker** that decodes incoming JPEG bytes using `OffscreenCanvas` off the main thread so the UI stays smooth.
- **`src/components/AuditPanel.tsx`:** Displays **Layout Audit** results (e.g., horizontal overflow, low color contrast) per device and lets you click **"Fix with AI"** to test suggested CSS.
- **`src/VirtualKeyboard.tsx`:** An on-screen mobile keyboard (iOS / iPadOS / Android) that sends keystrokes to the focused device.
