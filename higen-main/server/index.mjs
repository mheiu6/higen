import http from 'node:http';
import { crc32 } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { chromium, firefox, webkit } from 'playwright';

const PORT = Number(process.env.HIGEN_PORT || 8787);
const MAX_DEVICES = 6;
const QUALITY_ACTIVE = 58;
const QUALITY_SETTLED = 78;
const CAST_FPS_ACTIVE = 25;
const CAST_FPS_IDLE = 2;
const ACTIVE_FRAME_MS = Math.round(1000 / CAST_FPS_ACTIVE);
const IDLE_FRAME_MS = Math.round(1000 / CAST_FPS_IDLE);
const IDLE_EVERY_NTH_FRAME = 15;
const ACTIVE_WINDOW_MS = 1800;
const BLANK_MAX_BYTES = 2200;
const BLANK_STREAK_LIMIT = 6;
const FRAME_MAX_WIDTH = 1280;

const browserTypes = { chromium, firefox, webkit };
const browsers = new Map();
const launchingBrowsers = new Map();
const browserCdpSessions = new Map();
const devices = new Map();

async function getBrowser(browserName = 'chromium') {
  if (!Object.hasOwn(browserTypes, browserName)) {
    throw new Error(`Unsupported browser engine: ${browserName}`);
  }
  if (browsers.has(browserName)) return browsers.get(browserName);
  if (launchingBrowsers.has(browserName)) return launchingBrowsers.get(browserName);

  const browserType = browserTypes[browserName];
  const launchOptions = { headless: true };
  if (browserName === 'chromium') {
    launchOptions.channel = 'chromium';
    launchOptions.args = [
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-sandbox',
    ];
  }

  const launching = browserType.launch(launchOptions)
    .catch((err) => {
      const detail = String(err?.message || err).split('\n')[0];
      throw new Error(
        `${browserName} could not start. Install its Playwright browser with: npx playwright install ${browserName}. ${detail}`,
      );
    })
    .then(async (instance) => {
      browsers.set(browserName, instance);
      if (browserName === 'chromium') {
        const cdp = await instance.newBrowserCDPSession().catch(() => null);
        if (cdp) browserCdpSessions.set(browserName, cdp);
      }
      instance.on('disconnected', () => {
        browsers.delete(browserName);
        browserCdpSessions.delete(browserName);
      });
      return instance;
    })
    .finally(() => launchingBrowsers.delete(browserName));

  launchingBrowsers.set(browserName, launching);
  return launching;
}

const deviceKey = (sessionId, deviceId) => `${sessionId}:${deviceId}`;

class Device {
  constructor(sessionId, deviceId, spec) {
    this.key = deviceKey(sessionId, deviceId);
    this.sessionId = sessionId;
    this.deviceId = deviceId;
    this.spec = spec;
    this.context = null;
    this.page = null;
    this.cdp = null;
    this.clients = new Set();
    this.clientVisibility = new Map();
    this.clientDebug = new Map();
    this.timer = null;
    this.captureIntervalMs = 0;
    this.busy = false;
    this.url = '';
    this.lastInputAt = 0;
    this.blankStreak = 0;
    this.fallback = false;
    this.castMode = null;
    this.lastHash = 0;
    this.framesSent = 0;
    this.lastCastAt = 0;
    this.lastEmitAt = 0;
    this.lastEmitQuality = QUALITY_SETTLED;
    this.pendingFrame = null;
    this.flushTimer = null;
    this.settleTimer = null;
    this.initialFrameTimer = null;
    this.lastMetrics = null;
    this.stats = { cpuPct: 0, ramMb: 0 };
  }

