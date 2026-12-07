import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { WebSocketServer } from 'ws';
import { chromium, firefox, webkit } from 'playwright';

// Load optional project-local .env without adding a runtime dependency.
try {
  const envText = await fs.readFile(path.join(process.cwd(), '.env'), 'utf8');
  for (const line of envText.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
} catch {}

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
const REPAINT_MS_IDLE = 250;
// A genuinely blank (uniform-color) frame compresses to a size proportional to
// its pixel count, so the "is this frame blank?" heuristic must scale with the
// frame area. A fixed threshold drops real frames of sparse pages rendered in
// a reduced keyboard viewport (e.g. an empty search page) and freezes the UI.
const blankThreshold = (w, h) => Math.max(600, Math.round((w * h) / 150));
const BLANK_STREAK_LIMIT = 6;
const FRAME_MAX_WIDTH = 1280;

let browser = null;
let launching = null;
let browserCdp = null;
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

async function getBrowser() {
  if (PERSIST) {
    if (persistContext) return persistContext;
    persistContext = await chromium.launchPersistentContext(PROFILE_DIR, {
      channel: 'chromium',
      headless: true,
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
  if (browser) return browser;
  if (launching) return launching;
  launching = chromium
    .launch({
      channel: 'chromium',
      headless: true,
      args: LAUNCH_ARGS,
    })
    .then(async (b) => {
      browser = b;
      browserCdp = await b.newBrowserCDPSession().catch(() => null);
      b.on('disconnected', () => {
        browser = null;
        browserCdp = null;
      });
      return b;
    })
    .finally(() => {
      launching = null;
    });
  return launching;
}

const deviceKey = (sessionId, deviceId) => `${sessionId}:${deviceId}`;

function isPrivateAddress(address) {
  const version=isIP(address);
  if(version===4){
    const [a,b]=address.split('.').map(Number);
    return a===0||a===10||a===127||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===198&&(b===18||b===19))||a>=224;
  }
  if(version===6){
    const value=address.toLowerCase();
    if(value.startsWith('::ffff:')) return isPrivateAddress(value.slice(7));
    return value==='::'||value==='::1'||value.startsWith('fc')||value.startsWith('fd')||/^fe[89ab]/.test(value);
  }
  return true;
}

async function isSafeRequestTarget(raw, dnsCache=new Map()) {
  let target;
  try { target=new URL(raw); } catch { return false; }
  if(target.protocol!=='http:'&&target.protocol!=='https:') return false;
  if(isForbiddenTarget(target)) return false;
  const host=target.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if(host==='localhost'||host.endsWith('.localhost')||host==='127.0.0.1'||host==='::1') return true;
  if(isIP(host)) return !isPrivateAddress(host);
  try {
    let pending=dnsCache.get(host);
    if(!pending){pending=lookup(host,{all:true,verbatim:true});dnsCache.set(host,pending);}
    const addresses=await pending;
    return addresses.length>0&&addresses.every(item=>!isPrivateAddress(item.address));
  } catch { return false; }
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
    this.sharedProfile = false;
    this.compatIdentity = false;
    this.cfStreak = 0;
    this.lastKeyboard = null;
    this.lastKbAt = 0;
    this.lastKbSig = null;
    this.kbDismissedSig = null;
    this.monitorTimer = null;
    this.browser = null;
    this.browserInstance = null;
    this.engineName = ['chromium', 'firefox', 'webkit'].includes(spec.browser) ? spec.browser : 'chromium';
    this.requestDnsCache = new Map();
  }

  async open(url) {
    const engine = QUALITY_ENGINES[this.engineName] || chromium;
    const b = this.engineName === 'chromium' ? await getBrowser() : await engine.launch({ headless: true });
    if (this.engineName !== 'chromium') this.browserInstance = b;
    this.browser = PERSIST && persistContext && this.engineName === 'chromium' ? persistContext.browser() : b;
    const mobile = !!(this.spec.isMobile || this.spec.isTablet);
    const dpr = Math.min(4, Math.max(1, Number(this.spec.dpr) || 1));
    if (PERSIST && persistContext && this.engineName === 'chromium') {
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
        deviceScaleFactor: dpr,
        isMobile: mobile,
        hasTouch: mobile || !!this.spec.isTablet,
        ignoreHTTPSErrors: true,
      });
      this.page = await this.context.newPage();
    }
    await this.page.route('**/*', async (route) => {
      const allowed=await isSafeRequestTarget(route.request().url(),this.requestDnsCache);
      if(allowed) await route.continue().catch(()=>{});
      else await route.abort('blockedbyclient').catch(()=>{});
    });
    this.page.on('framenavigated', (f) => {
      if (f === this.page.mainFrame()) {
        const nextUrl = f.url();
        this.url = nextUrl;
        if (!this.navigatingProgrammatically && nextUrl && nextUrl !== 'about:blank') {
          this.broadcast({ type: 'navigated', url: nextUrl });
        }
      }
    });
    this.cdp = this.engineName === 'chromium' ? await this.context.newCDPSession(this.page) : null;
    if (this.sharedProfile) await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: this.spec.width, height: this.spec.height, deviceScaleFactor: dpr, mobile }).catch(() => {});
    if (this.sharedProfile && mobile) {
      // A shared persistent context cannot set isMobile/hasTouch per page, so
      // touch emulation is applied through CDP for this page only.
      await this.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }).catch(() => {});
    }
    await this.alignIdentity(this.browser);
    await this.cdp?.send('Performance.enable').catch(() => {});
    await this.sampleMetrics();
    if (this.cdp) this.cdp.on('Page.screencastFrame', (ev) => this.onCastFrame(ev));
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
    const userAgent = mobile
      ? `Mozilla/5.0 (Linux; Android 13; Pixel 7) ${chrome} Mobile Safari/537.36`
      : `${desktop.ua} ${chrome} Safari/537.36`;
    try {
      await this.cdp.send('Network.setUserAgentOverride', {
        userAgent,
        acceptLanguage: 'en-US,en;q=0.9',
        platform: mobile ? 'Linux armv8l' : desktop.cdpPlatform,
        userAgentMetadata: {
          brands,
          fullVersion: full,
          fullVersionList,
          mobile,
          model: mobile ? 'Pixel 7' : '',
          platform: mobile ? 'Android' : desktop.platform,
          platformVersion: mobile ? '13.0.0' : desktop.platformVersion,
          architecture: mobile ? '' : desktop.architecture,
          bitness: mobile ? '' : desktop.bitness,
          wow64: false,
        },
      });
    } catch (err) {
      console.warn('[higen] identity alignment skipped for', this.deviceId, err?.message || err);
    }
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

  viewportSize() {
    const baseW = Math.max(1, Number(this.spec.width) || 1280);
    const baseH = Math.max(1, Number(this.spec.height) || 800);
    const w = this.rotated ? baseH : baseW;
    const fullH = this.rotated ? baseW : baseH;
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
        this.castMode = null;
        await this.cdp?.send('Page.stopScreencast').catch(() => {});
        await this.startCast(mode);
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
  }

  async setNetwork(profile) {
    if (!this.cdp) return;
    const next = profile === '3g' || profile === 'offline' ? profile : 'online';
    this.networkProfile = next;
    try {
      await this.cdp.send('Network.enable').catch(() => {});
      if (next === 'offline') {
        await this.cdp.send('Network.emulateNetworkConditions', {
          offline: true,
          latency: 0,
          downloadThroughput: 0,
          uploadThroughput: 0,
        });
      } else if (next === '3g') {
        await this.cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 150,
          downloadThroughput: (750 * 1024) / 8,
          uploadThroughput: (250 * 1024) / 8,
        });
      } else {
        await this.cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
      }
    } catch {}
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
        this.castMode = null;
        await this.cdp?.send('Page.stopScreencast').catch(() => {});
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
      const dims = this.castDimensions();
      if (buf.length >= blankThreshold(dims.maxWidth, dims.maxHeight)) this.emitFrame(buf, true);
    } catch {}
    this.busy = false;
  }

  startCapture() {
    if (this.timer) return;
    const captureInterval = this.engineName === 'chromium' ? REPAINT_MS_IDLE : 125;
    this.timer = setInterval(() => this.capture(), captureInterval);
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
    this.fallback = this.engineName !== 'chromium';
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
    this.cfStreak = 0;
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
    const p = this.page;
    const { w: vw, h: vh } = this.viewportSize();
    const px = typeof ev.rx === 'number' ? Math.max(0, Math.min(vw, Math.round(ev.rx * vw))) : ev.x;
    const py = typeof ev.ry === 'number' ? Math.max(0, Math.min(vh, Math.round(ev.ry * vh))) : ev.y;
    try {
      switch (ev.kind) {
        case 'mouse':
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
          await p.mouse.move(px, py);
          await p.mouse.down({ button: ev.button || 'left', clickCount: ev.clickCount || 1 });
          break;
        case 'up':
          await p.mouse.move(px, py);
          await p.mouse.up({ button: ev.button || 'left', clickCount: ev.clickCount || 1 });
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
          } else {
            await p.mouse.move(px, py);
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
    const scrollPos = await this.page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })).catch(() => null);
    this.navigatingProgrammatically = true;
    await this.endStreaming();
    this.broadcast({ type: 'meta', url: this.page.url(), loading: true });
    await this.page.reload({ waitUntil: 'load', timeout: 45000 }).catch(() => {});
    if (scrollPos && (scrollPos.x > 0 || scrollPos.y > 0)) {
      await this.page.evaluate((pos) => window.scrollTo(pos.x, pos.y), scrollPos).catch(() => {});
    }
    this.navigatingProgrammatically = false;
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
    return { deviceId: this.deviceId, width: this.spec.width, height: this.spec.height, url: this.url };
  }

  async close() {
    this.stopMonitor();
    await this.endStreaming();
    try {
      if (this.context && !this.sharedProfile) await this.context.close();
      else if (this.page) await this.page.close().catch(() => {});
      if (this.browserInstance) await this.browserInstance.close().catch(() => {});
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
  if (raw === 'colorScheme') {
    dev.setColorScheme(msg.scheme).catch(() => {});
    return;
  }
  if (raw === 'network') {
    dev.setNetwork(msg.profile).catch(() => {});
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



const QUALITY_ENGINES = { chrome: chromium, chromium, firefox, webkit };
const DEFAULT_STRESS_WIDTHS = [320, 360, 375, 390, 414, 480, 576, 640, 768, 820, 1024, 1280, 1366, 1440, 1920];

async function collectPageAudit(page, width) {
  return page.evaluate((viewportWidth) => {
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
    };
    const short = (el) => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => `.${x}`).join('') : '';
      const text = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      return `${tag}${id}${cls}${text ? ` — ${text}` : ''}`;
    };
    const root = document.documentElement;
    const docWidth = Math.max(root.scrollWidth, document.body?.scrollWidth || 0);
    const overflow = docWidth > viewportWidth + 1;
    const overflowEls = [...document.querySelectorAll('body *')].filter(visible).map(el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { el, r, s };
    }).filter(x => x.r.right > viewportWidth + 1 || x.r.left < -1 || x.r.width > viewportWidth + 1)
      .slice(0, 20).map(x => ({ element: short(x.el), left: Math.round(x.r.left), right: Math.round(x.r.right), width: Math.round(x.r.width), position: x.s.position }));
    const clipped = [...document.querySelectorAll('body *')].filter(visible).filter(el => {
      const r = el.getBoundingClientRect();
      const p = el.parentElement;
      if (!p) return false;
      const ps = getComputedStyle(p);
      if (!/(hidden|clip)/.test(`${ps.overflow} ${ps.overflowX} ${ps.overflowY}`)) return false;
      const pr = p.getBoundingClientRect();
      return r.right > pr.right + 1 || r.left < pr.left - 1 || r.bottom > pr.bottom + 1 || r.top < pr.top - 1;
    }).slice(0, 15).map(short);
    const controls = [...document.querySelectorAll('button,a[href],input,select,textarea,[role="button"],[tabindex]')].filter(visible).slice(0,300).map(el => ({el, r:el.getBoundingClientRect(), s:getComputedStyle(el)}));
    const overlaps = [];
    for (let i=0; i<controls.length && overlaps.length<20; i++) {
      for (let j=i+1; j<controls.length && overlaps.length<20; j++) {
        const a=controls[i], b=controls[j];
        const w=Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left);
        const h=Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top);
        if (w>8 && h>8) {
          const area=w*h, smaller=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);
          if (area/Math.max(1,smaller)>.18) overlaps.push({first:short(a.el), second:short(b.el), overlapPercent:Math.round(area/Math.max(1,smaller)*100), zIndex:[a.s.zIndex,b.s.zIndex]});
        }
      }
    }
    const coveredControls = controls.filter(({el,r}) => {
      const x=Math.max(0,Math.min(window.innerWidth-1,r.left+r.width/2));
      const y=Math.max(0,Math.min(window.innerHeight-1,r.top+r.height/2));
      const top=document.elementFromPoint(x,y);
      return !!top && top!==el && !el.contains(top);
    }).slice(0,20).map(({el})=>short(el));
    const navGeometry=[...document.querySelectorAll('nav,[role="navigation"],header nav')].filter(visible).slice(0,8).map(el=>{const r=el.getBoundingClientRect();return {element:short(el),x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}});
    const blockedControls=controls.filter(({el,s})=>s.pointerEvents==='none'||el.matches(':disabled,[aria-disabled="true"]')).slice(0,20).map(({el,s})=>({element:short(el),pointerEvents:s.pointerEvents,disabled:el.matches(':disabled,[aria-disabled="true"]')}));
    const parseColor = (v) => {
      const m=v.match(/rgba?\(([^)]+)\)/i); if(!m) return null;
      const p=m[1].split(',').map(x=>parseFloat(x.trim()));
      if(p.length<3) return null;
      return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};
    };
    const composite=(fg,bg)=>{ const a=fg.a+(bg.a*(1-fg.a)); if(!a)return {r:255,g:255,b:255,a:1}; return {r:(fg.r*fg.a+bg.r*bg.a*(1-fg.a))/a,g:(fg.g*fg.a+bg.g*bg.a*(1-fg.a))/a,b:(fg.b*fg.a+bg.b*bg.a*(1-fg.a))/a,a:1}; };
    const luminance=(c)=>{const f=[c.r,c.g,c.b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*f[0]+.7152*f[1]+.0722*f[2]};
    const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    const images=[...document.images].filter(visible);
    const missingAlt=images.filter(i=>!i.hasAttribute('alt')).slice(0,30).map(i=>({src:i.currentSrc||i.src,element:short(i)}));
    const emptyAlt=images.filter(i=>i.hasAttribute('alt')&&!i.alt.trim()&&!i.getAttribute('role')?.includes('presentation')).slice(0,20).map(i=>({src:i.currentSrc||i.src,element:short(i)}));
    const headingEls=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible);
    const headingLevels=headingEls.map(h=>Number(h.tagName.slice(1)));
    const headingIssues=[];
    if(headingEls.filter(h=>h.tagName==='H1').length===0) headingIssues.push('No visible H1 heading');
    if(headingEls.filter(h=>h.tagName==='H1').length>1) headingIssues.push('Multiple visible H1 headings');
    for(let i=1;i<headingLevels.length;i++) if(headingLevels[i]>headingLevels[i-1]+1) headingIssues.push(`Heading level jumps from H${headingLevels[i-1]} to H${headingLevels[i]}`);
    const contrastIssues=[];
    for(const el of [...document.querySelectorAll('body *')].filter(visible).slice(0,2500)){
      const text=(el.childNodes.length && [...el.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim())) || ['INPUT','BUTTON'].includes(el.tagName);
      if(!text) continue;
      const cs=getComputedStyle(el); const fg=parseColor(cs.color); if(!fg) continue;
      let bg=null,cur=el;
      while(cur&&!bg){const c=parseColor(getComputedStyle(cur).backgroundColor);if(c&&c.a>.05)bg=c;cur=cur.parentElement;}
      if(!bg) bg={r:255,g:255,b:255,a:1};
      const ratio=contrast(composite(fg,bg),bg);
      const size=parseFloat(cs.fontSize)||16; const bold=parseInt(cs.fontWeight,10)>=700;
      const min=(size>=24||(size>=18.66&&bold))?3:4.5;
      if(ratio<min) contrastIssues.push({element:short(el),ratio:Math.round(ratio*100)/100,required:min,foreground:cs.color,background:bg});
      if(contrastIssues.length>=30) break;
    }
    const focusables=[...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable="true"]')].filter(visible);
    const noName=focusables.filter(el=>!((el.getAttribute('aria-label')||'').trim()||(el.getAttribute('aria-labelledby')||'').trim()||(el.innerText||'').trim()||el.getAttribute('title')||el.value)).slice(0,25).map(short);
    const negativeTab=[...document.querySelectorAll('[tabindex="-1"]')].filter(visible).slice(0,15).map(short);
    const landmarks=[...document.querySelectorAll('main,[role="main"],nav,[role="navigation"],header,[role="banner"],footer,[role="contentinfo"]')].filter(visible).length;
    const breakpoints=new Set();
    const scan=(rules)=>{for(const rule of rules){const c=rule.conditionText||'';for(const m of c.matchAll(/(?:min|max)-width\s*:\s*([\d.]+)(px|em|rem)/gi)){const v=Math.round(parseFloat(m[1])*(m[2]==='px'?1:16));if(v>0&&v<4000)breakpoints.add(v)}if(rule.cssRules)try{scan(rule.cssRules)}catch{}}};
    for(const sheet of document.styleSheets)try{scan(sheet.cssRules)}catch{}
    return {
      width:viewportWidth,documentWidth:docWidth,horizontalOverflow:overflow,overflowBy:Math.max(0,docWidth-viewportWidth),overflowElements:overflowEls,clippedElements:clipped,overlappingControls:overlaps,coveredControls,blockedControls,navGeometry,
      accessibility:{missingAlt,emptyAlt,headingIssues,headingStructure:headingLevels.map((level,i)=>({level,text:(headingEls[i].innerText||'').trim().slice(0,80)})),contrastIssues,focusableCount:focusables.length,controlsWithoutAccessibleName:noName,negativeTabindex:negativeTab,landmarkCount:landmarks},
      breakpoints:[...breakpoints].sort((a,b)=>a-b)
    };
  }, width);
}

