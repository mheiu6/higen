import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { WebSocketServer } from 'ws';
import { chromium, firefox, webkit } from 'playwright';
import { normalizeUrl as baseNormalizeUrl } from '../src/lib/normalizeUrl.ts';
import { isIgnorableDragError } from '../src/lib/inputErrors.ts';
import { evictIdleDevice } from './utils.mjs';

// Input ops must never wedge the queue: a hung Playwright call (WebKit
// evaluate during navigation is the known offender) otherwise leaves
// inputBusy stuck true and the panel stops responding to scroll/click.
const INPUT_TIMEOUT_MS = 5000;

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('input timeout')), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

const PORT = Number(process.env.HIGEN_PORT || 8787);
const MAX_DEVICES = 6;
// How long a device with zero connected clients stays alive (reconnect grace
// period) before it is closed and evicted from the map.
const IDLE_DEVICE_CLOSE_MS = Number(process.env.HIGEN_IDLE_CLOSE_MS || 60000);
const QUALITY_ACTIVE = 58;
const QUALITY_SETTLED = 78;
const QUALITY_CRISP = 92;
const STAGGER_DEPTH = 4;
const STAGGER_STEP_MS = 16;
const CAST_FPS_ACTIVE = 25;
const CAST_FPS_IDLE = 2;
const ACTIVE_FRAME_MS = Math.round(1000 / CAST_FPS_ACTIVE);
const IDLE_FRAME_MS = Math.round(1000 / CAST_FPS_IDLE);
const IDLE_EVERY_NTH_FRAME = 15;
const ACTIVE_WINDOW_MS = 1800;
const PAINT_ACTIVE_WINDOW_MS = 1200;
const REPAINT_MS_IDLE = 250;
// Active devices share a global frame budget so N simultaneous streams don't
// stampede the CPU with six aligned 25fps screencasts (measured: 6 devices at
// full rate -> ~9.5fps each with 118% of a core burned in renderers). The
// budget divides evenly: the screencast's everyNthFrame actually reduces
// encoder work (dropping frames after encode saves nothing).
const TOTAL_ACTIVE_FPS = Number(process.env.HIGEN_TOTAL_FPS || 84);
function activeStreamCount() {
  let n = 0;
  for (const dev of devices.values()) {
    if (dev.isActive() && dev.hasVisibleClients() && !dev.fallback) n++;
  }
  return Math.max(1, n);
}
// Emission floor per device given the current active-device count.
function budgetedMinInterval(count) {
  return Math.max(ACTIVE_FRAME_MS, Math.round((1000 * count) / TOTAL_ACTIVE_FPS));
}
// CDP screencast frame decimation: the cast runs at ~CAST_FPS_ACTIVE, we only
// want TOTAL_ACTIVE_FPS/count of it. round() keeps 3 devices at full rate.
function budgetedEveryNth(count) {
  return Math.max(1, Math.round((CAST_FPS_ACTIVE * count) / TOTAL_ACTIVE_FPS));
}
// A genuinely blank (uniform-color) frame compresses to a size proportional to
// its pixel count, so the "is this frame blank?" heuristic must scale with the
// frame area. A fixed threshold drops real frames of sparse pages rendered in
// a reduced keyboard viewport (e.g. an empty search page) and freezes the UI.
const blankThreshold = (w, h) => Math.max(600, Math.round((w * h) / 150));
const BLANK_STREAK_LIMIT = 6;
const FRAME_MAX_WIDTH = 1280;
// Windowed desktop browsers leave room for tabs + address bar; the page
// viewport is the screen minus this allowance until the device "goes
// fullscreen" (F11-style), which restores the full screen height.
const WINDOW_CHROME_H = 88;
const loopDelay = monitorEventLoopDelay({ resolution: 10 });
loopDelay.enable();

// Screenshot-polling pipeline for engines without a screencast API (Firefox,
// WebKit). Adaptive: ~12fps while the user interacts, ~2fps idle; JPEG 75
// keeps frames small enough to stay near the Chromium pipeline's latency.

const POLL_FPS_IDLE = 2;const POLL_BURST = 4; // concurrent screenshots per active tick (overlapped encode)
const POLL_ACTIVE_GAP = 14; // ~70fps pacing ceiling; burst self-throttles on encode
const POLL_FRAME_MS_IDLE = Math.round(1000 / POLL_FPS_IDLE);
const POLL_QUALITY_ACTIVE = 75;
const POLL_QUALITY_IDLE = 75;
const POLL_IDLE_REPEAT_LIMIT = 4; // after N identical frames, drop to idle cadence

const BROWSER_ENGINES = {
  chromium: () => chromium,
  edge: () => chromium,
  firefox: () => firefox,
  webkit: () => webkit,
};
const CDP_BROWSERS = new Set(['chromium', 'edge']);
const withCdp = (b) => CDP_BROWSERS.has(b);

// HIGEN_HEADED=1 launches real browser windows instead of headless ones.
// Headless WebKit (and Firefox) are trivially flagged by Cloudflare's bot
// score; headed mode passes substantially more checks. Opt-in because it
// opens actual windows on the host.
const HEADLESS = process.env.HIGEN_HEADED !== '1';

function browserLaunchOptions(name) {
  if (name === 'edge') {
    return { channel: 'msedge', headless: HEADLESS, args: LAUNCH_ARGS };
  }
  if (name === 'chromium') {
    return { channel: 'chromium', headless: HEADLESS, args: LAUNCH_ARGS };
  }
  if (name === 'firefox') {
    return {
      headless: HEADLESS,
      firefoxUserPrefs: {
        'general.smoothScroll': false,
        'gfx.webrender.all': true,
        'layers.acceleration.force-enabled': true,
        'layout.frame_rate': 60,
      },
    };
  }
  return { headless: HEADLESS };
}

let browser = null;
let launching = null;
let launchingKey = null;
let browserCdp = null;
const browsersByName = new Map();
const devices = new Map();

// Opt-in persistent profile (HIGEN_PERSIST=1): one Chromium user-data dir at
// .higen-profile/ holds cookies + localStorage across restarts. All panels
// become pages in one shared context, so a login in one panel is visible in
// the others. Default (ephemeral) mode keeps the old one-context-per-device
// isolation.
const PERSIST = process.env.HIGEN_PERSIST === '1';
const PROFILE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.higen-profile');
let persistContext = null;
const LAUNCH_ARGS = [
  '--disable-blink-features=AutomationControlled',
  '--disable-dev-shm-usage',
  '--no-first-run',
  '--no-sandbox',
];

// One shared browser instance per engine (chromium/edge share the Playwright
// chromium type but keep separate instances so the Edge channel identity and
// profiles stay independent). Firefox/WebKit never produce a browserCdp.
async function getBrowser(name = 'chromium') {
  if (PERSIST && withCdp(name)) {
    if (persistContext) return persistContext;
    persistContext = await chromium.launchPersistentContext(PROFILE_DIR, {
      channel: 'chromium',
      headless: HEADLESS,
      viewport: null,
      args: LAUNCH_ARGS,
    });
    browser = persistContext.browser();
    browserCdp = await browser.newBrowserCDPSession().catch(() => null);
    persistContext.on('close', () => {
      persistContext = null;
      browser = null;
      browserCdp = null;
    });
    return persistContext;
  }
  const existing = browsersByName.get(name);
  if (existing && existing.isConnected()) return existing;
  const pending = launchingKey === name ? launching : null;
  if (pending) return pending;
  launchingKey = name;
  launching = BROWSER_ENGINES[name]()
    .launch(browserLaunchOptions(name))
    .then(async (b) => {
      browsersByName.set(name, b);
      if (withCdp(name)) {
        browser = b;
        browserCdp = await b.newBrowserCDPSession().catch(() => null);
        b.on('disconnected', () => {
          if (browser === b) {
            browser = null;
            browserCdp = null;
          }
          browsersByName.delete(name);
        });
      } else {
        b.on('disconnected', () => browsersByName.delete(name));
      }
      return b;
    })
    .finally(() => {
      launching = null;
      launchingKey = null;
    });
  return launching;
}

const deviceKey = (sessionId, deviceId) => `${sessionId}:${deviceId}`;