  async open(url) {
    this.browserName = this.spec.browser || 'chromium';
    const b = await getBrowser(this.browserName);
    const mobile = !!this.spec.isMobile;
    this.context = await b.newContext({
      viewport: { width: this.spec.width, height: this.spec.height },
      deviceScaleFactor: 1,
      // Firefox does not implement Playwright's isMobile emulation. Keep its
      // viewport and touch support, while Chromium/WebKit receive mobile mode.
      isMobile: mobile && this.browserName !== 'firefox',
      hasTouch: mobile,
      userAgent: mobile && this.browserName === 'chromium'
        ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
        : undefined,
      ignoreHTTPSErrors: true,
    });
    this.page = await this.context.newPage();
    if (mobile && this.spec.safeTop) {
      const top = Number(this.spec.safeTop) || 0;
      const bottom = Number(this.spec.safeBottom) || 0;
      await this.context.addInitScript(
        ({ top, bottom }) => {
          const apply = () => {
            for (const side of ['top', 'right', 'bottom', 'left']) {
              const value = side === 'top' ? `${top}px` : side === 'bottom' ? `${bottom}px` : '0px';
              document.documentElement.style.setProperty(`--higen-safe-${side}`, value);
            }
            if (!document.getElementById('higen-safe-area')) {
              const style = document.createElement('style');
              style.id = 'higen-safe-area';
              style.textContent = `:root{--higen-safe-top:${top}px;--higen-safe-bottom:${bottom}px}`;
              (document.head || document.documentElement).appendChild(style);
            }
          };
          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', apply, { once: true });
          } else {
            apply();
          }
        },
        { top, bottom },
      );
    }
    this.page.on('framenavigated', (f) => {
      if (f === this.page.mainFrame()) this.url = f.url();
    });
    // CDP screencast is Chromium-only. Firefox and WebKit use Playwright
    // screenshots on a lightweight active/idle capture loop instead.
    this.cdp = this.browserName === 'chromium'
      ? await this.context.newCDPSession(this.page).catch(() => null)
      : null;
    if (this.cdp) {
      await this.cdp.send('Performance.enable').catch(() => {});
      await this.sampleMetrics();
      this.cdp.on('Page.screencastFrame', (ev) => this.onCastFrame(ev));
    }
    if (url) await this.navigate(url);
    return this.info();
  }

  isActive() {
    return Date.now() - this.lastInputAt < ACTIVE_WINDOW_MS;
  }

  hasVisibleClients() {
    if (this.clients.size === 0) return false;
    for (const ws of this.clients) {
      if (this.clientVisibility.get(ws) !== false) return true;
    }
    return false;
  }

  castDimensions() {
    const w = Math.max(1, Number(this.spec.width) || 1280);
    const h = Math.max(1, Number(this.spec.height) || 800);
    if (w <= FRAME_MAX_WIDTH) return { maxWidth: w, maxHeight: h };
    return {
      maxWidth: FRAME_MAX_WIDTH,
      maxHeight: Math.max(1, Math.round((h * FRAME_MAX_WIDTH) / w)),
    };
  }

  async onCastFrame(ev) {
    this.cdp?.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    if (!this.hasVisibleClients() || this.fallback) return;
    this.lastCastAt = Date.now();
    const buf = Buffer.from(ev.data, 'base64');
    if (buf.length < BLANK_MAX_BYTES) {
      this.blankStreak++;
      if (this.blankStreak >= BLANK_STREAK_LIMIT) this.enableFallback();
      return;
    }
    this.blankStreak = 0;

    const minInterval = this.isActive() ? ACTIVE_FRAME_MS : IDLE_FRAME_MS;
    const elapsed = Date.now() - this.lastEmitAt;
    if (elapsed < minInterval) {
      this.pendingFrame = buf;
      if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => {
          this.flushTimer = null;
          const pending = this.pendingFrame;
          this.pendingFrame = null;
          if (pending && this.hasVisibleClients() && !this.fallback) {
            this.emitFrame(pending, true);
          }
        }, minInterval - elapsed);
      }
      return;
    }

    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.pendingFrame = null;
    this.emitFrame(buf, true);
  }

  emitFrame(buf, dedupe = true) {
    if (dedupe) {
      const hash = frameHash(buf);
      if (hash === this.lastHash) return;
      this.lastHash = hash;
    }
    this.lastEmitAt = Date.now();
    this.lastEmitQuality = this.castMode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED;
    this.framesSent++;
    for (const ws of this.clients) {
      if (this.clientVisibility.get(ws) !== false) sendBinary(ws, buf);
    }
  }

  enableFallback() {
    if (this.fallback) return;
    this.fallback = true;
    console.warn('[higen] screencast blank for', this.deviceId, '- falling back to screenshot');
    this.broadcast({
      type: 'warning',
      message: 'Screencast returned blank frames; using screenshot fallback.',
    });
    this.stopCast();
    this.startCapture();
  }

  async startCast(mode = this.isActive() ? 'active' : 'idle') {
    if (!this.cdp || this.fallback || !this.hasVisibleClients()) return;
    if (this.castMode === mode || this.startingCast === mode) return;
    this.startingCast = mode;
    const quality = mode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED;
    const everyNthFrame = mode === 'active' ? 1 : IDLE_EVERY_NTH_FRAME;
    const { maxWidth, maxHeight } = this.castDimensions();
    try {
      if (this.castMode !== null) {
        await this.cdp.send('Page.stopScreencast').catch(() => {});
      }
      if (mode === 'active') {
        await this.cdp.send('Page.bringToFront').catch(() => {});
      }
      await this.cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality,
        maxWidth,
        maxHeight,
        everyNthFrame,
      });
      this.castMode = mode;
    } catch (err) {
      console.error('[higen] startScreencast error', this.deviceId, err?.message || err);
      this.castMode = null;
    } finally {
      this.startingCast = null;
    }
  }

  async stopCast() {
    this.castMode = null;
    if (!this.cdp) return;
    try {
      await this.cdp.send('Page.stopScreencast');
    } catch {}
  }

  async captureOnce(quality = QUALITY_SETTLED) {
    if (this.busy || !this.page || !this.hasVisibleClients()) return;
    this.busy = true;
    try {
      const buf = await this.page.screenshot({
        type: 'jpeg',
        quality,
        scale: this.spec.width > FRAME_MAX_WIDTH ? FRAME_MAX_WIDTH / this.spec.width : 'css',
      });
      if (buf.length >= BLANK_MAX_BYTES) this.emitFrame(buf, true);
    } catch {}
    this.busy = false;
  }

  startCapture() {
    const interval = this.isActive() ? 100 : 500;
    if (this.timer && this.captureIntervalMs === interval) return;
    clearInterval(this.timer);
    this.captureIntervalMs = interval;
    this.timer = setInterval(() => this.capture(), interval);
    this.capture();
  }

  stopCapture() {
    clearInterval(this.timer);
    this.timer = null;
    this.captureIntervalMs = 0;
  }

  async capture() {
    if (this.busy || !this.page || !this.hasVisibleClients()) return;
    await this.captureOnce(this.isActive() ? QUALITY_ACTIVE : QUALITY_SETTLED);
  }

  async beginStreaming() {
    clearTimeout(this.initialFrameTimer);
    clearTimeout(this.settleTimer);
    clearTimeout(this.flushTimer);
    this.pendingFrame = null;
    this.blankStreak = 0;
    this.lastHash = 0;
    this.lastCastAt = 0;
    this.lastEmitAt = 0;
    this.fallback = false;
    if (!this.hasVisibleClients()) return;
    await this.startCast(this.isActive() ? 'active' : 'idle');
    if (this.castMode === null) {
      this.startCapture();
      return;
    }
    // Static pages do not repaint after load; capture a single initial frame if CDP has not emitted one yet.
    this.initialFrameTimer = setTimeout(() => {
      if (this.lastCastAt === 0 && !this.fallback && this.hasVisibleClients()) {
        this.captureOnce(QUALITY_SETTLED);
      }
    }, 250);
  }

  async endStreaming() {
    clearTimeout(this.initialFrameTimer);
    clearTimeout(this.settleTimer);
    clearTimeout(this.flushTimer);
    this.initialFrameTimer = null;
    this.settleTimer = null;
    this.flushTimer = null;
    this.pendingFrame = null;
    await this.stopCast();
    this.stopCapture();
  }

  scheduleSettle() {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(async () => {
      this.settleTimer = null;
      if (!this.hasVisibleClients() || this.fallback || !this.page) return;
      if (this.isActive()) {
        this.scheduleSettle();
        return;
      }
      if (!this.cdp) {
        this.startCapture();
        return;
      }
      await this.startCast('idle');
      if (this.lastEmitQuality !== QUALITY_SETTLED) {
        this.lastHash = 0;
        await this.captureOnce(QUALITY_SETTLED);
      }
    }, ACTIVE_WINDOW_MS + 150);
  }

  async setClientVisibility(ws, visible) {
    const wasVisible = this.hasVisibleClients();
    this.clientVisibility.set(ws, visible);
    const nowVisible = this.hasVisibleClients();
    if (wasVisible && !nowVisible) {
      await this.endStreaming();
      this.broadcast({ type: 'meta', url: this.url, loading: false, paused: true });
    } else if (!wasVisible && nowVisible && this.page) {
      this.broadcast({ type: 'meta', url: this.url, loading: false, paused: false });
      await this.beginStreaming();
    }
  }

  async sampleMetrics() {
    if (!this.cdp) return this.stats;
    try {
      const { metrics } = await this.cdp.send('Performance.getMetrics');
      const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
      const now = Date.now();
      const task = map.TaskDuration || 0;
      const heapBytes = map.JSHeapUsedSize || 0;
      let cpuPct = this.stats.cpuPct;
      if (this.lastMetrics) {
        const dtSec = (now - this.lastMetrics.ts) / 1000;
        if (dtSec > 0.2) {
          const dTask = Math.max(0, task - this.lastMetrics.task);
          cpuPct = Math.min(100, Math.round((dTask / dtSec) * 1000) / 10);
        }
      }
      this.lastMetrics = { ts: now, task };
      this.stats = {
        cpuPct,
        ramMb: Math.round((heapBytes / 1048576) * 10) / 10,
      };
    } catch {}
    return this.stats;
  }

  async navigate(url) {
    if (!this.page) return;
    this.url = url;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url, loading: true, paused: false });
    try {
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    } catch (err) {
      this.broadcast({ type: 'error', message: String(err.message || err).slice(0, 300) });
    }
    this.broadcast({ type: 'meta', url: this.page.url(), loading: false, paused: false });
    await this.beginStreaming();
  }

  async input(ev) {
    if (!this.page) return;
    this.lastInputAt = Date.now();
    if (!this.fallback && this.hasVisibleClients() && this.castMode !== 'active') {
      this.startCast('active').catch(() => {});
    }
    this.scheduleSettle();
    if (!this.cdp && this.hasVisibleClients()) this.startCapture();
    const p = this.page;
    try {
      switch (ev.kind) {
        case 'mouse':
          if (this.cdp) {
            await this.cdp.send('Input.dispatchMouseEvent', {
              type: 'mouseMoved',
              x: ev.x,
              y: ev.y,
            });
          } else {
            await p.mouse.move(ev.x, ev.y);
          }
          break;
        case 'down':
          await p.mouse.move(ev.x, ev.y);
          await p.mouse.down({ button: ev.button || 'left' });
          break;
        case 'up':
          await p.mouse.move(ev.x, ev.y);
          await p.mouse.up({ button: ev.button || 'left' });
          break;
        case 'wheel':
          if (this.cdp) {
            await this.cdp.send('Input.dispatchMouseEvent', {
              type: 'mouseWheel',
              x: ev.x,
              y: ev.y,
              deltaX: ev.dx || 0,
              deltaY: ev.dy || 0,
            });
          } else {
            await p.mouse.move(ev.x, ev.y);
            await p.mouse.wheel(ev.dx || 0, ev.dy || 0);
          }
          break;
        case 'key':
          await p.keyboard.press(ev.key);
          break;
        case 'back':
          await this.navigateHistory(-1);
          break;
        case 'forward':
          await this.navigateHistory(1);
          break;
        case 'reload':
          await this.reload();
          break;
      }
    } catch (err) {
      this.broadcast({ type: 'error', message: String(err.message || err).slice(0, 200) });
    }
  }

  async navigateHistory(delta) {
    if (!this.page) return;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: true });
    await (delta < 0 ? this.page.goBack({ timeout: 20000 }) : this.page.goForward({ timeout: 20000 })).catch(() => {});
    this.broadcast({ type: 'meta', url: this.page.url(), loading: false });
    await this.beginStreaming();
  }

  async reload() {
    if (!this.page) return;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: true });
    await this.page.reload({ waitUntil: 'load', timeout: 45000 }).catch(() => {});
    this.broadcast({ type: 'meta', url: this.page.url(), loading: false });
    await this.beginStreaming();
  }

  async screenshot() {
    if (!this.page) throw new Error('No page');
    const buf = await this.page.screenshot({ type: 'png' });
    return buf.toString('base64');
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    for (const ws of this.clients) {
      try {
        ws.send(data);
      } catch {}
    }
  }

  info() {
    return { deviceId: this.deviceId, browser: this.browserName || 'chromium', width: this.spec.width, height: this.spec.height, url: this.url };
  }

  async close() {
    await this.endStreaming();
    try {
      if (this.context) await this.context.close();
    } catch {}
    this.clients.clear();
    this.clientVisibility.clear();
    this.clientDebug.clear();
    this.context = null;
    this.page = null;
    this.cdp = null;
  }
}