async function runQualityAudit(rawUrl, engines, widths) {
  const target = normalizeUrl(rawUrl);
  const chosen = [...new Set(engines)].filter(name => Object.hasOwn(QUALITY_ENGINES, name));
  if (!chosen.length) throw new Error('Select at least one supported browser engine.');
  const viewports = [...new Set(widths)].filter(w => Number.isInteger(w) && w >= 240 && w <= 2560).slice(0, 20);
  if (!viewports.length) throw new Error('No valid viewport widths supplied.');
  const results = [];
  for (const engineName of chosen) {
    const browserType = QUALITY_ENGINES[engineName];
    let browserInstance;
    const result = { engine: engineName, title: '', finalUrl: target, status: 'ok', consoleErrors: [], pageErrors: [], viewports: [], durationMs: 0 };
    const started = Date.now();
    try {
      browserInstance = await browserType.launch({ headless: true });
      const context = await browserInstance.newContext({ viewport: { width: viewports[0], height: 900 }, ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const dnsCache = new Map();
      await page.route('**/*', async route => { const allowed=await isSafeRequestTarget(route.request().url(),dnsCache); if(allowed) await route.continue().catch(()=>{}); else await route.abort('blockedbyclient').catch(()=>{}); });
      page.on('console', msg => { if(msg.type()==='error' && result.consoleErrors.length<30) result.consoleErrors.push(msg.text().slice(0,400)); });
      page.on('pageerror', err => { if(result.pageErrors.length<30) result.pageErrors.push(String(err.message||err).slice(0,400)); });
      const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(600);
      result.httpStatus = response?.status() ?? null;
      result.title = await page.title().catch(()=> '');
      result.finalUrl = page.url();
      for (const width of viewports) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(100);
        const viewportAudit = await collectPageAudit(page, width);
        await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
        const tabOrder = [];
        for (let tab = 0; tab < 10; tab++) {
          await page.keyboard.press('Tab').catch(() => {});
          const focused = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body || el === document.documentElement) return null;
            const tag = el.tagName.toLowerCase();
            const id = el.id ? `#${el.id}` : '';
            const text = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || '').trim().replace(/\s+/g,' ').slice(0,55);
            return `${tag}${id}${text ? ` — ${text}` : ''}`;
          });
          if (focused) tabOrder.push(focused);
        }
        viewportAudit.keyboardTabOrder = tabOrder;
        viewportAudit.keyboardTabCount = tabOrder.length;
        result.viewports.push(viewportAudit);
      }
      result.breakpoints = [...new Set(result.viewports.flatMap(v=>v.breakpoints||[]))].sort((a,b)=>a-b);
      await page.setViewportSize({ width: 1280, height: 820 });
      await page.waitForTimeout(120);
      result.previewImage = (await page.screenshot({ type:'jpeg', quality:65, fullPage:false })).toString('base64');
      result.durationMs = Date.now()-started;
      await context.close();
    } catch (err) {
      result.status = 'error';
      result.error = String(err?.message || err).slice(0,700);
      result.durationMs = Date.now()-started;
    } finally {
      await browserInstance?.close().catch(()=>{});
    }
    results.push(result);
  }
  const baseline = results.find(r=>r.engine==='chrome'&&r.status==='ok') || results.find(r=>r.status==='ok');
  for (const result of results) {
    result.navigationDifferences=[];
    if (!baseline || result===baseline) continue;
    for (const viewport of result.viewports) {
      const baseViewport=baseline.viewports.find(v=>v.width===viewport.width);
      if (!baseViewport) continue;
      for (const nav of viewport.navGeometry||[]) {
        const baseNav=(baseViewport.navGeometry||[]).find(x=>x.element.split(' — ')[0]===nav.element.split(' — ')[0]);
        if (!baseNav) continue;
        const dx=Math.abs(nav.x-baseNav.x),dy=Math.abs(nav.y-baseNav.y),dw=Math.abs(nav.width-baseNav.width),dh=Math.abs(nav.height-baseNav.height);
        if (dx>8||dy>8||dw>16||dh>12) result.navigationDifferences.push({width:viewport.width,element:nav.element,baseline:baseNav,current:nav,delta:{x:dx,y:dy,width:dw,height:dh}});
      }
    }
  }
  const issueSummary = results.map(r=>{
    const viewportsFound=r.viewports;
    const overflow=viewportsFound.filter(v=>v.horizontalOverflow).map(v=>({width:v.width,by:v.overflowBy}));
    const overlap=viewportsFound.flatMap(v=>v.overlappingControls.map(x=>({...x,width:v.width})));
    const clipped=viewportsFound.flatMap(v=>v.clippedElements.map(x=>({element:x,width:v.width})));
    const a11y=viewportsFound[0]?.accessibility;
    return {engine:r.engine,status:r.status,error:r.error||null,overflow,overlap:overlap.slice(0,30),covered:viewportsFound.flatMap(v=>(v.coveredControls||[]).map(x=>({element:x,width:v.width}))).slice(0,30),blocked:viewportsFound.flatMap(v=>(v.blockedControls||[]).map(x=>({...x,width:v.width}))).slice(0,30),navigationDifferences:r.navigationDifferences||[],breakpoints:r.breakpoints||[],clipped:clipped.slice(0,30),keyboardTabOrder:viewportsFound[0]?.keyboardTabOrder||[],accessibility:a11y?{missingAlt:a11y.missingAlt,emptyAlt:a11y.emptyAlt,headingIssues:a11y.headingIssues,contrastIssues:a11y.contrastIssues,controlsWithoutAccessibleName:a11y.controlsWithoutAccessibleName,focusableCount:a11y.focusableCount,negativeTabindex:a11y.negativeTabindex,landmarkCount:a11y.landmarkCount}:null,consoleErrors:r.consoleErrors,pageErrors:r.pageErrors};
  });
  return { ok:true, url:target, generatedAt:new Date().toISOString(), widths:viewports, results, summary:issueSummary };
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
      if (browserCdp) {
        const info = await browserCdp.send('SystemInfo.getProcessInfo').catch(() => null);
        if (info?.processInfo) {
          browserProcesses = info.processInfo.length;
          browserCpuSec = Math.round(info.processInfo.reduce((s, p) => s + (p.cpuTime || 0), 0) * 100) / 100;
        }
      }
      const nodeRssMb = Math.round((process.memoryUsage().rss / 1048576) * 10) / 10;
      return json(res, 200, { ok: true, nodeRssMb, browserProcesses, browserCpuSec, devices: deviceStats });
    }
    if (url.pathname === '/api/quality/run' && req.method === 'POST') {
      const body = await readBody(req);
      const audit = await runQualityAudit(body.url, Array.isArray(body.engines) ? body.engines : ['chrome','firefox','webkit'], Array.isArray(body.widths) ? body.widths : DEFAULT_STRESS_WIDTHS);
      return json(res, 200, audit);
    }
    if (url.pathname === '/api/agent/chat' && req.method === 'POST') {
      const body = await readBody(req);
      const message = String(body.message || '').trim().slice(0, 6000);
      if (!message) return json(res, 400, { error: 'Message is required.' });
      const baseUrl = process.env.HIGEN_AI_BASE_URL;
      const apiKey = process.env.HIGEN_AI_API_KEY;
      const model = process.env.HIGEN_AI_MODEL || 'gpt-4o-mini';
      if (baseUrl && apiKey) {
        const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST', headers: { 'content-type':'application/json', authorization:`Bearer ${apiKey}` },
          body: JSON.stringify({ model, temperature:0.2, messages:[
            { role:'system', content:'You are Higen Agent, a practical frontend debugging assistant. Explain findings accurately, distinguish evidence from hypotheses, suggest minimal CSS/JS patches, never claim you changed website source. Keep answers concise and actionable.' },
            { role:'user', content:`Current Higen audit report (JSON):\n${JSON.stringify(body.report || {}).slice(0, 24000)}\n\nUser question: ${message}` }
          ] }), signal: AbortSignal.timeout(45000)
        });
        const data = await response.json().catch(()=>({}));
        if (!response.ok) return json(res, 502, { error: data?.error?.message || `AI provider returned ${response.status}` });
        return json(res, 200, { ok:true, answer:data?.choices?.[0]?.message?.content || 'No response from model.', provider:'configured' });
      }
      const report = body.report || {};
      const summaries = Array.isArray(report.summary) ? report.summary : [];
      const issues = summaries.flatMap(item => [
        ...(item.overflow||[]).map(x=>`${item.engine}: horizontal overflow at ${x.width}px (+${x.by}px)`),
        ...(item.overlap||[]).map(x=>`${item.engine}: overlapping controls at ${x.width}px: ${x.first} / ${x.second}`),
        ...(item.clipped||[]).map(x=>`${item.engine}: clipped element at ${x.width}px: ${x.element}`),
        ...(item.consoleErrors||[]).slice(0,5).map(x=>`${item.engine}: console error: ${x}`),
        ...(item.pageErrors||[]).slice(0,5).map(x=>`${item.engine}: runtime error: ${x}`),
      ]);
      const tips = [];
      if (summaries.some(x => (x.overflow||[]).length)) tips.push('Horizontal overflow: inspect the reported element and its ancestors. Common fixes are `max-width: 100%` for media, `min-width: 0` for flex/grid children, and removing fixed widths that exceed the viewport.');
      if (summaries.some(x => (x.overlap||[]).length || (x.covered||[]).length)) tips.push('Overlapping controls: place controls in a flex/grid container with a consistent `gap`, allow `flex-wrap: wrap`, and avoid absolute positioning for ordinary toolbar actions. Check `z-index` only when the overlap is intentional.');
      if (summaries.some(x => (x.navigationDifferences||[]).length)) tips.push('Cross-browser navigation differences: compare computed `display`, `gap`, `font`, `line-height`, `box-sizing` and intrinsic button sizes at the reported breakpoint. Normalize form-control appearance where needed.');
      if (summaries.some(x => (x.accessibility?.contrastIssues||[]).length)) tips.push('Contrast: adjust foreground/background tokens until normal text reaches at least 4.5:1 (large text 3:1).');
      if (summaries.some(x => (x.accessibility?.missingAlt||[]).length)) tips.push('Images: add meaningful `alt` text, or use `alt=""` for purely decorative images.');
      if (summaries.some(x => (x.accessibility?.controlsWithoutAccessibleName||[]).length)) tips.push('Controls without names: provide visible text, an associated `<label>`, or an appropriate `aria-label`.');
      const answer = issues.length
        ? `I reviewed the current Higen findings. There are ${issues.length} recorded issue signals.\n\n${issues.slice(0,14).map((x,i)=>`${i+1}. ${x}`).join('\n')}\n\nSuggested debugging steps:\n${tips.map((x,i)=>`${i+1}. ${x}`).join('\n')}\n\nThese are evidence-based starting points, not proof of root cause. Higen has not modified your source files. Configure HIGEN_AI_BASE_URL, HIGEN_AI_API_KEY and HIGEN_AI_MODEL to enable deeper source-aware code suggestions.`
        : `I don't see a completed audit report with findings yet. Run Cross-browser + Responsive Audit first. I can then explain browser differences, overflow, clipped elements, overlapping controls and accessibility findings.\n\nFor source-aware code suggestions, configure HIGEN_AI_BASE_URL, HIGEN_AI_API_KEY and HIGEN_AI_MODEL.`;
      return json(res, 200, { ok:true, answer, provider:'local-diagnostics' });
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
      isTablet: url.searchParams.get('tablet') === '1',
      dpr: Math.min(4, Math.max(1, Number(url.searchParams.get('dpr') || 1))),
      kbHeight: Number(url.searchParams.get('kb') || 0),
      browser: ['chromium', 'firefox', 'webkit'].includes(url.searchParams.get('browser')) ? url.searchParams.get('browser') : 'chromium',
    };
    const key = deviceKey(sessionId, deviceId);
    const socket = req.socket;
    socket.setNoDelay(true);

    (async () => {
      let dev = devices.get(key);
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
  if (browser) await browser.close().catch(() => {});
  process.exit(0);
};

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, shutdown);
process.on('unhandledRejection', (err) => console.error('[higen] unhandled', err));

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[higen] control server on http://127.0.0.1:${PORT}`);
});
