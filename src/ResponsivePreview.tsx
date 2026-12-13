import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BROWSERS, DEVICE_GROUPS, DEVICE_PRESETS, browsersFor, findDevice, isCustomDevice, makeCustomDevice } from './devices';
import type { Browser, DevicePreset } from './devices';
import { LANGS, WSDICTS, setLang, useLang } from './i18n';
const VirtualKeyboard = lazy(() =>
  import('./VirtualKeyboard').then((m) => ({ default: m.VirtualKeyboard })),
);
import { AuditPanel } from './components/AuditPanel';
import { CssEditorPanel } from './components/CssEditorPanel';
import { DiffPanel } from './components/DiffPanel';
import {
  IconAudit,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconCursorClick,
  IconDevices,
  IconDiff,
  IconEdit,
  IconEyeOff,
  IconKeyboard,
  IconMedia,
  IconMoon,
  IconPlus,
  IconRuler,
  IconReload,
  IconRotate,
  IconSave,
  IconSun,
} from './icons';
import { baselineGet, baselinePut } from './baselineStore';
import type { StoredBaseline } from './baselineStore';
import { normalizeUrl } from './lib/normalizeUrl';

export type { DevicePreset };
export { DEVICE_PRESETS };


// Selection payload shared by canvas pick and Elements-tree pick.
type EditSel = {
  deviceId: string;
  marker: string;
  selector: string;
  tag: string;
  rect: { x: number; y: number; w: number; h: number };
  origCss: string;
  origText: string | null;
  hasChildren: boolean;
};

// ---------------------------------------------------------------------------
// Layout audit: in-page checks executed per device through /api/device/eval.
type AuditIssue = {
  kind: 'pageOverflowX' | 'overflowX' | 'textClip' | 'overlap' | 'contrast';
  sev: 'error' | 'warn';
  detail: string;
  path: string;
  rect: { x: number; y: number; w: number; h: number };
  snippet: string;
};
type AuditResult = {
  vw: number;
  vh: number;
  issues: AuditIssue[];
  counts: { error: number; warn: number };
};

// Per-device audit lifecycle: 'waiting' = probing page readiness, 'scanning' =
// expression running, 'done'/'failed' = terminal states. A failed scan must
// never look like "not scanned yet".
type AuditEntry = {
  status: 'waiting' | 'scanning' | 'done' | 'failed';
  result?: AuditResult;
  at?: number;
  notReady?: boolean;
};

// Runs inside the audited page. Bounds: element walk capped, per-kind caps,
// viewport-proximity filter, so big apps stay well under the eval limits.
const AUDIT_EXPRESSION = `(() => {
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const issues = [];
  const cap = { overflowX: 10, textClip: 10, overlap: 8, contrast: 8 };
  const n = { overflowX: 0, textClip: 0, overlap: 0, contrast: 0 };
  const push = (i) => { if (n[i.kind] >= cap[i.kind]) return; n[i.kind]++; issues.push(i); };
  const sel = (el) => {
    const parts = [];
    let e = el;
    for (let d = 0; e && e.tagName !== 'BODY' && d < 5; d++, e = e.parentElement) {
      let p = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(p + '#' + e.id); break; }
      const par = e.parentElement;
      if (par) {
        const sibs = Array.from(par.children).filter((c) => c.tagName === e.tagName);
        if (sibs.length > 1) p += ':nth-of-type(' + (sibs.indexOf(e) + 1) + ')';
      }
      parts.unshift(p);
    }
    return parts.join(' > ') || 'body';
  };
  const snippet = (el) => {
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const near = (r) => r.bottom > -50 && r.top < vh + 50 && r.right > -50 && r.left < vw + 50;
  if (document.documentElement.scrollWidth > vw + 1) {
    issues.push({ kind: 'pageOverflowX', sev: 'error', detail: 'scrollWidth ' + document.documentElement.scrollWidth + ' > viewport ' + vw, path: 'html', rect: { x: 0, y: 0, w: vw, h: Math.min(vh, 60) }, snippet: 'document' });
  }
  const all = document.body ? document.body.querySelectorAll('*') : [];
  const interactives = [];
  const textEls = [];
  for (const el of all) {
    if (issues.length > 60) break;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !near(r)) continue;
    const interactive = el.matches('a,button,input,select,textarea,label,[role="button"],[role="link"],[onclick]');
    if (interactive) interactives.push(el);
    const ownText = Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim());
    if (ownText) textEls.push({ el, cs, r });
    if (n.overflowX < cap.overflowX && r.right > vw + 1 && cs.position !== 'fixed') {
      push({ kind: 'overflowX', sev: 'error', detail: 'right edge ' + Math.round(r.right) + 'px > viewport ' + vw + 'px', path: sel(el), rect: rectOf(el), snippet: snippet(el) });
    }
    if (n.textClip < cap.textClip && ownText && el.scrollWidth > el.clientWidth + 1) {
      const ov = cs.overflowX || cs.overflow;
      if (ov === 'hidden' || ov === 'clip' || cs.textOverflow === 'ellipsis') {
        push({ kind: 'textClip', sev: 'warn', detail: 'text clipped: content ' + el.scrollWidth + 'px in ' + el.clientWidth + 'px box', path: sel(el), rect: rectOf(el), snippet: snippet(el) });
      }
    }
    if (n.contrast < cap.contrast && ownText && r.width > 0) {
      const fg = cs.color;
      let bg = 'rgba(0, 0, 0, 0)';
      let p = el;
      for (let d = 0; p && d < 8; d++, p = p.parentElement) {
        const c = getComputedStyle(p).backgroundColor;
        if (c && !/rgba\\(0, 0, 0, 0\\)/.test(c)) { bg = c; break; }
      }
      const parse = (s) => (s.match(/[\\d.]+/g) || [255, 255, 255, 1]).map(Number);
      const F = parse(fg), B = parse(bg);
      const lum = (R, G, Bl) => {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(R) + 0.7152 * f(G) + 0.0722 * f(Bl);
      };
      const a = B.length > 3 ? B[3] : 1;
      const mix = (c) => Math.round(c * a + 255 * (1 - a));
      const l1 = lum(F[0], F[1], F[2]), l2 = lum(mix(B[0]), mix(B[1]), mix(B[2]));
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && /bold|[6-9]00/.test(cs.fontWeight));
      const need = big ? 3 : 4.5;
      if (ratio < need) {
        push({ kind: 'contrast', sev: 'warn', detail: 'contrast ' + ratio.toFixed(2) + ':1 (need ' + need + ':1) ' + fg + ' on ' + bg, path: sel(el), rect: rectOf(el), snippet: snippet(el) });
      }
    }
  }
  const inter = interactives.slice(0, 150);
  for (let i = 0; i < inter.length && n.overlap < cap.overlap; i++) {
    for (let j = i + 1; j < inter.length && n.overlap < cap.overlap; j++) {
      const a = inter[i], b = inter[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ox > 2 && oy > 2) {
        const area = ox * oy;
        const minArea = Math.min(ra.width * ra.height, rb.width * rb.height);
        if (area > minArea * 0.4) {
          push({ kind: 'overlap', sev: 'error', detail: snippet(a) + ' overlaps ' + snippet(b) + ' (' + Math.round((area / minArea) * 100) + '%)', path: sel(b), rect: rectOf(b), snippet: snippet(b) });
        }
      }
    }
  }
  const counts = { error: 0, warn: 0 };
  for (const i of issues) counts[i.sev]++;
  return { vw, vh, issues, counts };
})()`;

// Injects a temporary highlight box for an audit issue (or removes previous).
const AUDIT_HIGHLIGHT_EXPRESSION = (issue: AuditIssue) =>
  `(() => {
    document.getElementById('higen-audit-hl')?.remove();
    let target = null;
    try { target = document.querySelector(${JSON.stringify(issue.path)}); } catch (e) {}
    const box = document.createElement('div');
    box.id = 'higen-audit-hl';
    const r = target ? target.getBoundingClientRect() : { x: ${issue.rect.x}, y: ${issue.rect.y}, width: ${issue.rect.w}, height: ${issue.rect.h} };
    box.style.cssText = 'position:fixed;left:' + Math.max(0, r.x) + 'px;top:' + Math.max(0, r.y) +
      'px;width:' + r.width + 'px;height:' + r.height +
      'px;outline:3px solid #e11d48;outline-offset:2px;background:rgba(225,29,72,.12);z-index:2147483647;pointer-events:none;border-radius:2px;';
    document.body.appendChild(box);
    if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => box.remove(), 3000);
    return true;
  })()`;

// Gathers compact fix context for one audit issue (AI CSS fixer): outerHTML
// snippet plus the computed-style subset the model needs. Deliberately tiny —
// the request body stays ~1-2KB instead of shipping a screenshot.
const FIX_CONTEXT_EXPRESSION = (sel: string) => `(() => {
  let el = null;
  try { el = document.querySelector(${JSON.stringify(sel)}); } catch (e) {}
  if (!el) return null;
  const cs = getComputedStyle(el);
  const props = ['display','position','width','height','overflowX','overflowY','flexDirection','flexWrap','gap','fontSize','fontWeight','color','backgroundColor','whiteSpace','textOverflow','boxSizing','marginRight','paddingRight','minWidth'];
  const styles = {};
  for (const p of props) styles[p] = cs[p];
  let html = el.outerHTML || '';
  if (html.length > 400) html = html.slice(0, 400) + '…';
  const par = el.parentElement;
  return {
    vw: document.documentElement.clientWidth,
    vh: document.documentElement.clientHeight,
    href: location.href,
    html,
    styles,
    parent: par ? par.tagName.toLowerCase() + ' (' + Array.from(par.children).length + ' children)' : '',
  };
})()`;

// Pixel diff of two screenshots: A rendered in soft grayscale, pixels that
// differ beyond a per-channel sum tolerance in signal red. Shared by the
// engine diff and the baseline compare. B is resampled to A's size first so
// rotation/resize never crashes the compare.
const pixelDiff = async (blobA: Blob, blobB: Blob) => {
  const [imgA, imgB0] = await Promise.all([createImageBitmap(blobA), createImageBitmap(blobB)]);
  let imgB = imgB0;
  if (imgB0.width !== imgA.width || imgB0.height !== imgA.height) {
    const c = document.createElement('canvas');
    c.width = imgA.width;
    c.height = imgA.height;
    c.getContext('2d')!.drawImage(imgB0, 0, 0, c.width, c.height);
    imgB0.close();
    imgB = await createImageBitmap(c);
  }
  const w = imgA.width;
  const h = imgA.height;
  const ca = document.createElement('canvas');
  ca.width = w;
  ca.height = h;
  const ctxA = ca.getContext('2d')!;
  ctxA.drawImage(imgA, 0, 0, w, h);
  const cb = document.createElement('canvas');
  cb.width = w;
  cb.height = h;
  const ctxB = cb.getContext('2d')!;
  ctxB.drawImage(imgB, 0, 0, w, h);
  const pa = ctxA.getImageData(0, 0, w, h).data;
  const pb = ctxB.getImageData(0, 0, w, h).data;
  const out = ctxA.createImageData(w, h);
  const po = out.data;
  let count = 0;
  for (let i = 0; i < pa.length; i += 4) {
    const d =
      Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]);
    if (d > 30) {
      count++;
      po[i] = 225;
      po[i + 1] = 29;
      po[i + 2] = 72;
      po[i + 3] = 255;
    } else {
      const g = (pa[i] * 299 + pa[i + 1] * 587 + pa[i + 2] * 114) / 1000;
      po[i] = po[i + 1] = po[i + 2] = g;
      po[i + 3] = 255;
    }
  }
  imgA.close();
  imgB.close();
  return { pct: Math.round((count / (w * h)) * 10000) / 100, count, w, h, diff: out };
};

// Downscale a screenshot before baseline storage to keep IndexedDB usage low.
const downscaleBlob = async (blob: Blob, maxW: number): Promise<Blob> => {
  const img = await createImageBitmap(blob);
  if (img.width <= maxW) {
    img.close();
    return blob;
  }
  const c = document.createElement('canvas');
  c.width = maxW;
  c.height = Math.round((img.height * maxW) / img.width);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return await new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b || blob), 'image/png'));
};


export const DEFAULT_URL = 'http://google.com';

interface ResponsivePreviewProps {
  onBack: () => void;
}

interface DeviceState {
  streaming: boolean;
  loading: boolean;
  paused: boolean;
  keyboardOpen: boolean;
  inputType?: string;
  enterKeyHint?: string;
  rotated: boolean;
  colorScheme: 'auto' | 'light' | 'dark';
  error: string | null;
  connecting: boolean;
  title: string;
}

// Windowed desktop browsers leave room for tabs + address bar; must mirror
// WINDOW_CHROME_H in server/index.mjs.
const WINDOW_CHROME_H = 88;

const initialDeviceState: DeviceState = {
  streaming: false,
  loading: true,
  paused: false,
  keyboardOpen: false,
  rotated: false,
  colorScheme: 'auto',
  error: null,
  connecting: false,
  title: '',
};

type KbLang = 'en' | 'vi' | 'de' | 'zh';

const KB_LANG_META: Record<KbLang, { flag: string; label: string }> = {
  en: { flag: '🇬🇧', label: 'English (QWERTY)' },
  vi: { flag: '🇻🇳', label: 'Tiếng Việt (Telex)' },
  de: { flag: '🇩🇪', label: 'Deutsch (QWERTZ)' },
  zh: { flag: '🇨🇳', label: '中文 (Pinyin)' },
};

type CanvasRenderer =
  | { kind: 'bitmap'; ctx: ImageBitmapRenderingContext }
  | { kind: '2d'; ctx: CanvasRenderingContext2D };

// Frame-pipeline instrumentation (Dot 20, step 4): collects WS-arrival and
// draw timestamps per device for end-to-end lag analysis. Enabled only when
// localStorage 'higen-perf' is '1'; zero cost otherwise.
const PERF_ON = typeof localStorage !== 'undefined' && localStorage.getItem('higen-perf') === '1';
type PerfEntry = { arr: number[]; draw: number[] };
const perfTap: Record<string, PerfEntry> | null = PERF_ON
  ? ((globalThis as unknown as { __higenPerfTap?: Record<string, PerfEntry> }).__higenPerfTap ??=
    {})
  : null;
const perfPush = (deviceId: string, kind: keyof PerfEntry) => {
  if (!perfTap) return;
  const entry = (perfTap[deviceId] ??= { arr: [], draw: [] });
  const list = entry[kind];
  list.push(performance.now());
  if (list.length > 1200) list.shift();
};