function frameHash(buf) {
  return crc32(buf);
}

function sendBinary(ws, buf) {
  try {
    if (ws.readyState === 1) ws.send(buf);
  } catch {}
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function handle(ws, dev, msg, isReady) {
  if (isReady) {
    ws.send(JSON.stringify(msg));
    return;
  }
  if (!msg || typeof msg !== 'object') return;
  const raw = typeof msg.type === 'string' ? msg.type : msg.kind;
  if (raw === 'open' && msg.url) {
    dev.navigate(normalizeUrl(msg.url)).catch((e) => {
      try {
        ws.send(JSON.stringify({ type: 'error', message: String(e.message || e) }));
      } catch {}
    });
    return;
  }
  if (raw === 'visibility') {
    dev.setClientVisibility(ws, msg.visible !== false).catch(() => {});
    return;
  }
  if (raw === 'debug') {
    const enabled = !!msg.enabled;
    dev.clientDebug.set(ws, enabled);
    if (enabled) {
      dev.sampleMetrics().then((stats) => {
        try {
          if (ws.readyState === 1) {
            ws.send(
              JSON.stringify({
                type: 'stats',
                ...stats,
                mode: dev.fallback ? 'fallback' : dev.isActive() ? 'active' : 'idle',
                paused: !dev.hasVisibleClients(),
              }),
            );
          }
        } catch {}
      });
    }
    return;
  }
  if (msg.type === 'input' && msg.event) {
    dev.input(msg.event).catch(() => {});
    return;
  }
  if (['mouse', 'down', 'up', 'wheel', 'key', 'back', 'forward', 'reload'].includes(raw)) {
    const event = msg.type === 'input' ? msg.event : msg;
    dev.input(event).catch(() => {});
  }
}

function isForbiddenTarget(u) {  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return false;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function normalizeUrl(raw) {
  let trimmed = String(raw || '').trim();
  if (!trimmed) throw new Error('URL is empty');
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) trimmed = `http://${trimmed}`;
  const u = new URL(trimmed);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  if (isForbiddenTarget(u)) throw new Error('Private network addresses are blocked');
  return u.toString();
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS' });
    return res.end();
  }
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/health') {
      return json(res, 200, { ok: true, devices: devices.size, maxDevices: MAX_DEVICES });
    }
    if (url.pathname === '/api/stats') {
      const deviceStats = [];
      for (const dev of devices.values()) {
        const stats = await dev.sampleMetrics();
        deviceStats.push({
          deviceId: dev.deviceId,
          ...stats,
          framesSent: dev.framesSent,
          mode: dev.fallback ? 'fallback' : dev.isActive() ? 'active' : 'idle',
          paused: !dev.hasVisibleClients(),
        });
      }
      let browserCpuSec = 0;
      let browserProcesses = 0;
      const chromiumCdp = browserCdpSessions.get('chromium');
      if (chromiumCdp) {
        const info = await chromiumCdp.send('SystemInfo.getProcessInfo').catch(() => null);
        if (info?.processInfo) {
          browserProcesses = info.processInfo.length;
          browserCpuSec = Math.round(info.processInfo.reduce((s, p) => s + (p.cpuTime || 0), 0) * 100) / 100;
        }
      }
      const nodeRssMb = Math.round((process.memoryUsage().rss / 1048576) * 10) / 10;
      return json(res, 200, { ok: true, nodeRssMb, browserProcesses, browserCpuSec, devices: deviceStats });
    }
    if (url.pathname === '/api/normalize') {
      const body = await readBody(req);
      return json(res, 200, { url: normalizeUrl(body.url) });
    }
    if (url.pathname === '/api/device/open' && req.method === 'POST') {
      const body = await readBody(req);
      const key = deviceKey(body.sessionId, body.deviceId);
      const previous = devices.get(key);
      if (previous) {
        await previous.close();
        devices.delete(key);
      }
      if (devices.size >= MAX_DEVICES) {
        return json(res, 429, { error: `Device limit reached (${MAX_DEVICES}). Close one first.` });
      }
      const target = normalizeUrl(body.url);
      const dev = new Device(body.sessionId, body.deviceId, body.spec);
      devices.set(key, dev);
      const info = await dev.open(target);
      return json(res, 200, { ok: true, ...info });
    }
    if (url.pathname === '/api/device') {
      const key = deviceKey(url.searchParams.get('sessionId'), url.searchParams.get('deviceId'));
      const dev = devices.get(key);
      if (req.method === 'DELETE') {
        if (dev) await dev.close();
        devices.delete(key);
        return json(res, 200, { ok: true });
      }
      if (!dev) return json(res, 404, { error: 'Device not found' });
      if (url.searchParams.get('action') === 'screenshot') {
        return json(res, 200, { ok: true, data: await dev.screenshot() });
      }
      return json(res, 200, { ok: true, ...dev.info() });
    }
    return json(res, 404, { error: 'Not found' });
  } catch (err) {
    return json(res, 400, { error: String(err.message || err) });
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const sessionId = url.searchParams.get('sessionId');
    const deviceId = url.searchParams.get('deviceId');
    const browserName = url.searchParams.get('browser') || 'chromium';
    const spec = {
      browser: ['chromium', 'firefox', 'webkit'].includes(browserName) ? browserName : 'chromium',
      width: Number(url.searchParams.get('width') || 1280),
      height: Number(url.searchParams.get('height') || 800),
      isMobile: url.searchParams.get('mobile') === '1',
      safeTop: Number(url.searchParams.get('safeTop') || 0),
      safeBottom: Number(url.searchParams.get('safeBottom') || 0),
    };
    const key = deviceKey(sessionId, deviceId);
    const socket = req.socket;
    socket.setNoDelay(true);

    (async () => {
      let dev = devices.get(key);
      const requestedBrowser = spec.browser || 'chromium';
      if (dev && (dev.spec.browser || 'chromium') !== requestedBrowser) {
        await dev.close();
        devices.delete(key);
        dev = null;
      }
      if (!dev) {
        dev = new Device(sessionId, deviceId, spec);
        devices.set(key, dev);
        await dev.open(null);
      }
      dev.clients.add(ws);
      dev.clientVisibility.set(ws, true);
      dev.clientDebug.set(ws, false);
      // Support both wrapped {type:'open'|'input'} messages and bare input events.
      handle(ws, dev, { type: 'ready', ...dev.info() }, true);

      ws.on('message', async (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        handle(ws, dev, msg, false);
      });

      ws.on('close', () => {
        dev.clients.delete(ws);
        dev.clientVisibility.delete(ws);
        dev.clientDebug.delete(ws);
        if (!dev.hasVisibleClients()) dev.endStreaming().catch(() => {});
      });
    })().catch((err) => {
      try {
        ws.send(JSON.stringify({ type: 'error', message: String(err.message || err) }));
        ws.close();
      } catch {}
    });
  });
});

const statsTimer = setInterval(async () => {
  for (const dev of devices.values()) {
    const debugClients = [...dev.clients].filter((ws) => dev.clientDebug.get(ws));
    if (debugClients.length === 0) continue;
    const stats = await dev.sampleMetrics();
    const payload = JSON.stringify({
      type: 'stats',
      ...stats,
      mode: dev.fallback ? 'fallback' : dev.isActive() ? 'active' : 'idle',
      paused: !dev.hasVisibleClients(),
    });
    for (const ws of debugClients) {
      try {
        if (ws.readyState === 1) ws.send(payload);
      } catch {}
    }
  }
}, 2000);
statsTimer.unref();

const shutdown = async () => {
  clearInterval(statsTimer);
  for (const dev of devices.values()) await dev.close().catch(() => {});
  devices.clear();
  for (const instance of browsers.values()) await instance.close().catch(() => {});
  browsers.clear();
  browserCdpSessions.clear();
  process.exit(0);
};

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, shutdown);
process.on('unhandledRejection', (err) => console.error('[higen] unhandled', err));

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[higen] control server on http://127.0.0.1:${PORT}`);
});