// Device presets no longer present a desktop identity on the stream. Non-CDP
// engines (webkit, firefox) get a faithful UA at context creation; on iOS
// presets even Chromium reports iPhone tokens so panels of the same device
// tell the same story. Client-hint metadata stays coherent (alignIdentity).
function identityUserAgent(browserName, spec, full) {
  const major = String(full || '0').split('.')[0];
  const fam = spec.family;
  const ios = fam === 'iphone' || fam === 'ipad';
  if (browserName === 'webkit') {
    const os = fam === 'iphone' ? 'iPhone; CPU iPhone OS 17_5 like Mac OS X'
      : fam === 'ipad' ? 'iPad; CPU OS 17_5 like Mac OS X'
        : 'Macintosh; Intel Mac OS X 10_15_7';
    const mobile = ios ? ' Mobile/15E148' : '';
    const version = ios ? '17.5' : String(full || '17.5');
    return `Mozilla/5.0 (${os}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version}${mobile} Safari/604.1`;
  }
  if (browserName === 'firefox') {
    const rv = major || '139';
    if (spec.isMobile || ios) {
      const kind = fam === 'ipad' ? 'Tablet' : 'Mobile';
      return `Mozilla/5.0 (Android 13; ${kind}; rv:${rv}.0) Gecko/${rv}.0 Firefox/${rv}.0`;
    }
    return `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:${rv}.0) Gecko/${rv}.0 Firefox/${rv}.0`;
  }
  // Chromium family: keep the real Chrome version tokens (they must match the
  // binary for Cloudflare), only the device part changes on iOS presets.
  const chrome = `AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full}`;
  if (ios) {
    const os = fam === 'iphone' ? 'iPhone; CPU iPhone OS 17_5 like Mac OS X' : 'iPad; CPU OS 17_5 like Mac OS X';
    return `Mozilla/5.0 (${os}) ${chrome} Mobile/15E148 Safari/604.1`;
  }
  if (spec.isMobile) {
    return `Mozilla/5.0 (Linux; Android 13; Pixel 7) ${chrome} Mobile Safari/537.36`;
  }
  return null; // desktop identity is built by alignIdentity (host-OS aware)
}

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
    this.busy = false;
    this.url = '';
    this.lastInputAt = 0;
    this.lastPaintAt = 0;
    this.paintTimer = null;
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
    this.keyboardOpen = false;
    this.keyboardHeight = 0;
    this.fullscreen = false;
    this.sharedProfile = false;
    this.compatIdentity = false;
    this.cfStreak = 0;
    this.lastKeyboard = null;
    this.lastKbAt = 0;
    this.lastKbSig = null;
    this.kbDismissedSig = null;
    this.monitorTimer = null;
    this.browser = null;
    this.browserName = 'chromium';
    this.pollTimer = null;
    this.pollBusy = false;
    this.pollRepeat = 0;
    this.pollLastTick = 0;
    this.nativeCastActive = false;
    this.screencastWake = null;
    this.staggerRunning = false;
    this.staggerSeq = 1;
    this.staggerLastEmitted = 0;
    this.staggerWorkers = [];
    this.lastMouseX = -1;
    this.lastMouseY = -1;
    this.inputBusy = false;
    this.coalescedMouse = null;
    this.coalescedWheel = null;
    // Measurement-only instrumentation (HIGEN_POLL_DEBUG=1). Never read on the
    // hot path when the env var is off; does not alter pipeline behavior.
    if (process.env.HIGEN_POLL_DEBUG) {
      this.dbg = { deltas: [], wheelLat: [], reaccel: [], burstSpread: [], burstHold: [], wheelApply: [], stagSpent: [], stagDiscarded: 0, lastEmitAt: 0, lastWheelAt: 0, reaccelT0: 0 };
    }
  }

  dbgOnEmit() {
    if (!this.dbg) return;
    const now = Date.now();
    if (this.dbg.lastEmitAt) {
      this.dbg.deltas.push(now - this.dbg.lastEmitAt);
      if (this.dbg.deltas.length > 600) this.dbg.deltas.shift();
    }
    this.dbg.lastEmitAt = now;
    if (this.dbg.lastWheelAt && now - this.dbg.lastWheelAt < 400) {
      this.dbg.wheelLat.push(now - this.dbg.lastWheelAt);
      if (this.dbg.wheelLat.length > 400) this.dbg.wheelLat.shift();
    }
    if (this.dbg.reaccelT0) {
      this.dbg.reaccel.push(now - this.dbg.reaccelT0);
      if (this.dbg.reaccel.length > 100) this.dbg.reaccel.shift();
      this.dbg.reaccelT0 = 0;
    }
  }

  // Chromium/Edge use the CDP screencast (25fps); Firefox/WebKit have no
  // screencast API and stream through an adaptive page.screenshot() loop.
  withCdp() {
    return withCdp(this.browserName);
  }

  pollInterval() {
    if (!this.isActive()) return POLL_FRAME_MS_IDLE;
    if (this.pollRepeat >= POLL_IDLE_REPEAT_LIMIT) return POLL_FRAME_MS_IDLE;
    // Active: no pacing floor — the burst pipeline self-throttles on CPU.
    return POLL_ACTIVE_GAP;
  }

  pollEmit(buf) {
    const dims = this.castDimensions();
    if (buf.length < blankThreshold(dims.maxWidth, dims.maxHeight)) return;
    const hash = frameHash(buf);
    if (hash === this.lastHash) return;
    this.lastHash = hash;
    // Fresh content: leave the idle cadence immediately on the next tick.
    this.pollRepeat = 0;
    this.emitFrame(buf, false);
    if (process.env.HIGEN_POLL_DEBUG && this.pollDbg) this.pollDbg.emit++;
  }

  // Overlapped screenshot pipeline (Dot 17): a new capture starts as soon as
  // the previous one resolves instead of waiting a full interval — encode time
  // (~100-150ms) no longer adds to the period, roughly doubling the fps.
  startPolling() {
    if (this.pollTimer || this.fallback || !this.hasVisibleClients()) return;
    this.pollLastTick = 0;
    this.pollRepeat = 0;
    const tick = async () => {
      this.pollTimer = null;
      if (process.env.HIGEN_POLL_DEBUG) {
        this.pollDbg = this.pollDbg || { total: 0, emit: 0, dur: 0, n: 0, ticks: 0, idleTicks: 0, early: 0, maxGap: 0 };
        this.pollDbg.ticks++;
        const now = Date.now();
        if (this.lastTickAt) this.pollDbg.maxGap = Math.max(this.pollDbg.maxGap, now - this.lastTickAt);
        this.lastTickAt = now;
      }
      if (!this.page || this.fallback || !this.hasVisibleClients()) {
        if (process.env.HIGEN_POLL_DEBUG) this.pollDbg.early++;
        return;
      }
      const started = Date.now();
      if (!this.pollBusy) {
        this.pollBusy = true;
        try {
          const active = this.isActive();
          if (active && POLL_BURST > 1) {
            // Active burst: overlapping captures hide the protocol round-trip
            // (measured: Firefox 32ms -> 8ms per frame at depth 8). Frames are
            // emitted in capture order so the stream never runs backwards.
            const opts = {
              type: 'jpeg',
              quality: POLL_QUALITY_ACTIVE,
              scale: this.spec.width > FRAME_MAX_WIDTH ? FRAME_MAX_WIDTH / this.spec.width : 'css',
            };
            const shots = [];
            for (let i = 0; i < POLL_BURST; i++) {
              shots.push(
                this.page
                  .screenshot(opts)
                  .then((buf) => ({ seq: i, buf, at: this.dbg ? Date.now() : 0 }))
                  .catch(() => null),
              );
            }
            const done = (await Promise.all(shots)).filter(Boolean).sort((a, b) => a.seq - b.seq);
            for (const { buf } of done) this.pollEmit(buf);
            if (this.dbg && done.length > 1) {
              const spread = done[done.length - 1].at - done[0].at;
              const hold = Date.now() - done[0].at;
              this.dbg.burstSpread.push(spread);
              this.dbg.burstHold.push(hold);
              if (this.dbg.burstSpread.length > 300) this.dbg.burstSpread.shift();
              if (this.dbg.burstHold.length > 300) this.dbg.burstHold.shift();
            }
            if (process.env.HIGEN_POLL_DEBUG) {
              this.pollDbg = this.pollDbg || { total: 0, emit: 0, dur: 0, n: 0 };
              this.pollDbg.total += done.length;
              this.pollDbg.n++;
              this.pollDbg.dur += Date.now() - started;
            }
          } else {
            if (process.env.HIGEN_POLL_DEBUG) this.pollDbg.idleTicks++;
            const buf = await this.page.screenshot({
              type: 'jpeg',
              quality: POLL_QUALITY_IDLE,
              scale: this.spec.width > FRAME_MAX_WIDTH ? FRAME_MAX_WIDTH / this.spec.width : 'css',
            });
            const dims = this.castDimensions();
            if (buf.length >= blankThreshold(dims.maxWidth, dims.maxHeight)) {
              const hash = frameHash(buf);
              if (hash === this.lastHash) {
                this.pollRepeat++;
              } else {
                this.pollRepeat = 0;
                this.lastHash = hash;
                this.emitFrame(buf, false);
              }
            }
          }
        } catch {}
        this.pollBusy = false;
      }
      // Encode time counts toward the frame budget: if a capture ate the whole
      // interval, the next one starts immediately (back-to-back) instead of
      // adding a pacing gap on top. While a burst is still in flight, back off
      // briefly instead of spinning at 0ms.
      if (this.pollBusy) {
        this.pollTimer = setTimeout(tick, 15);
        return;
      }
      const spent = Date.now() - started;
      const gap = Math.max(0, this.pollInterval() - spent);
      if (process.env.HIGEN_POLL_DEBUG && this.pollDbg) {
        this.pollDbg.log = this.pollDbg.log || [];
        this.pollDbg.log.push(`${this.isActive() ? 'A' : 'i'}${this.pollRepeat}+${spent}->${gap}`);
        if (this.pollDbg.log.length > 24) this.pollDbg.log.shift();
      }
      this.pollTimer = setTimeout(tick, gap);
    };
    this.pollTimer = setTimeout(tick, 0);
  }

  stopPolling() {
    clearTimeout(this.pollTimer);
    this.pollTimer = null;
    this.pollRepeat = 0;
  }

  async open(url, browserName = 'chromium') {
    this.browserName = BROWSER_ENGINES[browserName] ? browserName : 'chromium';
    const b = await getBrowser(this.browserName);
    this.browser = PERSIST && persistContext && this.withCdp() ? persistContext : b;
    const mobile = !!this.spec.isMobile;
    // iOS presets are touch-only devices in the real world. The frontend only
    // sets isMobile for type 'mobile', so tablets arrived here with hasTouch:
    // false — an iPad context with maxTouchPoints 0 where every touch-gated
    // interaction on the page was dead.
    const ios = this.spec.family === 'iphone' || this.spec.family === 'ipad';
    const touch = mobile || ios;
    if (PERSIST && persistContext && this.withCdp()) {
      // Shared persistent profile: every panel is a page in one context, so
      // cookies and localStorage survive restarts (and are shared between
      // panels — log in once, every device sees the session).
      this.sharedProfile = true;
      this.context = persistContext;
      this.page = await this.context.newPage();
      await this.page.setViewportSize({ width: this.spec.width, height: this.spec.height }).catch(() => {});
    } else {
      this.context = await b.newContext({
        viewport: { width: this.spec.width, height: this.spec.height },
        // Faithful device pixel ratio: the stream screenshots with scale 'css'
        // so frame dimensions stay at the CSS size while rendering is sharper.
        deviceScaleFactor: Math.max(1, Math.min(4, Number(this.spec.dpr) || 1)),
        // Firefox has no mobile emulation: passing isMobile there throws.
        isMobile: touch && this.browserName !== 'firefox' ? touch : undefined,
        hasTouch: touch,
        ignoreHTTPSErrors: true,
        // Real device identity per engine (iPhone Safari on iOS presets, etc.).
        userAgent: identityUserAgent(this.browserName, this.spec, String(b.version() || '')) || undefined,
      });
      if (touch) {
        // Headless webkit/firefox report maxTouchPoints 0 even with hasTouch,
        // which breaks touch-capability probes on mobile panels. Minimal
        // patch; no bindings are exposed to the page. Registered before the
        // first page so it runs on the initial document too.
        await this.context.addInitScript(() => {
          try {
            Object.defineProperty(Navigator.prototype, 'maxTouchPoints', {
              get: () => 5,
              configurable: true,
            });
          } catch {}
        }).catch(() => {});
      }
      if (!this.withCdp()) {
        // Playwright's WebKit reports navigator.webdriver = true — an instant
        // bot score for Cloudflare, while real Safari and Firefox report
        // false. Chromium is covered by
        // --disable-blink-features=AutomationControlled; Firefox and WebKit
        // need this patch instead. Same minimal-init-script tradeoff as the
        // maxTouchPoints patch above.
        await this.context.addInitScript(() => {
          try {
            Object.defineProperty(Navigator.prototype, 'webdriver', {
              get: () => false,
              configurable: true,
            });
          } catch {}
        }).catch(() => {});
      }
      this.page = await this.context.newPage();
    }
    this.page.on('framenavigated', (f) => {
      if (f === this.page.mainFrame()) {
        const nextUrl = f.url();
        this.url = nextUrl;
        if (!this.navigatingProgrammatically && nextUrl && nextUrl !== 'about:blank') {
          this.broadcast({ type: 'navigated', url: nextUrl });
        }
      }
    });
    this.cdp = this.withCdp() ? await this.context.newCDPSession(this.page) : null;
    // Touch-capable devices get real tap gestures for down/up input pairs.
    this.touchCapable = touch;
    this.pendingTap = null;
    if (this.cdp && this.sharedProfile && touch) {
      // A shared persistent context cannot set isMobile/hasTouch per page, so
      // touch emulation is applied through CDP for this page only.
      await this.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }).catch(() => {});
    }
    await this.alignIdentity(this.browser);
    if (this.cdp) {
      await this.cdp.send('Performance.enable').catch(() => {});
      await this.sampleMetrics();
      this.cdp.on('Page.screencastFrame', (ev) => this.onCastFrame(ev));
    }
    this.startMonitor();
    if (url) await this.navigate(url);
    return this.info();
  }

  // One periodic in-page probe that replaces event-driven hooks (no bindings or
  // init scripts visible to the page, including inside cross-origin frames such
  // as Cloudflare's Turnstile iframe). It reports the focused editable element
  // for the virtual keyboard and detects a stuck Cloudflare challenge.
  startMonitor() {
    if (this.monitorTimer) return;
    this.monitorTimer = setInterval(() => this.probe(), 400);
  }

  stopMonitor() {
    clearInterval(this.monitorTimer);
    this.monitorTimer = null;
  }

  async probe() {
    if (!this.page || this.clients.size === 0) return;
    let state = null;
    try {
      state = await this.page.evaluate(() => {
        const NON_TEXT = new Set([
          'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image', 'hidden',
        ]);
        const el = document.activeElement;
        let kb = null;
        if (el && el.nodeType === 1) {
          const tag = el.tagName;
          const editable =
            tag === 'TEXTAREA'
              ? !el.disabled && !el.readOnly
              : tag === 'INPUT'
                ? !el.disabled && !el.readOnly && !NON_TEXT.has((el.type || 'text').toLowerCase())
                : el.isContentEditable === true;
          if (editable) {
            const inputType = tag === 'INPUT' ? (el.type || 'text').toLowerCase() : 'text';
            kb = {
              open: true,
              inputType,
              enterKeyHint: el.enterKeyHint || (el.form ? 'go' : 'enter'),
              sig: `${tag}:${inputType}:${el.id || ''}:${el.name || ''}`,
            };
          }
        }
        const cf =
          /just a moment|attention required|verify you are human/i.test(document.title || '') ||
          !!document.querySelector('iframe[src*="challenges.cloudflare.com"]');
        return { kb, cf };
      });
    } catch {
      return;
    }
    if (!state) return;
    // The server is the single owner of keyboard state: it applies the viewport
    // change itself and only informs the UI. A close is debounced so a transient
    // blur during form submit does not resize the viewport back and forth, and
    // an open is skipped while the user has manually dismissed the keyboard for
    // that exact field.
    const now = Date.now();
    const kbChanged = JSON.stringify(state.kb) !== JSON.stringify(this.lastKeyboard);
    if (kbChanged) {
      if (!state.kb && now - (this.lastKbAt || 0) < 250) {
        // transient blur; keep the keyboard open and re-check on the next tick
      } else if (state.kb && state.kb.sig && state.kb.sig === this.kbDismissedSig) {
        // user dismissed the keyboard for this field; stay closed until focus moves
      } else {
        this.lastKeyboard = state.kb;
        if (state.kb) {
          this.lastKbAt = now;
          this.lastKbSig = state.kb.sig;
          this.broadcast({ type: 'keyboard', source: 'probe', ...state.kb });
          await this.setKeyboard(true);
        } else {
          this.lastKbSig = null;
          this.broadcast({ type: 'keyboard', open: false, source: 'probe' });
          await this.setKeyboard(false);
        }
      }
    }
    this.cfStreak = state.cf ? this.cfStreak + 1 : 0;
    if (this.cfStreak >= 25 && this.spec.isMobile && !this.compatIdentity) {
      this.cfStreak = 0;
      await this.enableCompatIdentity();
    }
  }

  // A phone profile on a desktop Chromium produces a TLS fingerprint (Windows
  // Chrome) that contradicts the claimed Android identity, so Cloudflare's
  // challenge never issues a token and loops after every tick. The viewport,
  // touch and media queries stay mobile — only the reported identity changes,
  // and only for this device, after the challenge has proven stuck.
  async enableCompatIdentity() {
    if (!this.browser || this.compatIdentity) return;
    this.compatIdentity = true;
    this.broadcast({
      type: 'warning',
      message: 'Cloudflare keeps challenging this mobile profile; retrying with a desktop identity (viewport stays mobile).',
    });
    try {
      await this.alignIdentity(this.browser);
      await this.page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await this.page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    } catch {}
  }

  // Sites like Cloudflare score a browser by cross-checking its User-Agent header
  // against the Sec-CH-UA client-hint headers and navigator.userAgentData. A
  // headless Chromium sends "HeadlessChrome/..." in the UA while its hints still
  // say "Chromium/<real>", and a hand-written mobile UA (e.g. an old Chrome/120)
  // contradicts both. That contradiction is an automatic bot score and the
  // verification challenge loops forever. So we do not invent an identity: we
  // rebuild the UA + metadata from the version the binary itself reports, so every
  // surface (UA header, hint headers, JS API) tells the same story.
  async alignIdentity(b) {
    if (!this.cdp) return;
    // compatIdentity: a stuck-Cloudflare fallback that reports the desktop
    // identity (see enableCompatIdentity) even on mobile panels.
    const mobile = !!this.spec.isMobile && !this.compatIdentity;
    const full = String(b.version() || '').trim() || '0.0.0.0';
    const major = full.split('.')[0];
    const host = os.platform();
    const desktop =
      host === 'darwin'
        ? {
            ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
            platform: 'macOS',
            platformVersion: '10.15.7',
            architecture: os.arch() === 'arm64' ? 'arm' : 'x86',
            bitness: '64',
            cdpPlatform: 'Macintosh',
          }
        : host === 'linux'
          ? {
              ua: 'Mozilla/5.0 (X11; Linux x86_64)',
              platform: 'Linux',
              platformVersion: '',
              architecture: os.arch() === 'arm64' ? 'arm' : 'x86',
              bitness: '64',
              cdpPlatform: 'Linux x86_64',
            }
          : {
              ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
              platform: 'Windows',
              platformVersion: '15.0.0',
              architecture: 'x86',
              bitness: '64',
              cdpPlatform: 'Win32',
            };
    const brands = [
      { brand: 'Chromium', version: major },
      { brand: 'Not/A)Brand', version: '8' },
    ];
    const fullVersionList = [
      { brand: 'Chromium', version: full },
      { brand: 'Not/A)Brand', version: '8.0.0.0' },
    ];
    const chrome = `AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full}`;
    const ios = this.spec.family === 'iphone' || this.spec.family === 'ipad';
    // iOS presets: report iPhone/iPad tokens instead of the generic Android
    // Pixel 7 profile so every engine shows the same device identity. Client
    // hints switch to iOS too, keeping the hint/UA story consistent.
    const userAgent = ios
      ? `Mozilla/5.0 (${this.spec.family === 'iphone' ? 'iPhone; CPU iPhone OS 17_5 like Mac OS X' : 'iPad; CPU OS 17_5 like Mac OS X'}) ${chrome} Mobile/15E148 Safari/604.1`
      : mobile
        ? `Mozilla/5.0 (Linux; Android 13; Pixel 7) ${chrome} Mobile Safari/537.36`
        : `${desktop.ua} ${chrome} Safari/537.36`;
    try {
      await this.cdp.send('Network.setUserAgentOverride', {
        userAgent,
        acceptLanguage: 'en-US,en;q=0.9',
        platform: ios ? 'iPhone' : mobile ? 'Linux armv8l' : desktop.cdpPlatform,
        userAgentMetadata: {
          brands,
          fullVersion: full,
          fullVersionList,
          mobile,
          model: ios ? 'iPhone' : mobile ? 'Pixel 7' : '',
          platform: ios ? 'iOS' : mobile ? 'Android' : desktop.platform,
          platformVersion: ios ? '17.5.0' : mobile ? '13.0.0' : desktop.platformVersion,
          architecture: ios ? '' : mobile ? '' : desktop.architecture,
          bitness: ios ? '' : mobile ? '' : desktop.bitness,
          wow64: false,
        },
      });
    } catch (err) {
      console.warn('[higen] identity alignment skipped for', this.deviceId, err?.message || err);
    }
  }

  // The page paints on its own: animations, videos, spinners, live feeds.
  // Fresh streamed content counts as activity just like user input does —
  // otherwise a self-painting page streams at the idle 2fps and every dynamic
  // site looks laggy even though the pipeline can do 25.
  paintActive() {
    return Date.now() - (this.lastPaintAt || 0) < PAINT_ACTIVE_WINDOW_MS;
  }

  isActive() {
    if (Date.now() - this.lastInputAt < ACTIVE_WINDOW_MS) return true;
    return this.paintActive();
  }

  hasVisibleClients() {
    if (this.clients.size === 0) return false;
    for (const ws of this.clients) {
      if (this.clientVisibility.get(ws) !== false) return true;
    }
    return false;
  }

  viewportSize() {
    const baseW = Math.max(1, Number(this.spec.width) || 1280);
    const baseH = Math.max(1, Number(this.spec.height) || 800);
    const w = this.rotated ? baseH : baseW;
    let fullH = this.rotated ? baseW : baseH;
    // Windowed desktop: the page cannot use the browser chrome's space.
    if (!this.fullscreen && this.spec.type === 'desktop') fullH = Math.max(300, fullH - WINDOW_CHROME_H);
    const h = this.keyboardOpen ? Math.max(200, fullH - this.keyboardHeight) : fullH;
    return { w, h, fullH };
  }

  castDimensions() {
    const { w, h } = this.viewportSize();
    if (w <= FRAME_MAX_WIDTH) return { maxWidth: w, maxHeight: h };
    return {
      maxWidth: FRAME_MAX_WIDTH,
      maxHeight: Math.max(1, Math.round((h * FRAME_MAX_WIDTH) / w)),
    };
  }

  async setRotated(rotated) {
    if (!this.page) return;
    const next = !!rotated;
    if (this.rotated === next) return;
    this.rotated = next;
    const { w, h } = this.viewportSize();
    try {
      await this.page.setViewportSize({ width: w, height: h });
      if (!this.fallback && this.hasVisibleClients()) {
        const mode = this.castMode || (this.isActive() ? 'active' : 'idle');
        await this.stopCast();
        await this.startCast(mode);
        await this.captureOnce(mode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED);
      }
    } catch {}
  }

  async setFullscreen(on) {
    if (!this.page) return;
    const next = !!on;
    if (this.fullscreen === next) return;
    this.fullscreen = next;
    const { w, h } = this.viewportSize();
    try {
      await this.page.setViewportSize({ width: w, height: h });
      if (!this.fallback && this.hasVisibleClients()) {
        const mode = this.castMode || (this.isActive() ? 'active' : 'idle');
        await this.stopCast();
        await this.startCast(mode);
        // The viewport just changed, so the next frame must never be treated as
        // a duplicate of the pre-toggle one (identical static pages dedupe to
        // nothing and the freshly resized client canvas stays blank).
        this.lastHash = 0;
        await this.captureOnce(mode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED);
      }
    } catch {}
  }

  async setColorScheme(scheme) {
    if (!this.page) return;
    const next = scheme === 'dark' || scheme === 'light' ? scheme : null;
    this.colorScheme = next;
    try {
      await this.page.emulateMedia({ colorScheme: next });
    } catch {}
    await this.repaintAfterEmulation();
  }

  // Emulation changes alone do not guarantee a new streamed frame: a static
  // page never repaints by itself and WebKit's native screencast only fires
  // on compositor commits, so panels kept showing the previous look after a
  // light/dark switch. Force two compositor frames, invalidate the frame
  // dedupe hash, then push one fresh capture through the active pipeline.
  async repaintAfterEmulation() {
    if (!this.page || !this.hasVisibleClients()) return;
    try {
      await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    } catch {}
    this.lastHash = 0;
    await this.captureOnce(this.isActive() ? QUALITY_ACTIVE : QUALITY_SETTLED);
  }

  async setKeyboard(open, height = 0) {
    if (!this.page) return;
    const nextOpen = !!open;
    const nextHeight = nextOpen ? Math.max(0, Number(height) || this.spec.kbHeight || 0) : 0;
    if (this.keyboardOpen === nextOpen && this.keyboardHeight === nextHeight) return;
    this.keyboardOpen = nextOpen;
    this.keyboardHeight = nextHeight;
    const { w, h: targetH } = this.viewportSize();
    try {
      await this.page.setViewportSize({ width: w, height: targetH });
      if (nextOpen) {
        // Only scroll when a real editable field has focus — activeElement is
        // <body> otherwise, and scrollIntoView on body yanks the page to its
        // vertical middle, which looked like a dead/blank stream.
        await this.page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body || el === document.documentElement) return;
          const tag = el.tagName;
          const editable =
            tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable === true;
          if (editable && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          }
        }).catch(() => {});
      }
      if (!this.fallback && this.hasVisibleClients()) {
        const mode = this.castMode || (this.isActive() ? 'active' : 'idle');
        // Emit one full-size frame BEFORE tearing the cast down, so the UI never
        // sits on a stale reduced-height frame during the transition.
        await this.captureOnce(mode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED);
        await this.stopCast();
        await this.startCast(mode);
      }
    } catch {}
  }

  async onCastFrame(ev) {
    this.cdp?.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    if (!this.hasVisibleClients() || this.fallback) return;
    this.lastCastAt = Date.now();
    const buf = Buffer.from(ev.data, 'base64');
    const castDims = this.castDimensions();
    if (buf.length < blankThreshold(castDims.maxWidth, castDims.maxHeight)) {
      this.blankStreak++;
      if (this.blankStreak >= BLANK_STREAK_LIMIT) this.enableFallback();
      return;
    }
    this.blankStreak = 0;

    const minInterval = this.isActive() ? budgetedMinInterval(activeStreamCount()) : IDLE_FRAME_MS;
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
    this.lastPaintAt = Date.now();
    this.lastEmitAt = Date.now();
    this.lastEmitQuality = this.castMode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED;
    this.framesSent++;
    for (const ws of this.clients) {
      if (this.clientVisibility.get(ws) !== false) sendBinary(ws, buf);
    }
    this.dbgOnEmit();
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
    this.stopPolling();
    this.stopStaggered();
    if (this.withCdp()) this.startCapture();
    else this.startPolling();
  }

  wakeScreencast() {
    const wake = this.screencastWake;
    if (wake) {
      this.screencastWake = null;
      wake();
    }
  }

  waitScreencastAck(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(t);
        if (this.screencastWake === finish) this.screencastWake = null;
        resolve();
      };
      const t = setTimeout(finish, ms);
      this.screencastWake = finish;
    });
  }

  async onNativeCastFrame(buf) {
    if (!this.nativeCastActive || !this.hasVisibleClients() || this.fallback) return;
    this.lastCastAt = Date.now();
    const castDims = this.castDimensions();
    if (buf.length < blankThreshold(castDims.maxWidth, castDims.maxHeight)) {
      this.blankStreak++;
      if (this.blankStreak >= BLANK_STREAK_LIMIT) this.enableFallback();
      return;
    }
    this.blankStreak = 0;

    if (!this.isActive()) {
      const elapsed = Date.now() - this.lastEmitAt;
      if (elapsed < IDLE_FRAME_MS) {
        await this.waitScreencastAck(IDLE_FRAME_MS - elapsed);
        if (!this.nativeCastActive || !this.hasVisibleClients() || this.fallback) return;
      }
    }
    this.emitFrame(buf, true);
  }

  async startNativeScreencast(mode = this.isActive() ? 'active' : 'idle') {
    if (!this.page || this.fallback || !this.hasVisibleClients()) return;
    if (this.nativeCastActive) {
      this.castMode = mode;
      return;
    }
    if (this.startingCast === 'native') return;
    this.startingCast = 'native';
    const { maxWidth, maxHeight } = this.castDimensions();
    try {
      this.nativeCastActive = true;
      await this.page.screencast.start({
        size: { width: maxWidth, height: maxHeight },
        quality: 68,
        onFrame: ({ data }) => this.onNativeCastFrame(data),
      });
      this.castMode = mode;
      this.lastCastAt = Date.now();
    } catch (err) {
      this.nativeCastActive = false;
      this.castMode = null;
      console.warn('[higen] native screencast error', this.deviceId, err?.message || err);
    } finally {
      this.startingCast = null;
    }
  }

  async stopNativeScreencast() {
    this.nativeCastActive = false;
    this.wakeScreencast();
    if (this.page?.screencast) {
      await this.page.screencast.stop().catch(() => {});
    }
  }

  startStaggered() {
    if (this.staggerRunning || !this.page || this.fallback || !this.hasVisibleClients()) return;
    this.staggerRunning = true;
    const opts = {
      type: 'jpeg',
      quality: POLL_QUALITY_ACTIVE,
      scale: this.spec.width > FRAME_MAX_WIDTH ? FRAME_MAX_WIDTH / this.spec.width : 'css',
    };
    // Firefox screenshots contend ~2x more than WebKit at the same depth
    // (measured 68-87ms vs 36-47ms per capture at depth 4, Dot 20); a shallower
    // pipeline wastes fewer out-of-order captures and emits more per second.
    const depth = this.browserName === 'firefox' ? 3 : STAGGER_DEPTH;
    const runWorker = async (delayMs) => {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      while (this.staggerRunning && this.page && !this.fallback && this.hasVisibleClients()) {
        const seq = this.staggerSeq++;
        const started = Date.now();
        try {
          const buf = await this.page.screenshot(opts);
          if (this.dbg) {
            this.dbg.stagSpent.push(Date.now() - started);
            if (this.dbg.stagSpent.length > 400) this.dbg.stagSpent.shift();
          }
          if (this.staggerRunning && !this.fallback && this.hasVisibleClients()) {
            if (seq <= this.staggerLastEmitted) {
              // Out-of-order finish: a later-seq frame was already emitted, so
              // this capture is dropped to keep the stream monotonic.
              if (this.dbg) this.dbg.stagDiscarded++;
            } else {
              const dims = this.castDimensions();
              if (buf.length >= blankThreshold(dims.maxWidth, dims.maxHeight)) {
                this.staggerLastEmitted = seq;
                this.lastCastAt = Date.now();
                this.emitFrame(buf, true);
              }
            }
          }
        } catch {}
        const spent = Date.now() - started;
        const targetPeriod = depth * STAGGER_STEP_MS;
        if (spent < targetPeriod && this.staggerRunning) {
          await new Promise((r) => setTimeout(r, Math.min(STAGGER_STEP_MS, targetPeriod - spent)));
        }
      }
    };
    this.staggerWorkers = Array.from({ length: depth }, (_, i) => runWorker(i * STAGGER_STEP_MS));
  }

  stopStaggered() {
    this.staggerRunning = false;
    this.staggerWorkers = [];
  }

  async startCast(mode = this.isActive() ? 'active' : 'idle') {
    if (!this.withCdp()) {
      if (mode === 'active') {
        if (this.castMode === 'active' && this.staggerRunning) return;
        this.castMode = 'active';
        // Start the stagger pipeline immediately — its first worker captures
        // without waiting — and tear the idle native screencast down in the
        // background. Awaiting stop() here used to leave ~500ms of dead air
        // after the first wheel on Firefox (measured, Dot 20).
        this.startStaggered();
        void this.stopNativeScreencast();
      } else {
        this.stopStaggered();
        await this.startNativeScreencast('idle');
      }
      return;
    }
    if (!this.cdp || this.fallback || !this.hasVisibleClients()) return;
    // Serialize across BOTH modes: a startCast('active') racing a
    // startCast('idle') used to interleave their stop/start CDP sends, and the
    // loser hit "Screencast is already active" — which then wedged permanently
    // (see the error handler below). Skipping while any op is in flight is
    // fine: the 500ms paint watcher re-evaluates on its next tick.
    if (this.castMode === mode || this.startingCast) return;
    this.startingCast = mode;
    const quality = mode === 'active' ? QUALITY_ACTIVE : QUALITY_SETTLED;
    const everyNthFrame = mode === 'active' ? budgetedEveryNth(activeStreamCount()) : IDLE_EVERY_NTH_FRAME;
    const { maxWidth, maxHeight } = this.castDimensions();
    try {
      // Always resync before starting, regardless of castMode bookkeeping —
      // castMode can be null while the underlying screencast is still active
      // (previous crash, endStreaming racing beginStreaming).
      await this.cdp.send('Page.stopScreencast').catch(() => {});
      // bringToFront only matters when a single device is streaming: with
      // several active devices it just repaints six pages for nothing.
      if (mode === 'active' && activeStreamCount() <= 1) {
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
      this.activeEveryNth = everyNthFrame;
      // A stopCast (endStreaming) may have raced this in-flight start — don't
      // leave a screencast running with no visible clients.
      if (!this.hasVisibleClients()) void this.stopCast();
    } catch (err) {
      this.castMode = null;
      // Resync protocol state so a stuck active screencast cannot wedge every
      // future startCast attempt into "already active".
      await this.cdp.send('Page.stopScreencast').catch(() => {});
      console.error('[higen] startScreencast error', this.deviceId, err?.message || err);
    } finally {
      this.startingCast = null;
    }
  }

  async stopCast() {
    this.castMode = null;
    if (!this.withCdp()) {
      this.stopStaggered();
      await this.stopNativeScreencast();
      return;
    }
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
      const dims = this.castDimensions();
      if (buf.length >= blankThreshold(dims.maxWidth, dims.maxHeight)) this.emitFrame(buf, true);
    } catch {}
    this.busy = false;
  }

  startCapture() {
    if (this.timer) return;
    this.timer = setInterval(() => this.capture(), REPAINT_MS_IDLE);
    this.capture();
  }

  stopCapture() {
    clearInterval(this.timer);
    this.timer = null;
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
    this.startPaintWatcher();
    if (this.castMode === null) {
      if (this.withCdp()) this.startCapture();
      else {
        await this.captureOnce(QUALITY_SETTLED);
        this.startPolling();
      }
      return;
    }
    // Static pages do not repaint after load; capture a single initial frame if screencast has not emitted one yet.
    this.initialFrameTimer = setTimeout(() => {
      if (this.lastEmitAt === 0 && !this.fallback && this.hasVisibleClients()) {
        this.captureOnce(QUALITY_SETTLED);
      }
    }, 250);
  }

  startPaintWatcher() {
    // CDP engines: flip screencast between active/idle. Non-CDP engines with a
    // native screencast (WebKit) flip between that and the stagger pipeline —
    // WebKit's native stream tops out around 14fps, the stagger pipeline does
    // ~25. Firefox/Webview without screencast are driven by the poll loop, and
    // for them this watcher is a no-op (startCast switches nothing).
    clearInterval(this.paintTimer);
    this.paintTimer = setInterval(() => {
      if (!this.page || this.fallback || !this.hasVisibleClients()) return;
      // Engines without any screencast API (Firefox) are driven by the poll
      // loop — switching modes there would only add a second pipeline.
      if (!this.withCdp() && !this.page.screencast) return;
      // keyboardOpen keeps active cast alive (mirrors scheduleSettle).
      const want = this.isActive() || this.keyboardOpen ? 'active' : 'idle';
      if (want !== this.castMode && !this.startingCast) void this.startCast(want);
      // Reapply the global frame budget when the active-device count changes,
      // with a 2-tick hysteresis: isActive() flickers at the window boundary,
      // and rebuilding the screencast on every flicker costs more than it
      // saves (measured: restart storm -> 300ms+ event-loop stalls).
      if (want === 'active' && this.castMode === 'active' && !this.startingCast) {
        const wantNth = budgetedEveryNth(activeStreamCount());
        if ((this.activeEveryNth || 1) !== wantNth) {
          this.wantNth = wantNth;
          this.wantNthStreak = (this.wantNthStreak || 0) + 1;
          if (this.wantNthStreak >= 2) {
            this.wantNthStreak = 0;
            this.castMode = null; // force startCast to rebuild with new pacing
            void this.startCast('active');
          }
        } else {
          this.wantNthStreak = 0;
        }
      }
    }, 500);
  }

  async endStreaming() {
    clearInterval(this.paintTimer);
    this.paintTimer = null;
    clearTimeout(this.initialFrameTimer);
    clearTimeout(this.settleTimer);
    clearTimeout(this.flushTimer);
    this.initialFrameTimer = null;
    this.settleTimer = null;
    this.flushTimer = null;
    this.pendingFrame = null;
    this.stopPolling();
    await this.stopCast();
    this.stopCapture();
  }

  scheduleSettle() {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(async () => {
      this.settleTimer = null;
      if (!this.hasVisibleClients() || this.fallback || !this.page) return;
      // Typing sessions: keep the active cast alive while the virtual keyboard
      // is open. Tearing it down on every >1.8s pause and rebuilding it on the
      // next keypress produced a visible ~500ms hiccup mid-sentence.
      if (this.keyboardOpen) {
        this.scheduleSettle();
        return;
      }
      if (this.isActive()) {
        this.scheduleSettle();
        return;
      }
      await this.startCast('idle');
      if (this.lastEmitQuality !== QUALITY_SETTLED) {
        this.lastHash = 0;
        await this.captureOnce(this.withCdp() ? QUALITY_SETTLED : QUALITY_CRISP);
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

  // The first frames of a freshly navigated document are often an unpainted
  // white page; streaming them immediately reads as a white flash. Wait for
  // readyState 'complete' (capped) before declaring the load done — the
  // loading overlay covers that period instead of flashing white.
  async waitPaintSettled(timeoutMs = 3000) {
    if (!this.page) return;
    await this.page
      .waitForFunction(() => document.readyState === 'complete', undefined, { timeout: timeoutMs })
      .catch(() => {});
  }

  async navigate(url) {
    if (!this.page) return;
    this.url = url;
    this.cfStreak = 0;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url, loading: true, paused: false });
    try {
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.waitPaintSettled();
      this.broadcast({ type: 'meta', url: this.page.url(), loading: false, paused: false });
      this.beginStreaming().catch(() => {});
      await this.page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    } catch (err) {
      this.broadcast({ type: 'error', message: String(err.message || err).slice(0, 300) });
      this.broadcast({ type: 'meta', url: this.page.url(), loading: false, paused: false });
      await this.beginStreaming().catch(() => {});
    }
  }

  async input(ev) {
    if (!this.page) return;
    if (this.dbg && ev.kind === 'wheel') {
      const now = Date.now();
      const wasIdle = !this.isActive() || this.pollRepeat >= POLL_IDLE_REPEAT_LIMIT;
      this.dbg.lastWheelAt = now;
      if (wasIdle) this.dbg.reaccelT0 = now;
    }
    this.lastInputAt = Date.now();
    this.wakeScreencast();
    if (!this.fallback && this.hasVisibleClients() && this.castMode !== 'active') {
      this.startCast('active').catch(() => {});
    }
    this.scheduleSettle();
    const p = this.page;
    const { w: vw, h: vh } = this.viewportSize();
    const px = typeof ev.rx === 'number' ? Math.max(0, Math.min(vw, Math.round(ev.rx * vw))) : ev.x;
    const py = typeof ev.ry === 'number' ? Math.max(0, Math.min(vh, Math.round(ev.ry * vh))) : ev.y;
    if (this.inputBusy && (ev.kind === 'mouse' || ev.kind === 'wheel')) {
      if (ev.kind === 'mouse') {
        this.coalescedMouse = { kind: 'mouse', x: px, y: py, button: ev.button, buttons: ev.buttons };
      } else {
        const prev = this.coalescedWheel;
        this.coalescedWheel = {
          kind: 'wheel',
          x: px,
          y: py,
          dx: (prev ? prev.dx : 0) + (ev.dx || 0),
          dy: (prev ? prev.dy : 0) + (ev.dy || 0),
        };
      }
      return;
    }
    this.inputBusy = true;
    const wheelT0 = this.dbg && ev.kind === 'wheel' ? Date.now() : 0;
    try {
      await withTimeout(
        (async () => {
        switch (ev.kind) {
          case 'mouse':
            this.lastMouseX = px;
            this.lastMouseY = py;
            if (this.cdp) {
              // buttons must travel with the move: during a drag-selection the
              // button is held, and without it Chromium sees a hover-move and
              // never extends the text selection.
              const btn = ev.buttons ? ev.button || 'left' : 'none';
              await this.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: px,
                y: py,
                button: btn,
                buttons: ev.buttons || 0,
              });
            } else {
              await p.mouse.move(px, py);
            }
            break;
          case 'down':
            if (this.touchCapable) {
              // A touch-only device has no mouse: defer to 'up', which becomes a
              // real tap (touchstart/touchend/click) when the pointer barely
              // moved, and falls back to the mouse path only for drags.
              this.pendingTap = { x: px, y: py, t: Date.now() };
              break;
            }
            if (this.cdp) {
              await this.cdp.send('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: px,
                y: py,
                button: ev.button || 'left',
                buttons: ev.buttons ?? 1,
                clickCount: ev.clickCount || 1,
              });
            } else {
              if (px !== this.lastMouseX || py !== this.lastMouseY) {
                this.lastMouseX = px;
                this.lastMouseY = py;
                await p.mouse.move(px, py);
              }
              await p.mouse.down({ button: ev.button || 'left', clickCount: ev.clickCount || 1 });
            }
            break;
          case 'up':
            if (this.touchCapable && this.pendingTap) {
              const tap = this.pendingTap;
              this.pendingTap = null;
              const dist = Math.hypot(px - tap.x, py - tap.y);
              if (dist < 60 && Date.now() - tap.t < 3000) {
                await p.touchscreen.tap(px, py).catch(async () => {
                  // Engines without touchscreen support: plain mouse click.
                  await p.mouse.down({ button: 'left' }).catch(() => {});
                  await p.mouse.up({ button: 'left' }).catch(() => {});
                });
                break;
              }
              // Far apart or slow: it was a drag — finish it on the mouse path.
            }
            if (this.cdp) {
              await this.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: px,
                y: py,
                button: ev.button || 'left',
                buttons: ev.buttons ?? 0,
                clickCount: ev.clickCount || 1,
              });
            } else {
              if (px !== this.lastMouseX || py !== this.lastMouseY) {
                this.lastMouseX = px;
                this.lastMouseY = py;
                await p.mouse.move(px, py);
              }
              await p.mouse.up({ button: ev.button || 'left', clickCount: ev.clickCount || 1 });
            }
            break;
          case 'wheel':
            if (this.cdp) {
              await this.cdp.send('Input.dispatchMouseEvent', {
                type: 'mouseWheel',
                x: px,
                y: py,
                deltaX: ev.dx || 0,
                deltaY: ev.dy || 0,
              });
            } else if (this.browserName === 'webkit') {
              // Playwright's WebKit does not implement page.mouse.wheel: scroll
              // the nearest scrollable ancestor at (px, py) or the document.
              await p.evaluate(
                ([x, y, dx, dy]) => {
                  const root = document.scrollingElement || document.documentElement;
                  // html/body are the root scroller: their overflow propagates
                  // to the viewport (CSS spec), so scrollBy on them is a no-op
                  // and the wheel dies. Only real inner containers are walked;
                  // the root case falls through to scrollingElement below.
                  // (quirks mode: body IS the scrollingElement — root handles it.)
                  let el = document.elementFromPoint(x, y);
                  while (el && el !== document.documentElement && el !== root) {
                    if (el !== document.body) {
                      const st = getComputedStyle(el);
                      const canY = dy !== 0 && el.scrollHeight > el.clientHeight && (st.overflowY === 'auto' || st.overflowY === 'scroll');
                      const canX = dx !== 0 && el.scrollWidth > el.clientWidth && (st.overflowX === 'auto' || st.overflowX === 'scroll');
                      if (canY || canX) {
                        el.scrollBy({ left: dx, top: dy, behavior: 'auto' });
                        return;
                      }
                    }
                    // Cross shadow boundaries: parentElement is null at the
                    // shadow root, the scrollable container may be the host.
                    const rn = el.getRootNode && el.getRootNode();
                    el = el.parentElement || (rn && rn.host) || null;
                  }
                  root.scrollBy({ left: dx, top: dy, behavior: 'auto' });
                },
                [px, py, ev.dx || 0, ev.dy || 0],
              );
            } else {
              if (px !== this.lastMouseX || py !== this.lastMouseY) {
                this.lastMouseX = px;
                this.lastMouseY = py;
                await p.mouse.move(px, py);
              }
              await p.mouse.wheel(ev.dx || 0, ev.dy || 0);
            }
            break;
          case 'key':
            await p.keyboard.press(ev.key);
            break;
          case 'type':
            if (ev.text) await p.keyboard.insertText(String(ev.text));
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
        })(),
        INPUT_TIMEOUT_MS,
      );
    } catch (err) {
      // Input failures (e.g. a transient evaluate error during a scroll burst)
      // must never flip the panel into its red error state — surface as toast.
      // Exception: the Playwright WebKit drag-driver bug (dispatchDragEvent /
      // dataTransfer) fires on every streamed mouse frame during a drag, so
      // toasting it would spam the panel — swallow it, drags are best-effort
      // on non-CDP engines.
      if (err && err.message === 'input timeout') {
        // Unblocked by withTimeout; toasting every attempt during a hung spell
        // would spam the panel, so warn once and keep going.
        if (!this.inputTimeoutLogged) {
          this.inputTimeoutLogged = true;
          console.warn(`[${this.deviceId}] input op timed out after ${INPUT_TIMEOUT_MS}ms; input queue unblocked`);
        }
      } else if (isIgnorableDragError(err)) {
        if (!this.dragBugLogged) {
          this.dragBugLogged = true;
          console.warn(`[${this.deviceId}] webkit drag driver bug swallowed:`, String(err.message || err).slice(0, 160));
        }
      } else {
        this.broadcast({ type: 'warning', message: String(err.message || err).slice(0, 200) });
      }
    } finally {
      this.inputBusy = false;
      if (this.dbg && wheelT0) {
        this.dbg.wheelApply.push(Date.now() - wheelT0);
        if (this.dbg.wheelApply.length > 400) this.dbg.wheelApply.shift();
      }
      const next = this.coalescedWheel || this.coalescedMouse;
      if (this.coalescedWheel) this.coalescedWheel = null;
      else if (this.coalescedMouse) this.coalescedMouse = null;
      if (next) void this.input(next);
    }
  }

  async navigateHistory(delta) {
    if (!this.page) return;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: true });
    await (delta < 0 ? this.page.goBack({ timeout: 20000 }) : this.page.goForward({ timeout: 20000 })).catch(() => {});
    await this.waitPaintSettled();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: false });
    await this.beginStreaming();
  }

  async reload() {
    if (!this.page) return;
    const scrollPos = await this.page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })).catch(() => null);
    this.navigatingProgrammatically = true;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: true });
    await this.page.reload({ waitUntil: 'load', timeout: 45000 }).catch(() => {});
    // Keep the panel's light/dark choice across reloads: emulateMedia usually
    // persists, but re-applying guarantees the reloaded page renders with the
    // scheme the user picked before pressing reload.
    if (this.colorScheme) {
      try {
        await this.page.emulateMedia({ colorScheme: this.colorScheme });
      } catch {}
    }
    if (scrollPos && (scrollPos.x > 0 || scrollPos.y > 0)) {
      await this.page.evaluate((pos) => window.scrollTo(pos.x, pos.y), scrollPos).catch(() => {});
    }
    this.navigatingProgrammatically = false;
    await this.waitPaintSettled();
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
    return { deviceId: this.deviceId, width: this.spec.width, height: this.spec.height, url: this.url, browser: this.browserName };
  }

  async close() {
    this.stopMonitor();
    await this.endStreaming();
    try {
      if (this.context && !this.sharedProfile) await this.context.close();
      else if (this.page) await this.page.close().catch(() => {});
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

// --- AI CSS fixer (Gemini, optional) ----------------------------------------
// Set GEMINI_API_KEY (env var or .env next to package.json) to enable the
// audit panel's "Fix with AI" button. The key stays server-side; the browser
// only ever talks to POST /api/ai/fix. Models are tried in order until one
// answers (Google rotates and retires model names frequently).
try {
  for (const line of readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
} catch {}

const AI_MODELS = [
  ...(process.env.GEMINI_MODEL || 'gemini-3-flash-preview').split(',').map((s) => s.trim()),
  'gemini-flash-latest',
  'gemini-3.1-flash-lite',
].filter((m, i, a) => m && a.indexOf(m) === i);

const aiPrompt = (p) => `Fix a responsive layout issue. Reply with JSON only: {"css":"<minimal CSS>","explain":"<max 2 short sentences>"}.
Rules: scope every rule to the given selector; prefer small fixes (overflow, flex, width, font-size, contrast); no !important unless unavoidable; never touch anything outside the given element.
Page URL: ${p.url}
Viewport: ${p.vw}x${p.vh}px
Issue [${p.kind}/${p.sev}]: ${p.detail}
Selector: ${p.selector}
Computed styles: ${p.styles}
HTML: ${p.html}`;

// Models occasionally emit raw newlines inside JSON string literals (illegal
// JSON). Escape control characters inside strings and retry before giving up.
function lenientJsonParse(s) {
  try {
    return JSON.parse(s);
  } catch {}
  let out = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr && ch === '\\') {
      out += ch + (s[i + 1] || '');
      i++;
      continue;
    }
    if (ch === '"') inStr = !inStr;
    const code = ch.charCodeAt(0);
    if (inStr && code < 32) {
      out += code === 10 ? '\\n' : code === 13 ? '' : '\\t';
      continue;
    }
    out += ch;
  }
  return JSON.parse(out);
}

async function aiFixCss(body) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set (add it to .env)');
  const prompt = aiPrompt({
    url: String(body.url || '').slice(0, 200),
    vw: Number(body.vw) || 0,
    vh: Number(body.vh) || 0,
    kind: String(body.kind || ''),
    sev: String(body.sev || ''),
    detail: String(body.detail || '').slice(0, 200),
    selector: String(body.selector || '').slice(0, 200),
    styles: JSON.stringify(body.styles || {}).slice(0, 1200),
    html: String(body.html || '').slice(0, 500),
  });
  let lastErr = '';
  for (const model of AI_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            // Gemini 3 spends thinking tokens from this budget — 512 left only
            // 8 tokens for the actual JSON. Keep it generous; output is tiny.
            generationConfig: { temperature: 0.2, maxOutputTokens: 4096, responseMimeType: 'application/json' },
          }),
        },
      );
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        lastErr = (j && j.error && j.error.message) || `HTTP ${r.status}`;
        // 404 retired model, 429 rate-limited, 503 overloaded — the next candidate may work.
        if (r.status === 404 || r.status === 429 || r.status === 503) continue;
        throw new Error(lastErr);
      }
      const parts = (j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      const text = parts.map((p) => p.text || '').join('');
      const parsed = lenientJsonParse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, ''));
      return { css: String(parsed.css || '').slice(0, 4000), explain: String(parsed.explain || '').slice(0, 600), model };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastErr || 'No Gemini model available');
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
  if (raw === 'nudge') {
    // Force one frame after out-of-band page changes (e.g. Live Editor inline
    // CSS) — the idle screencast does not emit on style-only repaints.
    dev.captureOnce(QUALITY_SETTLED).catch(() => {});
    return;
  }
  if (raw === 'visibility') {
    dev.setClientVisibility(ws, msg.visible !== false).catch(() => {});
    return;
  }
  if (raw === 'keyboard') {
    // User-initiated only (the UI no longer echoes probe broadcasts). Turning the
    // keyboard off pins it closed for the focused field; turning it on clears that.
    if (msg.open === false) {
      dev.kbDismissedSig = dev.lastKbSig;
      dev.setKeyboard(false, 0).catch(() => {});
    } else {
      dev.kbDismissedSig = null;
      dev.setKeyboard(true, msg.height).catch(() => {});
    }
    return;
  }
  if (raw === 'rotate') {
    dev.setRotated(!!msg.rotated).catch(() => {});
    return;
  }
  if (raw === 'fullscreen') {
    dev.setFullscreen(!!msg.on).catch(() => {});
    return;
  }
  if (raw === 'colorScheme') {
    dev.setColorScheme(msg.scheme).catch(() => {});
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
  const u = new URL(baseNormalizeUrl(raw));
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
          ...(process.env.HIGEN_POLL_DEBUG && dev.pollDbg ? { pollDbg: dev.pollDbg } : {}),
          ...(process.env.HIGEN_POLL_DEBUG && dev.dbg ? { dbg: dev.dbg } : {}),
        });
      }
      let browserCpuSec = 0;
      let browserProcesses = 0;
      if (browserCdp) {
        const info = await browserCdp.send('SystemInfo.getProcessInfo').catch(() => null);
        if (info?.processInfo) {
          browserProcesses = info.processInfo.length;
          browserCpuSec = Math.round(info.processInfo.reduce((s, p) => s + (p.cpuTime || 0), 0) * 100) / 100;
        }
      }
      const nodeRssMb = Math.round((process.memoryUsage().rss / 1048576) * 10) / 10;
      const loop = { meanMs: Math.round(loopDelay.mean / 1e6), maxMs: Math.round(loopDelay.max / 1e6) };
      loopDelay.reset();
      return json(res, 200, { ok: true, nodeRssMb, browserProcesses, browserCpuSec, loop, devices: deviceStats });
    }
    if (url.pathname === '/api/normalize') {
      const body = await readBody(req);
      return json(res, 200, { url: normalizeUrl(body.url) });
    }
    // Shared workspace config: .higen.json next to package.json, intended to be
    // committed so the whole team opens the same devices with the same URL.
    if (url.pathname === '/api/config') {
      const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.higen.json');
      if (req.method === 'GET') {
        try {
          const raw = await fs.readFile(file, 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return json(res, 200, { ok: true, config: parsed });
          }
          return json(res, 200, { ok: true, config: null });
        } catch {
          return json(res, 200, { ok: true, config: null });
        }
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const cfg = body && typeof body === 'object' ? body : {};
        if (JSON.stringify(cfg).length > 65536) {
          return json(res, 413, { error: 'Config too large (64KB max)' });
        }
        await fs.writeFile(file, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
        return json(res, 200, { ok: true });
      }
    }
    if (url.pathname === '/api/device/open' && req.method === 'POST') {
      const body = await readBody(req);
      const key = deviceKey(body.sessionId, body.deviceId);
      const previous = devices.get(key);
      if (previous) {
        if (previous.closeTimer) {
          clearTimeout(previous.closeTimer);
          previous.closeTimer = null;
        }
        await previous.close();
        devices.delete(key);
      }
      while (devices.size >= MAX_DEVICES && evictIdleDevice(devices)) {}
      if (devices.size >= MAX_DEVICES) {
        return json(res, 429, { error: `Device limit reached (${MAX_DEVICES}). Close one first.` });
      }
      const target = normalizeUrl(body.url);
      const dev = new Device(body.sessionId, body.deviceId, body.spec);
      devices.set(key, dev);
      const info = await dev.open(target, body.browser || (body.spec && body.spec.browser) || 'chromium');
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
    if (url.pathname === '/api/devices') {
      const list = [];
      for (const dev of devices.values()) {
        list.push({ ...dev.info(), mobile: !!dev.spec.isMobile, clients: dev.clients.size });
      }
      return json(res, 200, { ok: true, devices: list });
    }
    if (url.pathname === '/api/device/nav' && req.method === 'POST') {
      const body = await readBody(req);
      const dev = devices.get(deviceKey(body.sessionId, body.deviceId));
      if (!dev) return json(res, 404, { error: 'Device not found' });
      if (!['back', 'forward', 'reload'].includes(body.action)) {
        return json(res, 400, { error: 'action must be back | forward | reload' });
      }
      await dev.input({ kind: body.action });
      return json(res, 200, { ok: true, url: dev.page?.url() || dev.url });
    }
    if (url.pathname === '/api/fetch-text' && req.method === 'POST') {
      // Fetch a remote text resource (stylesheet, manifest...) on behalf of the
      // UI — the backend is not subject to CORS, so cross-origin CSS can be
      // inspected. Same policy as open/normalize: http/https only, capped.
      const body = await readBody(req);
      let target;
      try {
        target = new URL(String(body.url || ''));
      } catch {
        return json(res, 400, { error: 'url must be absolute' });
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        return json(res, 400, { error: 'only http/https is allowed' });
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      try {
        const r = await fetch(target, { signal: ctrl.signal, redirect: 'follow' });
        const text = (await r.text()).slice(0, 200000);
        return json(res, 200, { ok: r.ok, status: r.status, text: r.ok ? text : '' });
      } catch (err) {
        return json(res, 200, { ok: false, status: 0, text: '', error: String(err.message || err).slice(0, 200) });
      } finally {
        clearTimeout(timer);
      }
    }
    if (url.pathname === '/api/device/eval' && req.method === 'POST') {
      const body = await readBody(req);
      const dev = devices.get(deviceKey(body.sessionId, body.deviceId));
      if (!dev) return json(res, 404, { error: 'Device not found' });
      if (!dev.page) return json(res, 400, { error: 'Device has no page' });
      if (typeof body.expression !== 'string' || body.expression.length > 100000) {
        return json(res, 400, { error: 'expression must be a string (max 100k chars)' });
      }
      try {
        const result = await dev.page.evaluate(body.expression);
        let serialized;
        try {
          serialized = JSON.stringify(result);
        } catch {
          serialized = String(result);
        }
        if (serialized.length > 200000) serialized = serialized.slice(0, 200000) + '...[truncated]';
        return json(res, 200, { ok: true, result: serialized });
      } catch (err) {
        return json(res, 200, { ok: false, error: String(err.message || err).slice(0, 500) });
      }
    }
    if (url.pathname === '/api/ai/fix' && req.method === 'POST') {
      const body = await readBody(req);
      try {
        const out = await aiFixCss(body);
        return json(res, 200, { ok: true, ...out });
      } catch (err) {
        return json(res, 200, { ok: false, error: String(err.message || err).slice(0, 300) });
      }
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
    const spec = {
      width: Number(url.searchParams.get('width') || 1280),
      height: Number(url.searchParams.get('height') || 800),
      isMobile: url.searchParams.get('mobile') === '1',
      dpr: Number(url.searchParams.get('dpr') || 1),
      family: url.searchParams.get('family') || 'laptop',
      // Device class drives the windowed desktop viewport (see viewportSize).
      // Absent on old clients — fall back from the mobile flag.
      type: url.searchParams.get('type') || (url.searchParams.get('mobile') === '1' ? 'mobile' : 'desktop'),
      kbHeight: Number(url.searchParams.get('kb') || 0),
    };
    const browserName = url.searchParams.get('browser') || 'chromium';
    const key = deviceKey(sessionId, deviceId);
    const socket = req.socket;
    socket.setNoDelay(true);

    (async () => {
      let dev = devices.get(key);
      if (!dev) {
        // The WS path creates devices just like /api/device/open, so it must
        // enforce the same cap — otherwise leaked WS clients fill the map and
        // every later open fails with "Device limit reached".
        while (devices.size >= MAX_DEVICES && evictIdleDevice(devices)) {}
        if (devices.size >= MAX_DEVICES) {
          throw new Error(`Device limit reached (${MAX_DEVICES}). Close one first.`);
        }
        dev = new Device(sessionId, deviceId, spec);
        devices.set(key, dev);
        await dev.open(null, browserName);
      }
      // A reconnecting client cancels the pending post-disconnect cleanup.
      if (dev.closeTimer) {
        clearTimeout(dev.closeTimer);
        dev.closeTimer = null;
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
        if (!dev.hasVisibleClients()) {
          dev.endStreaming().catch(() => {});
          // Keep the device for a short grace period so a page refresh (same
          // sessionId:deviceId) reconnects to it, but never leak it forever:
          // leaked entries filled the map and tripped the device limit.
          dev.closeTimer = setTimeout(() => {
            if (dev.clients.size === 0 && devices.get(key) === dev) {
              devices.delete(key);
              dev.close().catch(() => {});
            }
          }, IDLE_DEVICE_CLOSE_MS);
          dev.closeTimer.unref?.();
        }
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
  if (browser) await browser.close().catch(() => {});
  for (const b of browsersByName.values()) await b.close().catch(() => {});
  process.exit(0);
};

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, shutdown);
process.on('unhandledRejection', (err) => console.error('[higen] unhandled', err));

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[higen] control server on http://127.0.0.1:${PORT}`);
  // Pre-launch the default engine so the first panel opens without paying the
  // browser cold-start (~1-2s). Other engines launch lazily on first use.
  getBrowser('chromium').catch((err) => console.warn('[higen] prelaunch failed', err?.message || err));
});