export default function ResponsivePreview({ onBack }: ResponsivePreviewProps) {
  const lang = useLang();
  const t = WSDICTS[lang];
  const [langOpen, setLangOpen] = useState(false);
  const [kbdMenuOpen, setKbdMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [urlInput, setUrlInput] = useState(DEFAULT_URL);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  // Device list must hydrate from localStorage synchronously in the state
  // initializer. Restoring in an effect races the persistence effect, which
  // then overwrites the saved selection with these defaults on every mount
  // (silently replacing e.g. iPad Pro 12.9" with iPad mini).
  const [devices, setDevices] = useState<DevicePreset[]>(() => {
    try {
      const saved = localStorage.getItem('higen-devices');
      if (saved) {
        // findAnyDevice is not usable here (defined later in the component),
        // so resolve presets from the module and customs from storage.
        let customs: DevicePreset[] = [];
        try {
          const cs = JSON.parse(localStorage.getItem('higen-custom-devices') || '[]');
          if (Array.isArray(cs)) customs = cs.filter((d: DevicePreset) => isCustomDevice(d));
        } catch { }
        const ids: string[] = JSON.parse(saved);
        const restored = ids
          .map((id) => findDevice(id) || customs.find((c) => c.id === id))
          .filter(Boolean) as DevicePreset[];
        if (restored.length) return restored;
      }
    } catch { }
    return [
      findDevice('iphone-14')!,
      findDevice('ipad-mini')!,
      findDevice('macbook-air')!,
    ];
  });
  const [states, setStates] = useState<Record<string, DeviceState>>({});
  const [customDevices, setCustomDevices] = useState<DevicePreset[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('higen-custom-devices') || '[]');
      return Array.isArray(saved) ? saved.filter((d) => isCustomDevice(d)) : [];
    } catch {
      return [];
    }
  });
  const [showCustomForm, setShowCustomForm] = useState(false);
  // Sync devices: when on, interactions on one panel (scroll, click, type) are
  // mirrored to every other panel at the same relative viewport position.
  // Session-only — always starts Off.
  const [syncDevices, setSyncDevices] = useState(false);
  const [limit, setLimit] = useState<number>(6);
  const [kbLangs, setKbLangs] = useState<Record<string, KbLang>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('higen-kblangs') || '{}');
      return typeof saved === 'object' && saved ? saved : {};
    } catch {
      return {};
    }
  });
  const deviceKbLang = (id: string): KbLang => kbLangs[id] || 'en';
  const setDeviceKbLang = (id: string, next: KbLang) => {
    setKbLangs((prev) => {
      const map = { ...prev, [id]: next };
      localStorage.setItem('higen-kblangs', JSON.stringify(map));
      return map;
    });
  };
  const setAllKbLang = (next: KbLang) => {
    const map: Record<string, KbLang> = {};
    for (const d of devicesRef.current) map[d.id] = next;
    localStorage.setItem('higen-kblangs', JSON.stringify(map));
    setKbLangs(map);
  };
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (localStorage.getItem('higen-theme') as 'dark' | 'light') || 'dark',
  );
  const [toolbarHidden, setToolbarHidden] = useState<boolean>(
    () => localStorage.getItem('higen-toolbar-hidden') === '1',
  );
  const [zoom, setZoom] = useState<number>(() => {
    const saved = Number(localStorage.getItem('higen-zoom'));
    return saved >= 0.4 && saved <= 1.6 ? saved : 1;
  });
  // Per-device zoom (touchpad pinch / ctrl+wheel, toolbar buttons). Session-only:
  // it is a view adjustment, not part of the saved workspace.
  const [deviceZoom, setDeviceZoom] = useState<Record<string, number>>({});
  const deviceZoomRef = useRef(deviceZoom);
  deviceZoomRef.current = deviceZoom;
  // Per-device fullscreen (desktop devices only, menu ⋯): the remote page's
  // viewport switches from windowed (screen minus browser chrome) to the full
  // device screen — F11 on the remote browser. Session-only by design.
  const [fsDevices, setFsDevices] = useState<Record<string, boolean>>({});
  const fsDevicesRef = useRef(fsDevices);
  fsDevicesRef.current = fsDevices;
  const anyDeviceFs = Object.values(fsDevices).some(Boolean);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [layout, setLayout] = useState<'wrap' | 'row' | 'grid'>(() => {
    const saved = localStorage.getItem('higen-layout');
    return saved === 'row' || saved === 'grid' ? saved : 'wrap';
  });
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Per-device browser engine (Dot 16). Persisted; defaults to Chromium.
  const [browserFor, setBrowserFor] = useState<Record<string, Browser>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('higen-browsers') || '{}');
      return typeof saved === 'object' && saved ? saved : {};
    } catch {
      return {};
    }
  });
  const browserOf = (id: string): Browser => browserFor[id] || 'chromium';
  const browserRef = useRef(browserFor);
  browserRef.current = browserFor;
  const setDeviceBrowser = (id: string, next: Browser) => {
    setBrowserFor((prev) => {
      const map = { ...prev, [id]: next };
      localStorage.setItem('higen-browsers', JSON.stringify(map));
      return map;
    });
    // A browser change needs a brand-new backend device: the engine is chosen
    // at open time, so tear the old one down and reconnect.
    cleanupDeviceClient(id);
    const url = activeUrlRef.current;
    const device = devicesRef.current.find((d) => d.id === id);
    if (url && device) setTimeout(() => connect(device, url), 0);
    clearAuditFor([id]);
  };
  const [autoPause, setAutoPause] = useState(() => localStorage.getItem('higen-auto-pause') !== '0');
  const [measureOn, setMeasureOn] = useState(false);
  const [mediaOn, setMediaOn] = useState(false);
  const [measureBoxes, setMeasureBoxes] = useState<Record<string, { x: number; y: number; w: number; h: number; label: string } | null>>({});
  const [mediaData, setMediaData] = useState<Record<string, { dir: 'min' | 'max'; value: number }[]>>({});
  const [editMode, setEditMode] = useState(false);
  const [auditOn, setAuditOn] = useState(false);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditData, setAuditData] = useState<Record<string, AuditEntry>>({});
  // Navigation invalidates audit results: the numbers no longer describe the
  // page the user is looking at, so drop them instead of showing stale data.
  const clearAuditFor = useCallback((ids: string[]) => {
    setAuditData((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);
  const [diffOn, setDiffOn] = useState(false);
  const [diffBusy, setDiffBusy] = useState(false);
  const [diffA, setDiffA] = useState('');
  const [diffB, setDiffB] = useState('');
  // AI CSS fixer (audit panel): one request at a time, latest answer shown.
  const [aiBusyFor, setAiBusyFor] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{ deviceId: string; kind: string; css: string; explain: string; model: string } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  // Visual-regression baselines (diff panel), one per device.
  const [blDevice, setBlDevice] = useState('');
  const [blInfo, setBlInfo] = useState<{ ts: number; url: string } | null>(null);
  const [blBusy, setBlBusy] = useState<'save' | 'compare' | null>(null);
  const [sel, setSel] = useState<EditSel | null>(null);
  const [editTextDraft, setEditTextDraft] = useState('');
  // DevTools sidebar (Dot 13): DOM tree + per-declaration inline style editing.
  const [devtoolsW, setDevtoolsW] = useState(() => {
    const v = Number(localStorage.getItem('higen-dtw'));
    return v >= 280 && v <= 600 ? v : 340;
  });
  const [dtTree, setDtTree] = useState<{ anc: { node: string; tag: string }[]; children: { node: string; tag: string }[] } | null>(null);
  const [dtDecls, setDtDecls] = useState<{ prop: string; value: string; on: boolean }[]>([]);
  const [dtComputed, setDtComputed] = useState<[string, string][]>([]);
  const [dtNewProp, setDtNewProp] = useState('');
  const [dtNewValue, setDtNewValue] = useState('');
  const dtDrag = useRef<{ startX: number; startW: number; w: number } | null>(null);
  const [urlHistory, setUrlHistory] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('higen-url-history') || '[]');
      return Array.isArray(saved) ? saved.filter((u) => typeof u === 'string').slice(0, 8) : [];
    } catch {
      return [];
    }
  });

  const sessionId = useRef(Math.random().toString(36).slice(2) + Date.now().toString(36));
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const frameRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scalerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [frameHeights, setFrameHeights] = useState<Record<string, number>>({});
  const [labelHeights, setLabelHeights] = useState<Record<string, number>>({});
  const [areaW, setAreaW] = useState(0);
  const socketsRef = useRef<Record<string, WebSocket | null>>({});
  const previewAreaRef = useRef<HTMLDivElement | null>(null);
  const deviceMenuRef = useRef<HTMLDivElement | null>(null);
  const rendererRefs = useRef<Record<string, CanvasRenderer | null>>({});
  const workerRef = useRef<Worker | null>(null);
  const errorTimersRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const retryTimersRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  // Quiet-retry counter for transient server-side navigation failures; reset
  // as soon as real frames stream in again.
  const navRetriesRef = useRef<Record<string, number>>({});
  const retryStartRef = useRef<Record<string, number | null>>({});
  const visibilityRef = useRef<Record<string, boolean>>({});
  const lastMeasureSend = useRef<Record<string, number>>({});
  const devicesRef = useRef(devices);
  const statesRef = useRef(states);
  const activeUrlRef = useRef<string | null>(null);
  useEffect(() => {
    activeUrlRef.current = activeUrl;
  }, [activeUrl]);
  const lastResizeSig = useRef<Record<string, string>>({});
  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);
  useEffect(() => {
    statesRef.current = states;
  }, [states]);
  useEffect(() => {
    localStorage.setItem('higen-custom-devices', JSON.stringify(customDevices));
  }, [customDevices]);

  const allDevices = useMemo(() => [...DEVICE_PRESETS, ...customDevices], [customDevices]);
  const findAnyDevice = (id: string) => allDevices.find((d) => d.id === id);

  // Effective per-device dimensions: rotation swaps width/height without
  // touching the preset itself.
  const effDevice = (device: DevicePreset): DevicePreset => {
    const st = states[device.id] || initialDeviceState;
    return st.rotated ? { ...device, width: device.height, height: device.width } : device;
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('higen-theme', theme);
  }, [theme]);

  useEffect(() => {
    const savedUrl = localStorage.getItem('higen-url');
    // Device ids were already hydrated synchronously in the useState
    // initializer above; only the team-config fallback remains here.
    const hadSavedDevices = !!localStorage.getItem('higen-devices');
    if (savedUrl) setUrlInput(savedUrl);
    // Team-shared workspace: .higen.json provides defaults (only where the
    // browser has no local memory of its own) and merges custom devices.
    fetch('/api/config')
      .then((r) => r.json())
      .then(({ config }) => {
        if (!config) return;
        const fileCustoms: DevicePreset[] = Array.isArray(config.customDevices)
          ? config.customDevices.filter((d: DevicePreset) => isCustomDevice(d))
          : [];
        if (fileCustoms.length) {
          setCustomDevices((prev) => {
            const known = new Set(prev.map((d) => d.id));
            return [...prev, ...fileCustoms.filter((d) => !known.has(d.id))];
          });
        }
        if (!hadSavedDevices && Array.isArray(config.devices)) {
          const restored = config.devices
            .map((id: string) => findAnyDevice(id))
            .filter(Boolean) as DevicePreset[];
          if (restored.length) setDevices(restored);
        }
        if (!savedUrl && typeof config.url === 'string') setUrlInput(config.url);
      })
      .catch(() => { });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem('higen-devices', JSON.stringify(devices.map((d) => d.id)));
  }, [devices]);

  useEffect(() => {
    // One-time cleanup of the removed sync feature's persisted state.
    localStorage.removeItem('higen-sync');
  }, []);

  useEffect(() => {
    localStorage.setItem('higen-toolbar-hidden', toolbarHidden ? '1' : '0');
  }, [toolbarHidden]);

  useEffect(() => {
    localStorage.setItem('higen-zoom', String(zoom));
  }, [zoom]);

  useEffect(() => {
    localStorage.setItem('higen-layout', layout);
  }, [layout]);

  useEffect(() => {
    if (!menuFor) return;
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest?.('.device-menu')) setMenuFor(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuFor]);

  const drawBitmapToCanvas = useCallback((deviceId: string, bitmap: ImageBitmap, w: number, h: number) => {
    const canvas = canvasRefs.current[deviceId];
    if (!canvas) {
      bitmap.close();
      return;
    }
    const bw = canvas.width || w;
    const bh = canvas.height || h;
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    // The worker scales frames into the UI-controlled target size, so matching
    // bitmaps take the fast bitmaprenderer path. A mismatch can only be a
    // transient resync — draw scaled when a 2d context is obtainable, otherwise
    // drop the frame and resync the worker instead of reallocating contexts.
    const refs = rendererRefs.current;
    if (w === canvas.width && h === canvas.height) {
      let renderer = refs[deviceId];
      if (!renderer) {
        const bitmapCtx = canvas.getContext('bitmaprenderer');
        renderer = bitmapCtx ? { kind: 'bitmap', ctx: bitmapCtx } : null;
        refs[deviceId] = renderer;
      }
      if (renderer?.kind === 'bitmap') {
        renderer.ctx.transferFromImageBitmap(bitmap);
        return;
      }
    }
    let renderer = refs[deviceId];
    if (!renderer || renderer.kind === '2d') {
      const ctx2d = canvas.getContext('2d', { alpha: false });
      if (ctx2d) {
        renderer = { kind: '2d', ctx: ctx2d };
        refs[deviceId] = renderer;
        renderer.ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return;
      }
    }
    workerRef.current?.postMessage({ type: 'resize', deviceId, width: canvas.width, height: canvas.height });
    bitmap.close();
  }, []);

  useEffect(() => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    const worker = new Worker(new URL('./frameWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (
      ev: MessageEvent<{ type: string; deviceId: string; bitmap: ImageBitmap; width: number; height: number }>,
    ) => {
      if (ev.data?.type === 'bitmap') {
        perfPush(ev.data.deviceId, 'draw');
        drawBitmapToCanvas(ev.data.deviceId, ev.data.bitmap, ev.data.width, ev.data.height);
      }
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [drawBitmapToCanvas]);

  // Keep the worker's target surface in sync with the UI viewport (rotate,
  // virtual keyboard, windowed desktop). The worker scales every frame into
  // that size, so the canvas never receives a mismatched bitmap (the old
  // per-frame resize blanked out the bottom slice during keyboard transitions
  // and froze typed text). The windowed-desktop subtraction must mirror
  // getViewportHeight() / the server's viewportSize() exactly.
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;
    for (const d of devices) {
      const st = states[d.id] || initialDeviceState;
      const eff = st.rotated ? { ...d, width: d.height, height: d.width } : d;
      const base =
        st.keyboardOpen && d.keyboardHeight > 0 ? Math.max(200, eff.height - d.keyboardHeight) : eff.height;
      const vh = d.type === 'desktop' && !fsDevices[d.id] ? Math.max(300, base - WINDOW_CHROME_H) : base;
      // Only post a resize when the target surface actually changed — this effect
      // re-runs on every state update, and flooding the worker with identical
      // resize messages while it decodes JPEG frames causes visible jank.
      const sig = `${eff.width}x${vh}`;
      if (lastResizeSig.current[d.id] === sig) continue;
      lastResizeSig.current[d.id] = sig;
      worker.postMessage({ type: 'resize', deviceId: d.id, width: eff.width, height: vh });
    }
  }, [devices, states, fsDevices]);

  const paintFrameFallback = useCallback(
    async (deviceId: string, buffer: ArrayBuffer) => {
      try {
        const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/jpeg' }));
        drawBitmapToCanvas(deviceId, bitmap, bitmap.width, bitmap.height);
      } catch { }
    },
    [drawBitmapToCanvas],
  );

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      const inCanvas = target?.classList?.contains('device-canvas');

      const key = ev.key.toLowerCase();
      if (key === 'escape' && devicesOpen) {
        setDevicesOpen(false);
        return;
      }
      if (key === 'h' && (ev.altKey || (!inInput && !inCanvas))) {
        ev.preventDefault();
        setToolbarHidden((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [devicesOpen]);

  useEffect(() => {
    if (!devicesOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (deviceMenuRef.current && !deviceMenuRef.current.contains(ev.target as Node)) {
        setDevicesOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [devicesOpen]);

  useEffect(() => {
    if (!langOpen) return;
    const onDown = (ev: PointerEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(ev.target as Node)) setLangOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [langOpen]);

  useEffect(() => {
    localStorage.setItem('higen-auto-pause', autoPause ? '1' : '0');
  }, [autoPause]);

  useEffect(() => {
    if (!autoPause) {
      for (const d of devices) {
        if (visibilityRef.current[d.id] !== true) {
          visibilityRef.current[d.id] = true;
          const ws = socketsRef.current[d.id];
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'visibility', visible: true }));
          }
        }
      }
      return;
    }
    const area = previewAreaRef.current;
    if (!area || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const deviceId = (entry.target as HTMLElement).dataset.deviceId;
          if (!deviceId) continue;
          const visible = entry.isIntersecting;
          if (visibilityRef.current[deviceId] === visible) continue;
          visibilityRef.current[deviceId] = visible;
          const ws = socketsRef.current[deviceId];
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'visibility', visible }));
          }
        }
      },
      { root: area, threshold: 0.02 },
    );
    for (const d of devices) {
      const el = frameRefs.current[d.id];
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [devices, autoPause]);

  useEffect(() => {
    const area = previewAreaRef.current;
    if (!area) return;
    // React registers wheel listeners passively, so preventDefault() in onWheel
    // cannot keep the workspace from scrolling. This non-passive listener blocks
    // the default workspace scroll whenever the wheel starts over a device panel,
    // turns touchpad pinch (ctrl+wheel) into a per-device zoom, and while a panel
    // is zoomed in lets plain wheel pan the crop, falling through to the remote
    // page only when the crop cannot move any further in that direction.
    const block = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const frame = target?.closest?.('.device-frame') as HTMLElement | null;
      if (!frame) return;
      const id = frame.dataset.deviceId;
      if (!id) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const old = deviceZoomRef.current[id] || 1;
        const next = Math.min(3, Math.max(0.25, Math.round(old * Math.exp(-e.deltaY * 0.0015) * 100) / 100));
        if (next === old) return;
        const viewport = frame.querySelector('.device-viewport') as HTMLElement | null;
        if (viewport) {
          // Keep the point under the cursor stationary while the scale changes.
          const rect = viewport.getBoundingClientRect();
          const cx = e.clientX - rect.left;
          const cy = e.clientY - rect.top;
          const ratio = next / old;
          const left = (viewport.scrollLeft + cx) * ratio - cx;
          const top = (viewport.scrollTop + cy) * ratio - cy;
          requestAnimationFrame(() => {
            viewport.scrollLeft = left;
            viewport.scrollTop = top;
          });
        }
        setDeviceZoom((prev) => ({ ...prev, [id]: next }));
        return;
      }
      if (
        target?.closest?.('.device-canvas')
      ) {
        // Pan-locally only applies when the panel actually shows a crop of the
        // page: zoomed in, or a fullscreen desktop cover scale. The old
        // overflow-based check also fired at plain 100% zoom, because
        // transform: scale never shrinks the layout box — any panel narrower
        // than the device's CSS width (e.g. a 1280px MacBook preset) reported
        // overflow forever and the remote page never received a wheel.
        const zoomed = (deviceZoomRef.current[id] || 1) > 1;
        const fsOn = !!fsDevicesRef.current[id];
        const viewport = frame.querySelector('.device-viewport') as HTMLElement | null;
        if (zoomed || fsOn) {
          const overflows =
            !!viewport &&
            (viewport.scrollWidth > viewport.clientWidth + 1 || viewport.scrollHeight > viewport.clientHeight + 1);
          if (viewport && overflows) {
            const canY =
              (e.deltaY > 0 && viewport.scrollTop < viewport.scrollHeight - viewport.clientHeight - 1) ||
              (e.deltaY < 0 && viewport.scrollTop > 1);
            const canX =
              (e.deltaX > 0 && viewport.scrollLeft < viewport.scrollWidth - viewport.clientWidth - 1) ||
              (e.deltaX < 0 && viewport.scrollLeft > 1);
            if (canY || canX) return; // default action pans the zoomed crop
          }
        }
        e.preventDefault();
        const device = devicesRef.current.find((d) => d.id === id);
        const canvas = canvasRefs.current[id];
        const map = toViewportRef.current;
        if (device && canvas && map) {
          const { x, y } = map(device, canvas, e);
          sendEvent(id, { kind: 'wheel', x, y, dx: e.deltaX, dy: e.deltaY });
        }
        return;
      }
      // Wheel over panel chrome/gaps: keep the workspace from scrolling.
      e.preventDefault();
    };
    area.addEventListener('wheel', block, { passive: false });
    return () => area.removeEventListener('wheel', block);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const patchState = useCallback((deviceId: string, patch: Partial<DeviceState>) => {
    setStates((prev) => ({ ...prev, [deviceId]: { ...(prev[deviceId] || initialDeviceState), ...patch } }));
  }, []);

  const setKeyboardOpen = useCallback(
    (device: DevicePreset, open: boolean, meta?: { inputType?: string; enterKeyHint?: string }) => {
      if (device.keyboardHeight <= 0) return;
      patchState(device.id, {
        keyboardOpen: open,
        ...(meta ? { inputType: meta.inputType, enterKeyHint: meta.enterKeyHint } : {}),
      });
      const ws = socketsRef.current[device.id];
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'keyboard', open, height: open ? device.keyboardHeight : 0 }));
      }
    },
    [patchState],
  );

  const queuedMouseRef = useRef<Record<string, Record<string, unknown>>>({});
  const queuedWheelRef = useRef<Record<string, { x: number; y: number; dx: number; dy: number }>>({});
  const inputRafRef = useRef<number>(0);

  const flushQueuedInputs = useCallback(() => {
    inputRafRef.current = 0;
    const mice = queuedMouseRef.current;
    const wheels = queuedWheelRef.current;
    queuedMouseRef.current = {};
    queuedWheelRef.current = {};
    for (const [deviceId, ev] of Object.entries(mice)) {
      const ws = socketsRef.current[deviceId];
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', event: ev }));
    }
    for (const [deviceId, w] of Object.entries(wheels)) {
      if (w.dx === 0 && w.dy === 0) continue;
      const ws = socketsRef.current[deviceId];
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', event: { kind: 'wheel', x: w.x, y: w.y, dx: w.dx, dy: w.dy } }));
      }
    }
  }, []);

  const sendEvent = useCallback(
    (deviceId: string, event: Record<string, unknown>) => {
      const kind = event.kind;
      if (kind === 'mouse') {
        queuedMouseRef.current[deviceId] = event;
        if (!inputRafRef.current) inputRafRef.current = requestAnimationFrame(flushQueuedInputs);
        return;
      }
      if (kind === 'wheel') {
        const prev = queuedWheelRef.current[deviceId];
        const dx = (prev ? prev.dx : 0) + Number(event.dx || 0);
        const dy = (prev ? prev.dy : 0) + Number(event.dy || 0);
        queuedWheelRef.current[deviceId] = { x: Number(event.x || 0), y: Number(event.y || 0), dx, dy };
        if (!inputRafRef.current) inputRafRef.current = requestAnimationFrame(flushQueuedInputs);
        return;
      }
      // Flush any pending move/wheel for this device before discrete click/key events.
      const pendingMouse = queuedMouseRef.current[deviceId];
      if (pendingMouse) {
        delete queuedMouseRef.current[deviceId];
        const ws = socketsRef.current[deviceId];
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', event: pendingMouse }));
      }
      const pendingWheel = queuedWheelRef.current[deviceId];
      if (pendingWheel) {
        delete queuedWheelRef.current[deviceId];
        if (pendingWheel.dx !== 0 || pendingWheel.dy !== 0) {
          const ws = socketsRef.current[deviceId];
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'input',
                event: { kind: 'wheel', x: pendingWheel.x, y: pendingWheel.y, dx: pendingWheel.dx, dy: pendingWheel.dy },
              }),
            );
          }
        }
      }
      const ws = socketsRef.current[deviceId];
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', event }));
    },
    [flushQueuedInputs],
  );

  const sendControl = useCallback((deviceId: string, msg: Record<string, unknown>) => {
    const ws = socketsRef.current[deviceId];
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  // Esc exits device fullscreen — and must also restore the server-side
  // viewport, not just the UI (the remote page stays 1280x800 otherwise).
  useEffect(() => {
    if (!anyDeviceFs) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      setFsDevices((prev) => {
        for (const id of Object.keys(prev)) sendControl(id, { type: 'fullscreen', on: false });
        return {};
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyDeviceFs, sendControl]);

  const nudge = useCallback(
    (deviceId: string) => sendControl(deviceId, { type: 'nudge' }),
    [sendControl],
  );

  const toggleRotate = useCallback(
    (device: DevicePreset) => {
      const next = !(statesRef.current[device.id] || initialDeviceState).rotated;
      patchState(device.id, { rotated: next });
      sendControl(device.id, { type: 'rotate', rotated: next });
    },
    [patchState, sendControl],
  );

  const applyColorScheme = useCallback(
    (device: DevicePreset, scheme: DeviceState['colorScheme']) => {
      patchState(device.id, { colorScheme: scheme });
      sendControl(device.id, { type: 'colorScheme', scheme });
    },
    [patchState, sendControl],
  );

  // Per-device reload: re-runs the current URL on this panel only. The server
  // re-applies the device's color scheme after the reload, so the light/dark
  // choice survives.
  const reloadDevice = useCallback(
    (device: DevicePreset) => {
      sendEvent(device.id, { kind: 'reload' });
      clearAuditFor([device.id]);
      patchState(device.id, { loading: true });
    },
    [clearAuditFor, patchState, sendEvent],
  );

  const sendToAll = useCallback(
    (event: Record<string, unknown>, exceptId?: string) => {
      for (const d of devicesRef.current) {
        if (d.id !== exceptId) sendEvent(d.id, event);
      }
    },
    [sendEvent],
  );

  // Runs a JS expression inside the remote page through /api/device/eval and
  // returns the parsed JSON result (or null on any failure). Used by the
  // measure overlay and the media-query inspector — no server changes needed.
  const evalOnDevice = useCallback(async (deviceId: string, expression: string): Promise<unknown> => {
    try {
      const r = await fetch('/api/device/eval', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionId.current, deviceId, expression }),
      });
      if (!r.ok) return null;
      const j = (await r.json()) as { ok?: boolean; result?: string };
      if (!j.ok || typeof j.result !== 'string') return null;
      try {
        return JSON.parse(j.result);
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  }, []);

  // --- Layout audit ---------------------------------------------------------
  // Audits one device end to end, streaming each state change into the panel
  // as it happens (no batch wait). Failures land in a visible 'failed' state.
  const scanDevice = useCallback(
    async (deviceId: string) => {
      const setEntry = (entry: AuditEntry) => setAuditData((prev) => ({ ...prev, [deviceId]: entry }));
      setEntry({ status: 'waiting' });
      // A scan on a half-loaded DOM produces garbage (fake errors or fake
      // clean), so wait for document.readyState === 'complete' first. Keep
      // probing through the same eval seam; cold-start devices just report
      // null and keep the loop going. After ~10s scan anyway but flag it.
      let ready = false;
      for (let i = 0; i < 34 && !ready; i++) {
        const rs = await evalOnDevice(deviceId, 'document.readyState');
        if (rs === 'complete') ready = true;
        else await new Promise((r) => setTimeout(r, 300));
      }
      setEntry({ status: 'scanning', notReady: !ready });
      const res = (await evalOnDevice(deviceId, AUDIT_EXPRESSION)) as AuditResult | null;
      if (res && Array.isArray(res.issues) && res.counts) {
        setEntry({ status: 'done', result: res, at: Date.now(), notReady: !ready });
      } else {
        setEntry({ status: 'failed', notReady: !ready });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const runAudit = useCallback(async () => {
    setAuditBusy(true);
    try {
      // Devices added mid-scan are intentionally skipped (Q5): they show as
      // "not scanned" and can be scanned individually from their row.
      await Promise.all(devicesRef.current.map((device) => scanDevice(device.id)));
    } finally {
      setAuditBusy(false);
    }
  }, [scanDevice]);

  const highlightIssue = useCallback(
    async (deviceId: string, issue: AuditIssue) => {
      await evalOnDevice(deviceId, AUDIT_HIGHLIGHT_EXPRESSION(issue));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  // --- Engine diff ----------------------------------------------------------
  const fetchShot = useCallback(
    async (deviceId: string): Promise<Blob | null> => {
      try {
        const r = await fetch(`/api/device?action=screenshot&sessionId=${sessionId.current}&deviceId=${encodeURIComponent(deviceId)}`);
        if (!r.ok) return null;
        const j = (await r.json()) as { ok?: boolean; data?: string };
        if (!j.ok || !j.data) return null;
        const bin = atob(j.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: 'image/png' });
      } catch {
        return null;
      }
    },
    [],
  );

  const diffUrls = useRef<string[]>([]);
  const trackUrl = (url: string) => {
    diffUrls.current.push(url);
    return url;
  };
  useEffect(() => () => diffUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const [diffResult, setDiffResult] = useState<{ urlA: string; urlB: string; pct: number; count: number; w: number; h: number; diff: ImageData; via: 'engine' | 'baseline' } | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const runDiff = useCallback(async () => {
    if (!diffA || !diffB || diffA === diffB) return;
    setDiffBusy(true);
    try {
      const [blobA, blobB] = await Promise.all([fetchShot(diffA), fetchShot(diffB)]);
      if (!blobA || !blobB) {
        showToast(t.backendError);
        return;
      }
      setDiffResult({
        urlA: trackUrl(URL.createObjectURL(blobA)),
        urlB: trackUrl(URL.createObjectURL(blobB)),
        via: 'engine',
        ...(await pixelDiff(blobA, blobB)),
      });
    } finally {
      setDiffBusy(false);
    }
  }, [diffA, diffB, fetchShot, showToast, t.backendError]);

  // Paint the composed diff onto the visible canvas once the result lands.
  useEffect(() => {
    if (!diffResult || !diffCanvasRef.current) return;
    const canvas = diffCanvasRef.current;
    canvas.width = diffResult.w;
    canvas.height = diffResult.h;
    canvas.getContext('2d')!.putImageData(diffResult.diff, 0, 0);
  }, [diffResult]);

  // Same-size candidates for the diff pickers (effective, rotation-aware).
  const diffCandidates = useMemo(() => {
    // Any two live devices may be diffed now. A viewport-size mismatch gets an
    // inline warning instead of being filtered out: pixelDiff resamples B to
    // A's size, so cross-size comparisons (390x844 vs 430x932) still run and
    // can reveal where a layout breaks — they are just noisier.
    return devices;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices, states]);

  const diffSizeMismatch = useMemo(() => {
    const a = devices.find((d) => d.id === diffA);
    const b = devices.find((d) => d.id === diffB);
    if (!a || !b) return false;
    const ea = effDevice(a);
    const eb = effDevice(b);
    return ea.width !== eb.width || ea.height !== eb.height;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices, states, diffA, diffB]);

  useEffect(() => {
    if (!diffOn) return;
    const pool = diffCandidates;
    if (pool.length >= 2 && (!diffA || !diffB || !pool.some((d) => d.id === diffA) || !pool.some((d) => d.id === diffB))) {
      setDiffA(pool[0].id);
      setDiffB(pool[1].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diffOn, diffCandidates]);

  // --- Visual-regression baselines (per device, IndexedDB) -------------------
  useEffect(() => {
    if (!diffOn || !blDevice) {
      setBlInfo(null);
      return;
    }
    let alive = true;
    void baselineGet(blDevice)
      .then((b: StoredBaseline | null) => {
        if (alive) setBlInfo(b ? { ts: b.ts, url: b.url } : null);
      })
      .catch(() => { });
    return () => {
      alive = false;
    };
  }, [diffOn, blDevice]);

  const saveBaseline = useCallback(async () => {
    if (!blDevice || blBusy) return;
    setBlBusy('save');
    try {
      const blob = await fetchShot(blDevice);
      if (!blob) {
        showToast(t.backendError);
        return;
      }
      // Store at most 1024px wide: keeps each baseline in the ~100-300KB range
      // while staying sharp enough for a meaningful pixel diff.
      const slim = await downscaleBlob(blob, 1024);
      const href = (await evalOnDevice(blDevice, 'location.href')) as string | null;
      await baselinePut(blDevice, { blob: slim, ts: Date.now(), url: typeof href === 'string' ? href : '' });
      const b = await baselineGet(blDevice).catch(() => null);
      setBlInfo(b ? { ts: b.ts, url: b.url } : null);
      showToast(t.blSaved);
    } catch {
      showToast(t.backendError);
    } finally {
      setBlBusy(null);
    }
  }, [blDevice, blBusy, fetchShot, evalOnDevice, showToast, t.backendError, t.blSaved]);

  const compareBaseline = useCallback(async () => {
    if (!blDevice || blBusy) return;
    setBlBusy('compare');
    try {
      const base = await baselineGet(blDevice);
      if (!base) {
        showToast(t.blNone);
        return;
      }
      const blob = await fetchShot(blDevice);
      if (!blob) {
        showToast(t.backendError);
        return;
      }
      setDiffResult({
        urlA: trackUrl(URL.createObjectURL(base.blob)),
        urlB: trackUrl(URL.createObjectURL(blob)),
        via: 'baseline',
        ...(await pixelDiff(base.blob, blob)),
      });
    } catch {
      showToast(t.backendError);
    } finally {
      setBlBusy(null);
    }
  }, [blDevice, blBusy, fetchShot, showToast, t.backendError, t.blNone]);

  // --- AI CSS fixer (audit panel -> /api/ai/fix proxy) -----------------------
  const fixWithAi = useCallback(
    async (deviceId: string, issue: AuditIssue) => {
      setAiBusyFor(`${deviceId}|${issue.path}`);
      setAiError(null);
      setAiResult(null);
      try {
        const ctx = (await evalOnDevice(deviceId, FIX_CONTEXT_EXPRESSION(issue.path))) as {
          vw: number;
          vh: number;
          href: string;
          html: string;
          styles: Record<string, string>;
          parent: string;
        } | null;
        const r = await fetch('/api/ai/fix', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            url: ctx?.href || '',
            vw: ctx?.vw || 0,
            vh: ctx?.vh || 0,
            kind: issue.kind,
            sev: issue.sev,
            detail: issue.detail,
            selector: issue.path,
            styles: ctx?.styles || {},
            html: ctx?.html || issue.snippet,
          }),
        });
        const j = (await r.json()) as { ok?: boolean; css?: string; explain?: string; model?: string; error?: string };
        if (!j.ok) {
          setAiError(j.error || t.aiFail);
          return;
        }
        setAiResult({ deviceId, kind: issue.kind, css: j.css || '', explain: j.explain || '', model: j.model || '' });
      } catch {
        setAiError(t.aiFail);
      } finally {
        setAiBusyFor(null);
      }
    },
    [evalOnDevice, t.aiFail],
  );

  const aiTest = useCallback(
    async (deviceId: string, css: string) => {
      await evalOnDevice(
        deviceId,
        `(() => { document.getElementById('higen-ai-test')?.remove(); const s = document.createElement('style'); s.id = 'higen-ai-test'; s.textContent = ${JSON.stringify(css)}; document.head.appendChild(s); })()`,
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const aiClearTest = useCallback(
    async (deviceId: string) => {
      await evalOnDevice(deviceId, `document.getElementById('higen-ai-test')?.remove()`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  useEffect(() => {
    if (auditOn && !auditBusy && devices.length > 0) void runAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auditOn]);

  const probeMeasure = useCallback(
    async (device: DevicePreset, x: number, y: number) => {
      const now = Date.now();
      if (now - (lastMeasureSend.current[device.id] || 0) < 90) return;
      lastMeasureSend.current[device.id] = now;
      const expression =
        `(() => { const el = document.elementFromPoint(${x}, ${y}); if (!el) return null; ` +
        `const r = el.getBoundingClientRect(); ` +
        `const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''; ` +
        `return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), ` +
        `label: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls }; })()`;
      const res = (await evalOnDevice(device.id, expression)) as {
        x: number;
        y: number;
        w: number;
        h: number;
        label: string;
      } | null;
      setMeasureBoxes((prev) => ({ ...prev, [device.id]: res || null }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const fetchMedia = useCallback(
    async (device: DevicePreset) => {
      // 1) Same-origin sheets are scanned in-page via cssRules.
      const expression =
        `(() => { const out = new Map(); const add = (ct) => { if (ct && /width/i.test(ct)) { ` +
        `for (const m of ct.matchAll(/(min|max)-width\\s*:\\s*([\\d.]+)(px|em|rem)/gi)) { ` +
        `let v = parseFloat(m[2]); if (m[3].toLowerCase() !== 'px') v *= 16; v = Math.round(v); ` +
        `const key = m[1].toLowerCase() + ':' + v; if (!out.has(key)) out.set(key, { dir: m[1].toLowerCase(), value: v }); } } }; ` +
        `const scan = (rules) => { for (const r of rules) { let ct = ''; try { ct = r.conditionText || (r.media && r.media.mediaText) || ''; } catch (e) {} add(ct); ` +
        `if (r.cssRules) { try { scan(r.cssRules); } catch (e) {} } } }; ` +
        `const crossOrigin = []; ` +
        `for (const sheet of document.styleSheets) { try { scan(sheet.cssRules); } catch (e) { ` +
        `if (sheet.href) crossOrigin.push(sheet.href); } } ` +
        `return { found: Array.from(out.values()), crossOrigin }; })()`;
      const res = (await evalOnDevice(device.id, expression)) as {
        found: { dir: 'min' | 'max'; value: number }[];
        crossOrigin: string[];
      } | null;
      const found = new Map<string, { dir: 'min' | 'max'; value: number }>();
      for (const bp of res?.found || []) found.set(`${bp.dir}:${bp.value}`, bp);
      // 2) Cross-origin sheets throw on cssRules; refetch their text through
      // the backend (no CORS there) and parse @media conditions from it.
      const pageUrl = activeUrlRef.current || urlInput || '';
      for (const href of (res?.crossOrigin || []).slice(0, 10)) {
        try {
          const abs = new URL(href, pageUrl || location.href).href;
          const r = await fetch('/api/fetch-text', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: abs }),
          });
          const data = (await r.json()) as { ok: boolean; text: string };
          if (!data.ok || !data.text) continue;
          for (const m of data.text.matchAll(/@media([^{]*)/gi)) {
            const ct = m[1];
            for (const mm of ct.matchAll(/(min|max)-width\s*:\s*([\d.]+)(px|em|rem)/gi)) {
              let v = parseFloat(mm[2]);
              if (mm[3].toLowerCase() !== 'px') v *= 16;
              v = Math.round(v);
              const key = `${mm[1].toLowerCase()}:${v}`;
              if (!found.has(key)) found.set(key, { dir: mm[1].toLowerCase() as 'min' | 'max', value: v });
            }
          }
        } catch {
          // unreachable CDN or network failure — skip, same as before
        }
      }
      const merged = Array.from(found.values()).sort((a, b) => a.value - b.value).slice(0, 40);
      setMediaData((prev) => ({ ...prev, [device.id]: merged }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const mediaOnRef = useRef(mediaOn);
  useEffect(() => {
    mediaOnRef.current = mediaOn;
  }, [mediaOn]);

  // ---- Live Editor (element picker + inline CSS/text edits via /api/device/eval).
  // A picked element gets a unique data-higen-edit marker attribute so later
  // edits survive scrolling; edits are ephemeral by design (gone on reload).
  const editModeRef = useRef(editMode);
  useEffect(() => {
    editModeRef.current = editMode;
    if (!editMode) {
      // leaving edit mode clears any selection
      setSel((cur) => {
        if (cur) {
          void evalOnDevice(cur.deviceId, `document.querySelector('[data-higen-edit="${cur.marker}"]')?.removeAttribute('data-higen-edit')`);
        }
        return null;
      });
      setDtTree(null);
      setDtDecls([]);
      setDtComputed([]);
    }
  }, [editMode, evalOnDevice]);
  const editMarkerSeq = useRef(0);

  const closeEditor = useCallback(() => {
    setSel((cur) => {
      if (cur) {
        void evalOnDevice(cur.deviceId, `document.querySelector('[data-higen-edit="${cur.marker}"]')?.removeAttribute('data-higen-edit')`);
      }
      return null;
    });
  }, [evalOnDevice]);

  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeEditor();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, closeEditor]);

  // ---- DevTools sidebar (Dot 13): DOM tree + per-declaration inline style
  // editing. All reads/writes go through /api/device/eval; source of truth is
  // the element's inline style attribute on the remote page.
  const DT_PROPS = [
    'display', 'position', 'width', 'height', 'margin', 'padding', 'border',
    'font-size', 'font-weight', 'line-height', 'color', 'background-color',
    'background', 'border-radius', 'opacity', 'overflow', 'flex-direction',
    'justify-content', 'align-items', 'gap', 'z-index', 'box-shadow', 'transform',
  ];
  type DtDecl = { prop: string; value: string; on: boolean };
  const parseCssDecls = (css: string): DtDecl[] =>
    css
      .split(/;(?![^(]*\))/)
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map((chunk) => {
        const i = chunk.indexOf(':');
        return i > 0
          ? { prop: chunk.slice(0, i).trim(), value: chunk.slice(i + 1).trim(), on: true }
          : { prop: chunk, value: '', on: false };
      });
  const declsToCss = (decls: DtDecl[]) =>
    decls
      .filter((d) => d.on && d.prop.trim())
      .map((d) => `${d.prop.trim()}: ${d.value.trim()}`)
      .join('; ');

  const fetchDtTree = useCallback(
    async (item: NonNullable<typeof sel>) => {
      const m = JSON.stringify(item.marker);
      const expression =
        `(() => { document.querySelectorAll('[data-higen-node]').forEach((e) => e.removeAttribute('data-higen-node')); ` +
        `const el = document.querySelector('[data-higen-edit=${m}]'); if (!el) return null; ` +
        `const brief = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ` +
        `(typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''); ` +
        `const anc = []; const kids = []; let seq = 0; ` +
        `let cur = el.parentElement; while (cur && cur !== document.documentElement && seq < 12) { const node = 'a' + (++seq); cur.setAttribute('data-higen-node', node); anc.push({ node, tag: brief(cur) }); cur = cur.parentElement; } anc.reverse(); ` +
        `for (const c of el.children) { if (kids.length >= 30) break; const node = 'c' + (++seq); c.setAttribute('data-higen-node', node); kids.push({ node, tag: brief(c) }); } ` +
        `return { anc, children: kids }; })()`;
      const res = (await evalOnDevice(item.deviceId, expression)) as {
        anc: { node: string; tag: string }[];
        children: { node: string; tag: string }[];
      } | null;
      setDtTree(res);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const fetchDtStyles = useCallback(
    async (item: NonNullable<typeof sel>) => {
      const m = JSON.stringify(item.marker);
      const props = JSON.stringify(DT_PROPS);
      const expression =
        `(() => { const el = document.querySelector('[data-higen-edit=${m}]'); if (!el) return null; ` +
        `const cs = getComputedStyle(el); const props = ${props}; ` +
        `return { css: el.getAttribute('style') || '', computed: props.map((p) => [p, cs.getPropertyValue(p)]) }; })()`;
      const res = (await evalOnDevice(item.deviceId, expression)) as {
        css: string;
        computed: [string, string][];
      } | null;
      if (!res) {
        setDtDecls([]);
        setDtComputed([]);
        return;
      }
      setDtDecls(parseCssDecls(res.css));
      setDtComputed(res.computed);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evalOnDevice],
  );

  const pickElement = useCallback(
    async (device: DevicePreset, x: number, y: number) => {
      const marker = `higen-${++editMarkerSeq.current}`;
      const expression =
        `(() => { const el = document.elementFromPoint(${x}, ${y}); if (!el || el === document.documentElement || el === document.body) return null; ` +
        `el.setAttribute('data-higen-edit', '${marker}'); ` +
        `const r = el.getBoundingClientRect(); ` +
        `const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''; ` +
        `const selector = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls; ` +
        `return { marker: '${marker}', selector, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, ` +
        `tag: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls, ` +
        `origCss: el.getAttribute('style') || '', ` +
        `origText: el.children.length === 0 ? el.textContent : null, hasChildren: el.children.length > 0 }; })()`;
      const res = (await evalOnDevice(device.id, expression)) as {
        marker: string;
        selector: string;
        rect: { x: number; y: number; w: number; h: number };
        tag: string;
        origCss: string;
        origText: string | null;
        hasChildren: boolean;
      } | null;
      if (!res) return;
      const item = { deviceId: device.id, ...res };
      setSel(item);
      setEditTextDraft(res.origText ?? '');
      void fetchDtTree(item);
      void fetchDtStyles(item);
    },
    [evalOnDevice, fetchDtTree, fetchDtStyles],
  );

  // Apply the current declaration list to the remote element's inline style.
  // DevTools-style: every toggle/edit/delete/add applies immediately.
  const applyDecls = useCallback(
    async (next: DtDecl[]) => {
      setDtDecls(next);
      if (!sel) return;
      const styleStr = declsToCss(next);
      const expression =
        `(() => { const el = document.querySelector('[data-higen-edit="${sel.marker}"]'); if (!el) return false; ` +
        `el.setAttribute('style', ${JSON.stringify(styleStr)}); return true; })()`;
      const ok = (await evalOnDevice(sel.deviceId, expression)) === true;
      if (ok) nudge(sel.deviceId);
      else showToast(`${sel.tag}: ${t.dtLost}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sel, evalOnDevice, nudge, showToast],
  );

  const applyText = useCallback(async () => {
    if (!sel || sel.origText === null) return;
    const expression =
      `(() => { const el = document.querySelector('[data-higen-edit="${sel.marker}"]'); if (!el) return false; ` +
      `el.textContent = ${JSON.stringify(editTextDraft)}; return true; })()`;
    const ok = (await evalOnDevice(sel.deviceId, expression)) === true;
    if (ok) nudge(sel.deviceId);
  }, [sel, editTextDraft, evalOnDevice, nudge]);

  const resetEdits = useCallback(async () => {
    if (!sel) return;
    const expression =
      `(() => { const el = document.querySelector('[data-higen-edit="${sel.marker}"]'); if (!el) return false; ` +
      `el.setAttribute('style', ${JSON.stringify(sel.origCss)}); ` +
      (sel.origText !== null ? `el.textContent = ${JSON.stringify(sel.origText)}; ` : '') +
      `return true; })()`;
    const ok = (await evalOnDevice(sel.deviceId, expression)) === true;
    if (ok) {
      setEditTextDraft(sel.origText ?? '');
      setDtDecls(parseCssDecls(sel.origCss));
      nudge(sel.deviceId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, evalOnDevice, nudge]);

  // Click a node in the Elements tree: move the edit marker onto that node and
  // make it the new selection.
  const selectNode = useCallback(
    async (nodeId: string) => {
      if (!sel) return;
      const marker = `higen-${++editMarkerSeq.current}`;
      const expression =
        `(() => { const el = document.querySelector('[data-higen-node="${nodeId}"]'); if (!el) return null; ` +
        `el.removeAttribute('data-higen-node'); el.setAttribute('data-higen-edit', '${marker}'); ` +
        `const r = el.getBoundingClientRect(); ` +
        `const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''; ` +
        `const selector = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls; ` +
        `return { marker: '${marker}', selector, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, ` +
        `tag: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls, ` +
        `origCss: el.getAttribute('style') || '', ` +
        `origText: el.children.length === 0 ? el.textContent : null, hasChildren: el.children.length > 0 }; })()`;
      const res = (await evalOnDevice(sel.deviceId, expression)) as Omit<EditSel, 'deviceId'> | null;
      if (!res) return;
      const item: EditSel = { deviceId: sel.deviceId, ...res };
      setSel(item);
      setEditTextDraft(res.origText ?? '');
      void fetchDtTree(item);
      void fetchDtStyles(item);
    },
    [sel, evalOnDevice, fetchDtTree, fetchDtStyles],
  );

  const copyCss = useCallback(() => {
    if (!sel) return;
    const css = `${sel.selector} {\n${dtDecls
      .filter((d) => d.on && d.prop.trim())
      .map((d) => `  ${d.prop.trim()}: ${d.value.trim()};`)
      .join('\n')}\n}`;
    void navigator.clipboard.writeText(css);
    showToast(t.dtCopied);
  }, [sel, dtDecls, showToast, t]);

  // Cross-device style application: the selector captured at pick time
  // (tag#id.class) is matched on every other device and the same inline CSS is
  // set on the first match. Best-effort — layouts differ, ids may not exist.
  const applyStyleToAll = useCallback(async () => {
    if (!sel) return;
    const sel2 = JSON.stringify(sel.selector);
    const css2 = JSON.stringify(declsToCss(dtDecls));
    let applied = 0;
    for (const d of devicesRef.current) {
      if (d.id === sel.deviceId) continue;
      const expression =
        `(() => { const el = document.querySelector(${sel2}); if (!el) return false; el.setAttribute('style', ${css2}); return true; })()`;
      if ((await evalOnDevice(d.id, expression)) === true) {
        applied++;
        nudge(d.id);
      }
    }
    showToast(`${t.editApplyAll}: ${applied}/${devicesRef.current.length - 1}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, dtDecls, evalOnDevice, nudge, showToast, t]);

  const connect = useCallback(
    (device: DevicePreset, url: string) => {
      socketsRef.current[device.id]?.close();
      const oldTmr = errorTimersRef.current[device.id];
      if (oldTmr) clearTimeout(oldTmr);
      errorTimersRef.current[device.id] = null;
      const oldRetry = retryTimersRef.current[device.id];
      if (oldRetry) clearTimeout(oldRetry);
      retryTimersRef.current[device.id] = null;
      patchState(device.id, { error: null, connecting: false });
      const wsUrl =
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?` +
        new URLSearchParams({
          sessionId: sessionId.current,
          deviceId: device.id,
          width: String(device.width),
          height: String(device.height),
          dpr: String(device.dpr),
          family: device.family,
          mobile: device.type === 'mobile' || device.type === 'tablet' ? '1' : '0',
          type: device.type,
          kb: String(device.keyboardHeight),
          browser: browserRef.current[device.id] || 'chromium',
        });
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      socketsRef.current[device.id] = ws;
      let opened = false;
      const requestOpen = () => {
        if (opened || !url || ws.readyState !== WebSocket.OPEN) return;
        opened = true;
        if (visibilityRef.current[device.id] === false) {
          ws.send(JSON.stringify({ type: 'visibility', visible: false }));
        }
        // Re-apply per-device emulation prefs after a reconnect.
        const prefs = statesRef.current[device.id] || initialDeviceState;
        if (prefs.rotated) ws.send(JSON.stringify({ type: 'rotate', rotated: true }));
        if (prefs.colorScheme !== 'auto') {
          ws.send(JSON.stringify({ type: 'colorScheme', scheme: prefs.colorScheme }));
        }
        ws.send(JSON.stringify({ type: 'open', url }));
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') {
          perfPush(device.id, 'arr');
          const buf = ev.data as ArrayBuffer;
          if (workerRef.current) {
            workerRef.current.postMessage({ type: 'frame', deviceId: device.id, buffer: buf }, [buf]);
          } else {
            void paintFrameFallback(device.id, buf);
          }
          // Streaming flags change rarely — patching state on every frame would
          // re-render the whole panel tree at the frame rate and jank the UI
          // exactly when the keyboard transition needs the main thread.
          const st = statesRef.current[device.id] || initialDeviceState;
          if (!st.streaming || st.loading || st.paused || st.error || st.connecting) {
            const tmr = errorTimersRef.current[device.id];
            if (tmr) {
              clearTimeout(tmr);
              errorTimersRef.current[device.id] = null;
            }
            patchState(device.id, { streaming: true, loading: false, paused: false, error: null, connecting: false });
            navRetriesRef.current[device.id] = 0;
          }
          return;
        }
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'ready') {
          // A freshly created server device gets a fresh quiet-retry budget.
          navRetriesRef.current[device.id] = 0;
          requestOpen();
        } else if (msg.type === 'meta') {
          const loading = msg.loading === true;
          const paused = msg.paused === true;
          // While a quiet navigation retry is in flight the server still
          // reports loading:false (its goto failed) — keep the spinner up so
          // the panel never flashes a stale frame between retries.
          patchState(device.id, {
            loading: loading || (navRetriesRef.current[device.id] || 0) > 0,
            paused,
            title: String(msg.title || ''),
          });
          if (loading) setSel(null);
          if (!loading && mediaOnRef.current) fetchMedia(device);
        } else if (msg.type === 'keyboard') {
          // Server-owned state (probe-driven): apply locally, never echo back —
          // an echo made the server resize after the probe, in a round trip that
          // lagged the page and fought the user's KB On/Off button.
          patchState(device.id, {
            keyboardOpen: msg.open === true,
            inputType: String(msg.inputType || 'text'),
            enterKeyHint: String(msg.enterKeyHint || 'enter'),
          });
        } else if (msg.type === 'warning') {
          showToast(`${device.name}: ${String(msg.message)}`);
        } else if (msg.type === 'error') {
          // Transient server-side navigation failures ("page.goto: Target
          // page, context or browser has been closed" after an eviction or a
          // mid-navigation disconnect) must not surface as the red error
          // overlay. Keep the loading spinner and quietly rebuild the device
          // a bounded number of times; real frames arriving reset the counter.
          // A hard backend failure still surfaces through the ws.onerror 25s
          // path below.
          patchState(device.id, { error: null, loading: true });
          const tries = (navRetriesRef.current[device.id] || 0) + 1;
          navRetriesRef.current[device.id] = tries;
          const url = activeUrlRef.current;
          if (url && tries <= 3 && !retryTimersRef.current[device.id]) {
            retryTimersRef.current[device.id] = setTimeout(() => {
              retryTimersRef.current[device.id] = null;
              if (socketsRef.current[device.id] === ws) {
                cleanupDeviceClient(device.id);
                connect(device, url);
              }
            }, 1000);
          }
        }
      };
      ws.onclose = () => patchState(device.id, { streaming: false });
      ws.onerror = () => {
        if (socketsRef.current[device.id] !== ws) return;
        // Never show a hard error while the socket may still recover: show the
        // loading spinner, retry every 1.5s, and only report failure after 25s.
        patchState(device.id, { error: null, connecting: true });
        const startedAt = (retryStartRef.current[device.id] ??= Date.now());
        if (!errorTimersRef.current[device.id]) {
          const remaining = Math.max(0, 25000 - (Date.now() - startedAt));
          errorTimersRef.current[device.id] = setTimeout(() => {
            errorTimersRef.current[device.id] = null;
            retryStartRef.current[device.id] = null;
            const st = statesRef.current[device.id] || initialDeviceState;
            if (!st.streaming) {
              patchState(device.id, { connecting: false, error: t.backendError });
            }
          }, remaining);
        }
        if (Date.now() - startedAt < 25000 && !retryTimersRef.current[device.id]) {
          retryTimersRef.current[device.id] = setTimeout(() => {
            retryTimersRef.current[device.id] = null;
            if (socketsRef.current[device.id] === ws) {
              connect(device, url);
            }
          }, 1500);
        }
      };
    },
    [paintFrameFallback, patchState, showToast, fetchMedia, t],
  );

  const loadAll = useCallback(
    async (rawInput?: string) => {
      let target: string;
      try {
        target = normalizeUrl(rawInput ?? urlInput);
      } catch (err) {
        showToast(`${t.invalidUrl}${(err as Error).message}`);
        return;
      }
      setUrlInput(target);
      localStorage.setItem('higen-url', target);
      setUrlHistory((prev) => {
        const next = [target, ...prev.filter((u) => u !== target)].slice(0, 8);
        localStorage.setItem('higen-url-history', JSON.stringify(next));
        return next;
      });
      setActiveUrl(target);
      setStates(Object.fromEntries(devices.map((d) => [d.id, initialDeviceState])));
      clearAuditFor(devices.map((d) => d.id));
      for (const device of devices) connect(device, target);
    },
    [clearAuditFor, connect, devices, showToast, t, urlInput],
  );

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setLimit(d.maxDevices || 6))
      .catch(() => { });
  }, []);

  const didAutoLoadRef = useRef(false);
  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!activeUrl) return;
    for (const device of devices) {
      if (!socketsRef.current[device.id]) {
        connect(device, activeUrl);
      }
    }
  }, [devices, activeUrl, connect]);

  useEffect(
    () => () => {
      for (const [id, ws] of Object.entries(socketsRef.current)) {
        ws?.close();
        fetch(`/api/device?sessionId=${sessionId.current}&deviceId=${id}`, { method: 'DELETE' }).catch(() => { });
      }
    },
    [],
  );

  const cleanupDeviceClient = (id: string) => {
    const tmr = errorTimersRef.current[id];
    if (tmr) clearTimeout(tmr);
    errorTimersRef.current[id] = null;
    const retryTmr = retryTimersRef.current[id];
    if (retryTmr) clearTimeout(retryTmr);
    retryTimersRef.current[id] = null;
    retryStartRef.current[id] = null;
    socketsRef.current[id]?.close();
    delete socketsRef.current[id];
    delete rendererRefs.current[id];
    workerRef.current?.postMessage({ type: 'drop', deviceId: id });
    fetch(`/api/device?sessionId=${sessionId.current}&deviceId=${id}`, { method: 'DELETE' }).catch(() => { });
  };

  const toggleDevice = (device: DevicePreset) => {
    setDevices((prev) => {
      const exists = prev.some((d) => d.id === device.id);
      if (exists) {
        cleanupDeviceClient(device.id);
        return prev.filter((d) => d.id !== device.id);
      }
      if (prev.length >= limit) {
        showToast(t.deviceLimit.replace('{limit}', String(limit)));
        return prev;
      }
      const next = [...prev, device];
      return next;
    });
  };

  const removeDevice = (id: string) => {
    cleanupDeviceClient(id);
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const [customDraft, setCustomDraft] = useState({
    name: '',
    width: 390,
    height: 844,
    dpr: 3,
    type: 'mobile' as 'mobile' | 'tablet' | 'desktop',
  });

  const addCustomDevice = () => {
    const device = makeCustomDevice(customDraft);
    setCustomDevices((prev) => [...prev, device]);
    toggleDevice(device);
    setShowCustomForm(false);
    setCustomDraft((d) => ({ ...d, name: '' }));
  };

  const removeCustomDevice = (id: string) => {
    if (devices.some((d) => d.id === id)) cleanupDeviceClient(id);
    setDevices((prev) => prev.filter((d) => d.id !== id));
    setCustomDevices((prev) => prev.filter((d) => d.id !== id));
  };

  // Persist the current workspace to .higen.json (next to package.json) so the
  // whole team can commit and reuse it.
  const saveWorkspace = () => {
    fetch('/api/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: activeUrl || urlInput,
        devices: devices.map((d) => d.id),
        customDevices,
        layout,
        theme,
      }),
    })
      .then((r) => (r.ok ? showToast(t.saved) : showToast(t.couldNotSave)))
      .catch(() => showToast(t.couldNotSave));
  };

  const getViewportHeight = (device: DevicePreset) => {
    const eff = effDevice(device);
    const st = states[device.id] || initialDeviceState;
    const base =
      st.keyboardOpen && device.keyboardHeight > 0 ? Math.max(200, eff.height - device.keyboardHeight) : eff.height;
    // Windowed desktop: the page cannot use the browser chrome's space.
    // Must mirror the server's viewportSize() exactly — input mapping relies on it.
    if (device.type === 'desktop' && !fsDevices[device.id]) return Math.max(300, base - WINDOW_CHROME_H);
    return base;
  };

  const toViewport = (device: DevicePreset, canvas: HTMLCanvasElement, ev: { clientX: number; clientY: number }) => {
    const eff = effDevice(device);
    const rect = canvas.getBoundingClientRect();
    const vh = getViewportHeight(device);
    const x = ((ev.clientX - rect.left) / rect.width) * eff.width;
    const y = ((ev.clientY - rect.top) / rect.height) * vh;
    return {
      x: Math.max(0, Math.min(eff.width, Math.round(x))),
      y: Math.max(0, Math.min(vh, Math.round(y))),
    };
  };

  // Latest mapping for native (non-React) listeners registered once at mount —
  // a stale copy would mis-map coordinates after rotate or keyboard toggles.
  const toViewportRef = useRef(toViewport);
  toViewportRef.current = toViewport;

  // Mirror an interaction to every other device. Coordinates are relative
  // positions: a point at (30%, 20%) of the source viewport maps to the same
  // relative point on each target's own effective viewport (rotation, keyboard
  // shrink and fullscreen desktop chrome included). The server turns down/up
  // pairs into real touchscreen taps on touch devices. Plain per-render
  // closure so viewport state (keyboard, fullscreen) is never stale.
  const syncDevicesRef = useRef(syncDevices);
  syncDevicesRef.current = syncDevices;

  // Describe the clickable element at (x, y) on the source device so targets
  // can find their equivalent. Walks up to the nearest interactive ancestor.
  const describeClickTarget = async (deviceId: string, x: number, y: number) => {
    const expr = `(() => {
      const el = document.elementFromPoint(${x}, ${y});
      if (!el) return null;
      const interactive = ['input', 'textarea', 'button', 'a', 'select', 'label'];
      let t = el;
      while (t && t !== document.body && !interactive.includes(t.tagName.toLowerCase())) t = t.parentElement;
      const target = t && t !== document.body ? t : el;
      const r = target.getBoundingClientRect();
      return {
        tag: target.tagName.toLowerCase(),
        id: target.id || '',
        name: target.getAttribute('name') || '',
        placeholder: target.getAttribute('placeholder') || '',
        aria: target.getAttribute('aria-label') || '',
        type: target.getAttribute('type') || '',
        text: (target.textContent || '').trim().slice(0, 60),
      };
    })()`;
    return evalOnDevice(deviceId, expr) as Promise<{ tag: string; id: string; name: string; placeholder: string; aria: string; type: string; text: string } | null>;
  };

  // Locate the equivalent element on a target device, scroll it into view and
  // return its center in that device's viewport coordinates (null = not found).
  // Google (and similar sites) render the same control as <textarea> on phones
  // and <input> on tablets, so tag-locked selectors miss and the proportional
  // fallback clicks a suggestion instead. Candidates are tried in order and
  // each must pass a same-kind check plus an overlay check (elementFromPoint
  // at its center must hit it or its descendant), so a suggestion popup can
  // never steal the click.
  const locateClickTarget = async (deviceId: string, desc: NonNullable<Awaited<ReturnType<typeof describeClickTarget>>>) => {
    const j = JSON.stringify(desc).replace(/\\\\/g, '\\\\').replace(/'/g, "\\'");
    const expr = `(() => {
      const d = JSON.parse('${j}');
      const inputLike = (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
      const sameKind = (el) => {
        if (d.tag === 'input' || d.tag === 'textarea') return inputLike(el);
        if (d.tag === 'button') return el.tagName === 'BUTTON' || el.getAttribute('role') === 'button';
        if (d.tag === 'a') return el.tagName === 'A' || el.getAttribute('role') === 'link';
        return true;
      };
      const esc = (s) => String(s).replace(/"/g, '\\"');
      const sels = [];
      if (d.id) sels.push('#' + CSS.escape(d.id));
      if (d.name) {
        sels.push(d.tag + '[name="' + esc(d.name) + '"]');
        if (d.tag === 'input' || d.tag === 'textarea') sels.push('input[name="' + esc(d.name) + '"], textarea[name="' + esc(d.name) + '"]');
        sels.push('[name="' + esc(d.name) + '"]');
      }
      if (d.placeholder) {
        sels.push(d.tag + '[placeholder="' + esc(d.placeholder) + '"]');
        sels.push('[placeholder="' + esc(d.placeholder) + '"]');
      }
      if (d.aria) {
        sels.push(d.tag + '[aria-label="' + esc(d.aria) + '"]');
        sels.push('[aria-label="' + esc(d.aria) + '"]');
      }
      const usable = (el) => {
        if (!el || !sameKind(el)) return null;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return null;
        return r;
      };
      let best = null;
      for (const s of sels) {
        for (const el of document.querySelectorAll(s)) {
          const r = usable(el);
          if (!r) continue;
          const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          if (hit && (hit === el || el.contains(hit))) { best = { cx: Math.round(cx), cy: Math.round(cy) }; break; }
        }
        if (best) break;
      }
      if (!best && d.text && (d.tag === 'button' || d.tag === 'a')) {
        for (const n of document.querySelectorAll(d.tag)) {
          if ((n.textContent || '').trim().slice(0, 60) !== d.text) continue;
          const r = usable(n);
          if (!r) continue;
          const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          if (hit && (hit === n || n.contains(hit))) { best = { cx: Math.round(cx), cy: Math.round(cy) }; break; }
        }
      }
      if (!best) return null;
      const el = document.elementFromPoint(best.cx, best.cy);
      if (el) el.scrollIntoView({ block: 'center' });
      return best;
    })()`;
    return evalOnDevice(deviceId, expr) as Promise<{ cx: number; cy: number } | null>;
  };

  const mirrorClickToAll = async (device: DevicePreset, x: number, y: number) => {
    const desc = await describeClickTarget(device.id, x, y);
    for (const d of devicesRef.current) {
      if (d.id === device.id) continue;
      let point: { x: number; y: number } | null = null;
      if (desc) {
        const found = await locateClickTarget(d.id, desc);
        if (found) point = { x: found.cx, y: found.cy };
      }
      if (!point) {
        // Proportional fallback: same relative position as the source click.
        const srcEff = effDevice(device);
        const srcVh = Math.max(1, getViewportHeight(device));
        const dEff = effDevice(d);
        const dVh = Math.max(1, getViewportHeight(d));
        point = {
          x: Math.max(0, Math.min(dEff.width, Math.round((x / srcEff.width) * dEff.width))),
          y: Math.max(0, Math.min(dVh, Math.round((y / srcVh) * dVh))),
        };
      }
      sendEvent(d.id, { kind: 'down', x: point.x, y: point.y, button: 'left' });
      sendEvent(d.id, { kind: 'up', x: point.x, y: point.y, button: 'left' });
    }
  };
  const mirrorToAll = (sourceId: string, kind: 'wheel' | 'tap' | 'type' | 'key', payload: Record<string, unknown>, srcPoint?: { x: number; y: number }) => {
    if (!syncDevicesRef.current) return;
    const src = devicesRef.current.find((d) => d.id === sourceId);
    if (!src) return;
    const srcEff = effDevice(src);
    const srcVh = Math.max(1, getViewportHeight(src));
    for (const d of devicesRef.current) {
      if (d.id === sourceId) continue;
      const dEff = effDevice(d);
      const dVh = Math.max(1, getViewportHeight(d));
      if (kind === 'wheel' && srcPoint) {
        sendEvent(d.id, {
          kind: 'wheel',
          x: Math.max(0, Math.min(dEff.width, Math.round((srcPoint.x / srcEff.width) * dEff.width))),
          y: Math.max(0, Math.min(dVh, Math.round((srcPoint.y / srcVh) * dVh))),
          dx: Number(payload.dx || 0),
          dy: Number(payload.dy || 0),
        });
      } else if (kind === 'tap' && srcPoint) {
        const nx = Math.max(0, Math.min(dEff.width, Math.round((srcPoint.x / srcEff.width) * dEff.width)));
        const ny = Math.max(0, Math.min(dVh, Math.round((srcPoint.y / srcVh) * dVh)));
        sendEvent(d.id, { kind: 'down', x: nx, y: ny, button: 'left' });
        sendEvent(d.id, { kind: 'up', x: nx, y: ny, button: 'left' });
      } else {
        sendEvent(d.id, { kind, ...payload });
      }
    }
  };

  const handlePointer = (device: DevicePreset, kind: 'mouse' | 'down' | 'up') => (ev: React.MouseEvent) => {
    const canvas = canvasRefs.current[device.id];
    if (!canvas) return;
    ev.preventDefault();
    // Live edit mode captures hover/clicks: hover highlights, click selects.
    // Wheel still scrolls the page normally.
    if (editModeRef.current) {
      const { x, y } = toViewport(device, canvas, ev);
      if (kind === 'mouse') {
        void probeMeasure(device, x, y);
      } else if (kind === 'down') {
        void pickElement(device, x, y);
      }
      return;
    }
    if (kind === 'down') canvas.focus();
    const { x, y } = toViewport(device, canvas, ev);
    const button = ev.button === 2 ? 'right' : ev.button === 1 ? 'middle' : 'left';
    // buttons keeps drag-selection alive across mousemove (button held),
    // clickCount (React .detail) enables native double-click word selection.
    sendEvent(device.id, {
      kind,
      x,
      y,
      button,
      buttons: ev.buttons,
      ...(kind !== 'mouse' ? { clickCount: Math.max(1, ev.detail || 1) } : {}),
    });
    if (measureOn && kind === 'mouse') {
      void probeMeasure(device, x, y);
    }
    // Mirror left clicks: find the SAME element on each target (by id, name,
    // placeholder, aria-label or text) and click its real center, so a click
    // on Google's search box focuses Google's search box on every device —
    // proportional positioning would miss on differently-sized layouts.
    // Fallback: proportional position when the element can't be found.
    if (kind === 'up' && button === 'left' && syncDevicesRef.current) {
      void mirrorClickToAll(device, x, y);
    }
  };

  const setCanvasRef = useCallback(
    (deviceId: string) => (el: HTMLCanvasElement | null) => {
      canvasRefs.current[deviceId] = el;
      if (!el) delete rendererRefs.current[deviceId];
    },
    [],
  );

  const setFrameRef = useCallback(
    (deviceId: string) => (el: HTMLDivElement | null) => {
      frameRefs.current[deviceId] = el;
    },
    [],
  );

  const setScalerRef = useCallback(
    (deviceId: string) => (el: HTMLDivElement | null) => {
      scalerRefs.current[deviceId] = el;
    },
    [],
  );

  // transform: scale does not shrink the layout box, so the outer frame needs an
  // explicit height = label height (unscaled, outside the scaler) + unscaled
  // content height x zoom. The observer reports both whenever content changes
  // (keyboard toggle, rotate, label title wrap).
  useEffect(() => {
    const measure = () => {
      setFrameHeights((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const el of Object.values(scalerRefs.current)) {
          if (!el) continue;
          const id = el.dataset.deviceId;
          if (id && next[id] !== el.offsetHeight) {
            next[id] = el.offsetHeight;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setLabelHeights((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const el of Object.values(scalerRefs.current)) {
          // The scaler sits inside device-viewport > frame-sizer, so climb to
          // the frame instead of assuming the immediate parent is the frame.
          const frame = el?.closest('.device-frame') as HTMLElement | null;
          if (!frame) continue;
          const id = frame.dataset.deviceId;
          const label = frame.querySelector('.device-label') as HTMLElement | null;
          const h = label ? label.offsetHeight + parseFloat(getComputedStyle(label).marginBottom || '0') : 0;
          if (id && next[id] !== h) {
            next[id] = h;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };
    const ro = new ResizeObserver(measure);
    for (const el of Object.values(scalerRefs.current)) if (el) {
      ro.observe(el);
      // The label is unscaled and rewraps whenever the frame's visual width
      // changes (zoom, fit scale, layout mode) — the scaler's layout box
      // never does (transform), so the label needs its own observer.
      const label = el.closest('.device-frame')?.querySelector('.device-label');
      if (label) ro.observe(label);
    }
    return () => ro.disconnect();
  }, [devices]);

  // Track the preview area width so Grid can divide it into equal columns and
  // Wrap/Grid can scale oversized devices down instead of letting them overlap.
  useEffect(() => {
    const area = previewAreaRef.current;
    if (!area || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setAreaW(area.clientWidth));
    ro.observe(area);
    setAreaW(area.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Per-device fit scale: in Grid every column is (areaContentW - gaps) / cols
  // wide; in Wrap the budget is the full content width. Row scrolls instead.
  const fitScaleFor = (width: number): number => {
    if (layout === 'row' || areaW <= 0) return 1;
    const gap = 20;
    const contentW = areaW - 40;
    if (contentW <= 0) return 1;
    const avail =
      layout === 'grid'
        ? Math.max(1, Math.floor((contentW + gap) / (340 + gap))) // same track math as the CSS grid
        : 1;
    const colW = (contentW - gap * (avail - 1)) / avail;
    return Math.min(1, colW / width);
  };

  const handleWheel = (device: DevicePreset) => (ev: React.WheelEvent) => {
    // Pinch (ctrl+wheel) is per-device zoom, handled by the native listener.
    if (ev.ctrlKey || ev.metaKey) return;
    // Zoomed in (or fullscreen cover scale): plain wheel pans the crop; the
    // capture listener above forwards it to the remote page once the crop
    // reaches its edge. Only skip here when there is a real crop — see the
    // note in the wheel listener about overflow being a broken zoom proxy.
    if ((deviceZoomRef.current[device.id] || 1) > 1) return;
    if (fsDevices[device.id]) return;
    const canvas = canvasRefs.current[device.id];
    if (!canvas) return;
    const { x, y } = toViewport(device, canvas, ev);
    sendEvent(device.id, { kind: 'wheel', x, y, dx: ev.deltaX, dy: ev.deltaY });
    if (syncDevicesRef.current) {
      mirrorToAll(device.id, 'wheel', { dx: ev.deltaX, dy: ev.deltaY }, { x, y });
    }
  };

  const keyToPlaywright = (ev: React.KeyboardEvent): string | null => {
    if (ev.key.length === 1) return ev.key;
    const map: Record<string, string> = {
      Enter: 'Enter',
      Backspace: 'Backspace',
      Tab: 'Tab',
      Escape: 'Escape',
      ArrowUp: 'ArrowUp',
      ArrowDown: 'ArrowDown',
      ArrowLeft: 'ArrowLeft',
      ArrowRight: 'ArrowRight',
      Delete: 'Delete',
      Home: 'Home',
      End: 'End',
      PageUp: 'PageUp',
      PageDown: 'PageDown',
    };
    return map[ev.key] || null;
  };

  const handleKey = (device: DevicePreset) => (ev: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.nativeEvent.isComposing) return;
    const key = keyToPlaywright(ev);
    if (!key) return;
    ev.preventDefault();
    if (key.length === 1 && key.charCodeAt(0) > 0x7f) {
      // Non-ASCII characters (Vietnamese, German umlauts, CJK, ...) cannot go
      // through keyboard.press — insertText handles any Unicode.
      sendEvent(device.id, { kind: 'type', text: key });
      mirrorToAll(device.id, 'type', { text: key });
      return;
    }
    sendEvent(device.id, { kind: 'key', action: 'press', key });
    mirrorToAll(device.id, 'key', { action: 'press', key });
  };

  const nudgeDeviceZoom = (id: string, step: number) => {
    setDeviceZoom((prev) => {
      const next = Math.min(3, Math.max(0.25, Math.round(((prev[id] || 1) + step) * 100) / 100));
      return { ...prev, [id]: next };
    });
  };

  const resetDeviceZoom = (id: string) => {
    setDeviceZoom((prev) => {
      if (!prev[id] || prev[id] === 1) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const toggleDeviceFs = (id: string) => {
    const on = !fsDevices[id];
    setFsDevices((prev) => {
      const next = { ...prev };
      if (on) next[id] = true;
      else delete next[id];
      return next;
    });
    // The server owns the real viewport: windowed (screen - chrome) ↔ full screen.
    sendControl(id, { type: 'fullscreen', on });
  };

  const fitZoom = () => {
    const area = previewAreaRef.current;
    if (!area) return;
    // Frame widths + bezel/label allowance, scaled so every panel fits in one row.
    const total = devicesRef.current.reduce((sum, d) => sum + effDevice(d).width + 40, 0);
    if (total <= 0) return;
    const scale = Math.min(1.6, (area.clientWidth - 60) / total);
    setZoom(Math.max(0.2, Math.round(scale * 100) / 100));
  };

  const kbCommon: KbLang | 'mixed' =
    devices.length === 0 ? 'en' : devices.every((d) => deviceKbLang(d.id) === deviceKbLang(devices[0].id))
      ? deviceKbLang(devices[0].id)
      : 'mixed';

  const navAction = (action: 'back' | 'forward' | 'reload') => {
    sendToAll({ kind: action });
    clearAuditFor(devices.map((d) => d.id));
    setStates((prev) => {
      const next = { ...prev };
      for (const d of devices) next[d.id] = { ...(next[d.id] || initialDeviceState), loading: true };
      return next;
    });
  };

  return (
    <div className="app-shell windowed">
      {!toolbarHidden ? (
        <div className="toolbar">
          <button type="button" className="btn-back" onClick={onBack}>
            <IconChevronsLeft />
            <span>{t.back}</span>
          </button>
          <div className="nav-group">
            <button type="button" onClick={() => navAction('back')} data-tip="Back">
              <IconChevronLeft />
            </button>
            <button type="button" onClick={() => navAction('forward')} data-tip="Forward">
              <IconChevronRight />
            </button>
            <button type="button" onClick={() => navAction('reload')} data-tip="Reload all">
              <IconReload />
            </button>
          </div>
          <input
            className="url-input"
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            aria-label={t.urlAria}
            placeholder="http://localhost:3000"
            onKeyDown={(e) => e.key === 'Enter' && loadAll()}
            list="url-suggestions"
          />
          <datalist id="url-suggestions">
            {['http://localhost:3000', 'http://localhost:5173', 'http://localhost:8080']
              .filter((u) => !urlHistory.includes(u))
              .concat(urlHistory)
              .map((u) => (
                <option key={u} value={u} />
              ))}
          </datalist>
          <button type="button" className="btn-load" onClick={() => loadAll()}>
            {t.loadAll}
          </button>

          <div className="device-menu-wrap" ref={deviceMenuRef}>
            <button
              type="button"
              className={`icon-btn toggle${devicesOpen ? ' on' : ''}`}
              onClick={() => setDevicesOpen((v) => !v)}
              data-tip="Select devices"
            >
              <IconDevices />
              <span>{t.devices} ({devices.length}/{limit})</span>
            </button>
            {devicesOpen && (
              <div className="device-popover">
                {DEVICE_GROUPS.map((group) => (
                  <div key={group.label} className="device-group">
                    <span className="device-group-label">{group.label}</span>
                    <div className="device-group-items">
                      {DEVICE_PRESETS.filter((d) => group.family.includes(d.family)).map((device) => {
                        const isActive = devices.some((d) => d.id === device.id);
                        return (
                          <button
                            key={device.id}
                            type="button"
                            className={`device-btn${isActive ? ' active' : ''}`}
                            onClick={() => toggleDevice(device)}
                          >
                            {device.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {customDevices.length > 0 && (
                  <div className="device-group">
                    <span className="device-group-label">{t.custom}</span>
                    <div className="device-group-items">
                      {customDevices.map((device) => {
                        const isActive = devices.some((d) => d.id === device.id);
                        return (
                          <span key={device.id} className="device-btn-wrap">
                            <button
                              type="button"
                              className={`device-btn${isActive ? ' active' : ''}`}
                              onClick={() => toggleDevice(device)}
                            >
                              {device.name}
                            </button>
                            <button
                              type="button"
                              className="device-btn-remove"
                              data-tip={t.deleteCustom}
                              aria-label={`${t.deleteCustom} ${device.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                removeCustomDevice(device.id);
                              }}
                            >
                              ×
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="device-group">
                  <span className="device-group-label">{t.customDevice}</span>
                  {showCustomForm ? (
                    <div className="custom-device-form">
                      <input
                        type="text"
                        placeholder={t.name}
                        value={customDraft.name}
                        onChange={(e) => setCustomDraft({ ...customDraft, name: e.target.value })}
                      />
                      <div className="custom-device-grid">
                        <label>
                          W
                          <input
                            type="number"
                            min={200}
                            max={2560}
                            value={customDraft.width}
                            onChange={(e) => setCustomDraft({ ...customDraft, width: Number(e.target.value) })}
                          />
                        </label>
                        <label>
                          H
                          <input
                            type="number"
                            min={200}
                            max={2560}
                            value={customDraft.height}
                            onChange={(e) => setCustomDraft({ ...customDraft, height: Number(e.target.value) })}
                          />
                        </label>
                        <label>
                          DPR
                          <input
                            type="number"
                            min={1}
                            max={4}
                            step={0.5}
                            value={customDraft.dpr}
                            onChange={(e) => setCustomDraft({ ...customDraft, dpr: Number(e.target.value) })}
                          />
                        </label>
                      </div>
                      <div className="custom-device-grid">
                        <select
                          value={customDraft.type}
                          onChange={(e) =>
                            setCustomDraft({ ...customDraft, type: e.target.value as typeof customDraft.type })
                          }
                        >
                          <option value="mobile">{t.mobile}</option>
                          <option value="tablet">{t.tablet}</option>
                          <option value="desktop">{t.desktop}</option>
                        </select>
                      </div>
                      <div className="custom-device-actions">
                        <button type="button" className="btn-load" onClick={addCustomDevice}>
                          {t.add}
                        </button>
                        <button type="button" onClick={() => setShowCustomForm(false)}>
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="device-btn custom-device-add" onClick={() => setShowCustomForm(true)}>
                      <IconPlus size={12} />
                      <span>{t.addDevice}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="lang-menu" ref={langMenuRef}>
            <button
              type="button"
              className="lang-btn toolbar-lang"
              aria-haspopup="listbox"
              onClick={() => setKbdMenuOpen((v) => !v)}
              data-tip="Keyboard language (applies to all devices)"
            >
              <IconKeyboard aria-hidden="true" className="kb-icon" />
              <span className="lang-code">
                {kbCommon === 'mixed' ? t.kbdMixed : kbCommon.toUpperCase()}
              </span>
            </button>
            {kbdMenuOpen && (
              <div className="lang-dropdown" role="listbox">
                {(['en', 'vi', 'de', 'zh'] as KbLang[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    role="option"
                    aria-selected={kbCommon === code}
                    className={kbCommon === code ? 'active' : ''}
                    onClick={() => {
                      setAllKbLang(code);
                      setKbdMenuOpen(false);
                    }}
                  >
                    <span aria-hidden="true">{KB_LANG_META[code].flag}</span> {KB_LANG_META[code].label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lang-menu" ref={langMenuRef}>
            <button
              type="button"
              className={`lang-btn toolbar-lang${langOpen ? ' open' : ''}`}
              aria-haspopup="listbox"
              aria-expanded={langOpen}
              onClick={() => setLangOpen((v) => !v)}
              data-tip="Language"
            >
              <span aria-hidden="true">{LANGS.find((l) => l.code === lang)!.flag}</span>
              <span className="lang-code">{lang.toUpperCase()}</span>
            </button>
            {langOpen && (
              <div className="lang-dropdown" role="listbox">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    role="option"
                    aria-selected={l.code === lang}
                    className={l.code === lang ? 'active' : ''}
                    onClick={() => {
                      setLang(l.code);
                      setLangOpen(false);
                    }}
                  >
                    <span aria-hidden="true">{l.flag}</span> {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={saveWorkspace}
            data-tip="Save workspace (devices, custom devices, URL) to .higen.json"
          >
            <IconSave />
          </button>

          <button
            type="button"
            className={`icon-btn toggle${measureOn ? ' on' : ''}`}
            onClick={() => setMeasureOn((v) => !v)}
            data-tip={t.measure}
          >
            <IconRuler />
          </button>
          <button
            type="button"
            className={`icon-btn toggle${mediaOn ? ' on' : ''}`}
            onClick={() => {
              const next = !mediaOn;
              setMediaOn(next);
              if (next) for (const d of devicesRef.current) void fetchMedia(d);
            }}
            data-tip={t.mediaBar}
          >
            <IconMedia />
          </button>
          <button
            type="button"
            className={`icon-btn toggle${editMode ? ' on' : ''}`}
            onClick={() => setEditMode((v) => !v)}
            data-tip={t.liveEdit}
          >
            <IconEdit />
          </button>
          <button
            type="button"
            className={`icon-btn toggle${auditOn ? ' on' : ''}`}
            onClick={() => {
              const next = !auditOn;
              setAuditOn(next);
              if (next) setDiffOn(false);
            }}
            data-tip={t.audit}
          >
            <IconAudit />
          </button>
          <button
            type="button"
            className={`icon-btn toggle${diffOn ? ' on' : ''}`}
            onClick={() => {
              const next = !diffOn;
              setDiffOn(next);
              if (next) setAuditOn(false);
            }}
            data-tip={t.diffTool}
          >
            <IconDiff />
          </button>
          <button
            type="button"
            className={`icon-btn toggle${autoPause ? ' on' : ''}`}
            onClick={() => setAutoPause((v) => !v)}
            data-tip={autoPause ? 'Auto-pause off-screen: ON' : 'Auto-pause off-screen: OFF'}
            aria-label="Toggle auto-pause off-screen devices"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="10" y1="15" x2="10" y2="9" />
              <line x1="14" y1="15" x2="14" y2="9" />
            </svg>
          </button>

          <button
            type="button"
            className={syncDevices ? 'active' : ''}
            aria-pressed={syncDevices}
            onClick={() => setSyncDevices((v) => !v)}
            data-tip={syncDevices ? 'Sync devices: ON — interactions mirror to all panels' : 'Sync devices: interactions on one panel mirror to all others'}
            aria-label="Sync devices"
          >
            <IconCursorClick />
          </button>
          <div className="segmented zoom-group" data-tip="Workspace zoom">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))}
              data-tip="Zoom out"
            >
              -
            </button>
            <button
              type="button"
              className={zoom === 1 ? 'active' : ''}
              onClick={() => setZoom(1)}
              data-tip="Reset zoom (100%)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
              data-tip="Zoom in"
            >
              +
            </button>
            <button type="button" onClick={fitZoom} data-tip="Fit all devices to the screen">
              {t.fit}
            </button>
          </div>
          <div className="segmented" data-tip="Workspace layout">
            {(['wrap', 'row', 'grid'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={layout === mode ? 'active' : ''}
                onClick={() => setLayout(mode)}
              >
                {mode === 'wrap' ? t.wrap : mode === 'row' ? t.row : t.grid}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            data-tip="Toggle theme"
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <button
            type="button"
            className="icon-btn toggle"
            onClick={() => {
              setDevicesOpen(false);
              setToolbarHidden(true);
            }}
            data-tip="Hide toolbar (H)"
          >
            <IconEyeOff />
          </button>
        </div>
      ) : (
        <div className="toolbar-pill">
          <button type="button" onClick={() => setToolbarHidden(false)} data-tip="Show toolbar (H)">
            Show Bar (H)
          </button>
          <button type="button" onClick={() => navAction('reload')} data-tip="Reload all">
            <IconReload />
          </button>
        </div>
      )}

      <div className="workspace-body">
        <div className={`preview-area layout-${layout}`} ref={previewAreaRef}>
          {devices.map((device) => {
            const state = states[device.id] || initialDeviceState;
            const eff = effDevice(device);
            const kbOpen = state.keyboardOpen && device.keyboardHeight > 0;
            // Windowed desktop = screen minus browser chrome; fullscreen = full
            // screen. Mirrors the server's viewportSize().
            const viewportH = getViewportHeight(device);
            // The virtual keyboard is a 1:1 replica of the real device keyboard:
            // while it is open the frame locks to 100% so the keys stay true to
            // life and exactly span the device width (no overflow, no scaling).
            const frameZoom = kbOpen ? 1 : zoom * fitScaleFor(eff.width);
            // Per-device zoom scales the content inside a fixed frame; the
            // overflow pans inside the panel instead of growing the layout.
            const dz = kbOpen ? 1 : deviceZoom[device.id] || 1;
            const contentH = frameHeights[device.id] || 0;
            // Per-device fullscreen: the remote viewport switches between
            // windowed (screen minus browser chrome) and the full device screen.
            const fsOn = !kbOpen && !!fsDevices[device.id] && device.type === 'desktop';
            const mediaVisible = mediaOn && (mediaData[device.id]?.length || 0) > 0;
            const scaledH = contentH * frameZoom + (labelHeights[device.id] || 0) + (mediaVisible ? 13 : 0);
            return (
              <div
                key={device.id}
                className="device-frame"
                ref={setFrameRef(device.id)}
                data-device-id={device.id}
                style={{ width: eff.width * frameZoom, height: scaledH || undefined }}
                onDoubleClick={(e) => {
                  // Canvas double-clicks belong to the remote page; reset zoom
                  // only when the double-click lands on the bezel or label.
                  if ((e.target as HTMLElement).closest('.device-canvas, button')) return;
                  resetDeviceZoom(device.id);
                }}
              >
                <div className="device-label" data-device-id={device.id}>
                  <span>
                    {device.name}{' '}
                    <span className="dimensions">
                      {eff.width}x{eff.height}
                      {state.rotated ? ' (rotated)' : ''}
                    </span>
                    <span className="dimensions"> | {BROWSERS.find((x) => x.id === browserOf(device.id))?.label || 'Chromium'}</span>
                    {state.title ? <span className="dimensions"> | {state.title}</span> : null}
                  </span>
                  <div className="device-actions">
                    <div className="device-zoom" title="Panel zoom (ctrl+scroll on the panel)">
                      <button
                        type="button"
                        className="device-zoom-out"
                        onClick={() => nudgeDeviceZoom(device.id, -0.1)}
                        title="Zoom out"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        className="device-zoom-reset"
                        onClick={() => resetDeviceZoom(device.id)}
                        title="Reset zoom (100%)"
                      >
                        {Math.round(dz * 100)}%
                      </button>
                      <button
                        type="button"
                        className="device-zoom-in"
                        onClick={() => nudgeDeviceZoom(device.id, +0.1)}
                        title="Zoom in"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`rotate-toggle${state.rotated ? ' active' : ''}`}
                      onClick={() => toggleRotate(device)}
                      title={state.rotated ? 'Rotate to portrait' : 'Rotate to landscape'}
                    >
                      <IconRotate />
                    </button>
                    <button
                      type="button"
                      className="rotate-toggle"
                      onClick={() => reloadDevice(device)}
                      title="Reload this device (keeps light/dark)"
                    >
                      <IconReload />
                    </button>
                    <div className="device-menu">
                      <button
                        type="button"
                        className={menuFor === device.id ? 'active' : ''}
                        onClick={() => setMenuFor(menuFor === device.id ? null : device.id)}
                        title="Device options (color scheme, network)"
                      >
                        ⋯
                      </button>
                      {menuFor === device.id && (
                        <div className="device-options">
                          <div className="device-options-group">
                            <span>{t.browser}</span>
                            <div className="device-options-row">
                              {browsersFor(device.family).map((b) => (
                                <button
                                  key={b}
                                  type="button"
                                  className={browserOf(device.id) === b ? 'active' : ''}
                                  onClick={() => {
                                    setMenuFor(null);
                                    setDeviceBrowser(device.id, b);
                                  }}
                                >
                                  {BROWSERS.find((x) => x.id === b)?.label || b}
                                </button>
                              ))}
                            </div>
                            {browserOf(device.id) === 'firefox' && device.type === 'mobile' && (
                              <span className="device-options-hint">{t.browserFirefoxHint}</span>
                            )}
                          </div>
                          <div className="device-options-group">
                            <span>{t.colorScheme}</span>
                            <div className="device-options-row">
                              {(['auto', 'light', 'dark'] as const).map((scheme) => (
                                <button
                                  key={scheme}
                                  type="button"
                                  className={state.colorScheme === scheme ? 'active' : ''}
                                  onClick={() => applyColorScheme(device, scheme)}
                                >
                                  {scheme}
                                </button>
                              ))}
                            </div>
                          </div>
                          {device.type === 'desktop' && (
                            <div className="device-options-group">
                              <div className="device-options-row">
                                <button
                                  type="button"
                                  className={fsOn ? 'active' : ''}
                                  onClick={() => {
                                    setMenuFor(null);
                                    toggleDeviceFs(device.id);
                                  }}
                                >
                                  {fsOn ? t.exitFullscreen : t.fullscreen}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {device.keyboardHeight > 0 && (
                      <button
                        type="button"
                        className={`kb-toggle${kbOpen ? ' active' : ''}`}
                        onClick={() => setKeyboardOpen(device, !kbOpen)}
                        title={kbOpen ? 'Hide virtual keyboard' : 'Show virtual keyboard'}
                      >
                        <IconKeyboard />
                      </button>
                    )}
                    <button type="button" className="remove-device" onClick={() => removeDevice(device.id)} title="Remove">
                      X
                    </button>
                  </div>
                </div>

                <div
                  className={`device-viewport${dz > 1 ? ' zoomed' : ''}`}
                  style={{ height: contentH * frameZoom || undefined }}
                >
                  <div className="frame-sizer" style={{ width: eff.width * frameZoom * dz, height: contentH * frameZoom * dz }}>
                    <div
                      className="frame-scaler"
                      ref={setScalerRef(device.id)}
                      data-device-id={device.id}
                      style={{ width: eff.width, transform: `scale(${frameZoom * dz})` }}
                    >
                      <div className="device-bare">
                        <div
                          className="frame-body"
                          style={{ borderRadius: `${eff.screenRadius}px`, maxWidth: `${eff.width}px`, margin: '0 auto' }}
                        >
                          <canvas
                            ref={setCanvasRef(device.id)}
                            className="device-canvas"
                            tabIndex={0}
                            width={eff.width}
                            height={viewportH}
                            style={{ aspectRatio: `${eff.width} / ${viewportH}` }}
                            onMouseMove={handlePointer(device, 'mouse')}
                            onMouseDown={handlePointer(device, 'down')}
                            onMouseUp={handlePointer(device, 'up')}
                            onMouseLeave={() => setMeasureBoxes((prev) => ({ ...prev, [device.id]: null }))}
                            onWheel={handleWheel(device)}
                            onKeyDown={handleKey(device)}
                            onContextMenu={(e) => e.preventDefault()}
                          />
                          {(measureOn || editMode) && measureBoxes[device.id] && (
                            <div
                              className={`measure-box${editMode ? ' picker' : ''}`}
                              style={{
                                left: measureBoxes[device.id]!.x,
                                top: measureBoxes[device.id]!.y,
                                width: measureBoxes[device.id]!.w,
                                height: measureBoxes[device.id]!.h,
                              }}
                            >
                              <span className={`measure-label${measureBoxes[device.id]!.y < 30 ? ' below' : ''}`}>
                                {measureBoxes[device.id]!.label} {measureBoxes[device.id]!.w}×{measureBoxes[device.id]!.h}
                              </span>
                            </div>
                          )}
                          {kbOpen && (
                            <Suspense fallback={null}>
                              <VirtualKeyboard
                              family={device.family}
                              height={device.keyboardHeight}
                              enterKeyHint={state.enterKeyHint}
                              inputType={state.inputType}
                              lang={deviceKbLang(device.id)}
                              onCycleLang={() =>
                                setDeviceKbLang(
                                  device.id,
                                  (['en', 'vi', 'de', 'zh'] as KbLang[])[
                                  (['en', 'vi', 'de', 'zh'].indexOf(deviceKbLang(device.id)) + 1) % 4
                                  ],
                                )
                              }
                              onType={(text) => {
                                sendEvent(device.id, { kind: 'type', text });
                                mirrorToAll(device.id, 'type', { text });
                              }}
                              onKey={(key) => {
                                sendEvent(device.id, { kind: 'key', action: 'press', key });
                                mirrorToAll(device.id, 'key', { action: 'press', key });
                              }}
                              onDismiss={() => setKeyboardOpen(device, false)}
                            />
                            </Suspense>
                          )}
                          {state.paused && (
                            <div className="overlay">
                              <span>Paused (offscreen)</span>
                            </div>
                          )}
                          {state.loading && !state.paused && (
                            <div className="overlay">
                              <div className="spinner" />
                              <span>{t.loading}</span>
                            </div>
                          )}
                          {(state.loading || state.connecting) && !state.paused && !state.error && (
                            <div className="overlay">
                              <div className="spinner" />
                              <span>{t.loading}</span>
                            </div>
                          )}
                          {state.error && (
                            <div className="overlay error">
                              <span>{state.error}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  cleanupDeviceClient(device.id);
                                  if (activeUrl) connect(device, activeUrl);
                                  clearAuditFor([device.id]);
                                }}
                              >
                                {t.rerun}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {mediaVisible && (
                  <div className="media-bar" title={t.mediaBar} style={{ width: `${eff.width * frameZoom}px`, marginTop: 4 }}>
                    {mediaData[device.id]!.map((bp) => {
                      const maxW = Math.max(1920, ...mediaData[device.id]!.map((b) => b.value)) + 120;
                      const active = bp.dir === 'min' ? eff.width >= bp.value : eff.width <= bp.value;
                      return (
                        <span
                          key={`${bp.dir}:${bp.value}`}
                          className={`media-tick ${bp.dir}${active ? ' active' : ''}`}
                          style={{ left: `${(bp.value / maxW) * 100}%` }}
                          title={`${bp.dir}-width: ${bp.value}px`}
                        />
                      );
                    })}
                    <span
                      className="media-marker"
                      style={{ left: `${(eff.width / (Math.max(1920, ...mediaData[device.id]!.map((b) => b.value)) + 120)) * 100}%` }}
                      title={`${eff.width}px viewport`}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {editMode && (
          <CssEditorPanel
            t={t}
            devices={devices}
            devtoolsW={devtoolsW}
            dtDragRef={dtDrag}
            sel={sel}
            dtTree={dtTree}
            dtDecls={dtDecls}
            dtNewProp={dtNewProp}
            dtNewValue={dtNewValue}
            editTextDraft={editTextDraft}
            dtComputed={dtComputed}
            onSetDevtoolsW={setDevtoolsW}
            onClose={() => setEditMode(false)}
            onSelectNode={(node) => void selectNode(node)}
            onSetDtDecls={setDtDecls}
            onApplyDecls={(decls) => void applyDecls(decls)}
            onSetDtNewProp={setDtNewProp}
            onSetDtNewValue={setDtNewValue}
            onSetEditTextDraft={setEditTextDraft}
            onApplyText={() => void applyText()}
            onResetEdits={resetEdits}
            onApplyStyleToAll={applyStyleToAll}
            onCopyCss={copyCss}
          />
        )}
        {auditOn && (
          <AuditPanel
            t={t}
            devices={devices}
            auditData={auditData}
            auditBusy={auditBusy}
            aiBusyFor={aiBusyFor}
            aiError={aiError}
            aiResult={aiResult}
            onClose={() => setAuditOn(false)}
            onRunAudit={() => void runAudit()}
            onScanDevice={(id) => void scanDevice(id)}
            onHighlightIssue={(id, iss) => void highlightIssue(id, iss)}
            onFixWithAi={(id, iss) => void fixWithAi(id, iss)}
            onClearAiResult={() => setAiResult(null)}
            onAiTest={(deviceId, css) => void aiTest(deviceId, css)}
            onAiClearTest={(deviceId) => void aiClearTest(deviceId)}
          />
        )}
        {diffOn && (
          <DiffPanel
            t={t}
            devices={devices}
            diffCandidates={diffCandidates}
            browsers={browserRef.current}
            diffA={diffA}
            diffB={diffB}
            diffBusy={diffBusy}
            diffSizeMismatch={diffSizeMismatch}
            diffResult={diffResult}
            diffCanvasRef={diffCanvasRef}
            blDevice={blDevice}
            blBusy={blBusy}
            blInfo={blInfo}
            onClose={() => setDiffOn(false)}
            onSetDiffA={setDiffA}
            onSetDiffB={setDiffB}
            onRunDiff={() => void runDiff()}
            onSetBlDevice={setBlDevice}
            onSaveBaseline={() => void saveBaseline()}
            onCompareBaseline={() => void compareBaseline()}
          />
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
