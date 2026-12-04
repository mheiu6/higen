import { useCallback, useEffect, useRef, useState } from 'react';
import { DEVICE_GROUPS, DEVICE_PRESETS, findDevice } from './devices';
import type { DevicePreset } from './devices';
import { DeviceChrome } from './DeviceChrome';
import { VirtualKeyboard } from './VirtualKeyboard';

export type { DevicePreset };
export { DEVICE_PRESETS };

export type SyncMode = 'off' | 'scroll' | 'click-scroll';

export const DEFAULT_URL = 'http://localhost:3000';

const normalizeUrl = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('URL is empty');
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `http://${trimmed}`;
  const u = new URL(withScheme);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  return u.toString();
};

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
  error: string | null;
  title: string;
}

interface DeviceMetrics {
  cpuPct: number;
  ramMb: number;
  mode: string;
}

const initialDeviceState: DeviceState = {
  streaming: false,
  loading: true,
  paused: false,
  keyboardOpen: false,
  error: null,
  title: '',
};

type CanvasRenderer =
  | { kind: 'bitmap'; ctx: ImageBitmapRenderingContext }
  | { kind: '2d'; ctx: CanvasRenderingContext2D };

export default function ResponsivePreview({ onBack }: ResponsivePreviewProps) {
  const [urlInput, setUrlInput] = useState(DEFAULT_URL);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [devices, setDevices] = useState<DevicePreset[]>([
    findDevice('iphone-14')!,
    findDevice('ipad-mini')!,
    findDevice('macbook-air')!,
  ]);
  const [states, setStates] = useState<Record<string, DeviceState>>({});
  const [syncMode, setSyncMode] = useState<SyncMode>(() => {
    const saved = localStorage.getItem('higen-sync');
    return saved === 'scroll' || saved === 'click-scroll' ? saved : 'off';
  });
  const [limit, setLimit] = useState<number>(6);
  const [showBezel, setShowBezel] = useState<boolean>(
    () => localStorage.getItem('higen-bezel') !== 'off',
  );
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
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [fps, setFps] = useState<Record<string, number>>({});
  const [metrics, setMetrics] = useState<Record<string, DeviceMetrics>>({});

  const sessionId = useRef(Math.random().toString(36).slice(2) + Date.now().toString(36));
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const frameRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const socketsRef = useRef<Record<string, WebSocket | null>>({});
  const previewAreaRef = useRef<HTMLDivElement | null>(null);
  const deviceMenuRef = useRef<HTMLDivElement | null>(null);
  const rendererRefs = useRef<Record<string, CanvasRenderer | null>>({});
  const workerRef = useRef<Worker | null>(null);
  const frameCounters = useRef<Record<string, { count: number; last: number }>>({});
  const visibilityRef = useRef<Record<string, boolean>>({});
  const showStatsRef = useRef(showStats);
  const isSyncing = useRef(false);
  const lastScrollSend = useRef<Record<string, number>>({});
  const devicesRef = useRef(devices);
  useEffect(() => {
    showStatsRef.current = showStats;
  }, [showStats]);
  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('higen-theme', theme);
  }, [theme]);

  useEffect(() => {
    const saved = localStorage.getItem('higen-devices');
    const savedUrl = localStorage.getItem('higen-url');
    if (saved) {
      try {
        const ids: string[] = JSON.parse(saved);
        const restored = ids.map((id) => findDevice(id)).filter(Boolean) as DevicePreset[];
        if (restored.length) setDevices(restored);
      } catch {}
    }
    if (savedUrl) setUrlInput(savedUrl);
  }, []);

  useEffect(() => {
    localStorage.setItem('higen-devices', JSON.stringify(devices.map((d) => d.id)));
  }, [devices]);

  useEffect(() => {
    localStorage.setItem('higen-bezel', showBezel ? 'on' : 'off');
  }, [showBezel]);

  useEffect(() => {
    localStorage.setItem('higen-sync', syncMode);
  }, [syncMode]);

  useEffect(() => {
    localStorage.setItem('higen-toolbar-hidden', toolbarHidden ? '1' : '0');
  }, [toolbarHidden]);

  useEffect(() => {
    localStorage.setItem('higen-zoom', String(zoom));
  }, [zoom]);

  const drawBitmapToCanvas = useCallback((deviceId: string, bitmap: ImageBitmap, w: number, h: number) => {
    const canvas = canvasRefs.current[deviceId];
    if (!canvas) {
      bitmap.close();
      return;
    }
    const counter = frameCounters.current[deviceId];
    if (counter) counter.count++;
    else frameCounters.current[deviceId] = { count: 1, last: performance.now() };

    if (w >= 4 && h >= 4 && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
    }

    let renderer = rendererRefs.current[deviceId];
    if (!renderer) {
      const bitmapCtx = canvas.getContext('bitmaprenderer');
      if (bitmapCtx) {
        renderer = { kind: 'bitmap', ctx: bitmapCtx };
      } else {
        const ctx2d = canvas.getContext('2d', { alpha: false });
        if (ctx2d) renderer = { kind: '2d', ctx: ctx2d };
      }
      rendererRefs.current[deviceId] = renderer ?? null;
    }

    if (!renderer) {
      bitmap.close();
      return;
    }
    if (renderer.kind === 'bitmap') {
      renderer.ctx.transferFromImageBitmap(bitmap);
    } else {
      renderer.ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
    }
  }, []);

  useEffect(() => {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    const worker = new Worker(new URL('./frameWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (
      ev: MessageEvent<{ type: string; deviceId: string; bitmap: ImageBitmap; width: number; height: number }>,
    ) => {
      if (ev.data?.type === 'bitmap') {
        drawBitmapToCanvas(ev.data.deviceId, ev.data.bitmap, ev.data.width, ev.data.height);
      }
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [drawBitmapToCanvas]);

  const paintFrameFallback = useCallback(
    async (deviceId: string, buffer: ArrayBuffer) => {
      try {
        const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/jpeg' }));
        drawBitmapToCanvas(deviceId, bitmap, bitmap.width, bitmap.height);
      } catch {}
    },
    [drawBitmapToCanvas],
  );

  useEffect(() => {
    if (!showStats) return;
    const sockets = socketsRef.current;
    for (const ws of Object.values(sockets)) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'debug', enabled: true }));
      }
    }
    for (const id of Object.keys(frameCounters.current)) {
      frameCounters.current[id] = { count: 0, last: performance.now() };
    }
    const interval = setInterval(() => {
      const now = performance.now();
      setFps((prev) => {
        const next = { ...prev };
        for (const [id, c] of Object.entries(frameCounters.current)) {
          const dt = now - c.last;
          next[id] = dt > 0 ? Math.round((c.count * 1000) / dt) : 0;
          c.count = 0;
          c.last = now;
        }
        return next;
      });
    }, 1000);
    return () => {
      clearInterval(interval);
      for (const ws of Object.values(sockets)) {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'debug', enabled: false }));
        }
      }
    };
  }, [showStats]);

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
      if (key === 'd' && (ev.altKey || (!inInput && !inCanvas))) {
        ev.preventDefault();
        setShowStats((v) => !v);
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
  }, [devices]);

  useEffect(() => {
    const area = previewAreaRef.current;
    if (!area) return;
    // React registers wheel listeners passively, so preventDefault() in onWheel
    // cannot keep the workspace from scrolling. This non-passive listener blocks
    // the default workspace scroll whenever the wheel starts over a device panel.
    const block = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.device-canvas, .device-frame')) {
        e.preventDefault();
      }
    };
    area.addEventListener('wheel', block, { passive: false });
    return () => area.removeEventListener('wheel', block);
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

  const sendEvent = useCallback((deviceId: string, event: Record<string, unknown>) => {
    const ws = socketsRef.current[deviceId];
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'input', event }));
  }, []);

  const sendToAll = useCallback(
    (event: Record<string, unknown>, exceptId?: string) => {
      for (const d of devicesRef.current) {
        if (d.id !== exceptId) sendEvent(d.id, event);
      }
    },
    [sendEvent],
  );

  const connect = useCallback(
    (device: DevicePreset, url: string) => {
      socketsRef.current[device.id]?.close();
      const wsUrl =
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?` +
        new URLSearchParams({
          sessionId: sessionId.current,
          deviceId: device.id,
          width: String(device.width),
          height: String(device.height),
          dpr: String(device.dpr),
          mobile: device.type === 'mobile' ? '1' : '0',
          safeTop: String(device.safeArea.top),
          safeBottom: String(device.safeArea.bottom),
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
        if (showStatsRef.current) {
          ws.send(JSON.stringify({ type: 'debug', enabled: true }));
        }
        ws.send(JSON.stringify({ type: 'open', url }));
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') {
          const buf = ev.data as ArrayBuffer;
          if (workerRef.current) {
            workerRef.current.postMessage({ type: 'frame', deviceId: device.id, buffer: buf }, [buf]);
          } else {
            void paintFrameFallback(device.id, buf);
          }
          patchState(device.id, { streaming: true, loading: false, paused: false, error: null });
          return;
        }
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'ready') requestOpen();
        else if (msg.type === 'meta') {
          const loading = msg.loading === true;
          const paused = msg.paused === true;
          patchState(device.id, { loading, paused, title: String(msg.title || '') });
        } else if (msg.type === 'stats') {
          setMetrics((prev) => ({
            ...prev,
            [device.id]: {
              cpuPct: Number(msg.cpuPct) || 0,
              ramMb: Number(msg.ramMb) || 0,
              mode: String(msg.mode || 'idle'),
            },
          }));
        } else if (msg.type === 'keyboard') {
          setKeyboardOpen(device, msg.open === true, {
            inputType: String(msg.inputType || 'text'),
            enterKeyHint: String(msg.enterKeyHint || 'enter'),
          });
        } else if (msg.type === 'warning') {
          showToast(`${device.name}: ${String(msg.message)}`);
        } else if (msg.type === 'error') {
          patchState(device.id, { error: String(msg.message), loading: false });
        }
      };
      ws.onclose = () => patchState(device.id, { streaming: false });
      ws.onerror = () => patchState(device.id, { error: 'Backend unreachable. Is `npm run dev` running?' });
    },
    [paintFrameFallback, patchState, setKeyboardOpen, showToast],
  );

  const loadAll = useCallback(
    async (rawInput?: string) => {
      let target: string;
      try {
        target = normalizeUrl(rawInput ?? urlInput);
      } catch (err) {
        showToast(`Invalid URL: ${(err as Error).message}`);
        return;
      }
      setUrlInput(target);
      localStorage.setItem('higen-url', target);
      setActiveUrl(target);
      setStates(Object.fromEntries(devices.map((d) => [d.id, initialDeviceState])));
      for (const device of devices) connect(device, target);
    },
    [connect, devices, showToast, urlInput],
  );

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setLimit(d.maxDevices || 6))
      .catch(() => {});
  }, []);

  useEffect(
    () => () => {
      for (const [id, ws] of Object.entries(socketsRef.current)) {
        ws?.close();
        fetch(`/api/device?sessionId=${sessionId.current}&deviceId=${id}`, { method: 'DELETE' }).catch(() => {});
      }
    },
    [],
  );

  const cleanupDeviceClient = (id: string) => {
    socketsRef.current[id]?.close();
    delete socketsRef.current[id];
    delete rendererRefs.current[id];
    delete frameCounters.current[id];
    workerRef.current?.postMessage({ type: 'drop', deviceId: id });
    fetch(`/api/device?sessionId=${sessionId.current}&deviceId=${id}`, { method: 'DELETE' }).catch(() => {});
  };

  const toggleDevice = (device: DevicePreset) => {
    setDevices((prev) => {
      const exists = prev.some((d) => d.id === device.id);
      if (exists) {
        cleanupDeviceClient(device.id);
        return prev.filter((d) => d.id !== device.id);
      }
      if (prev.length >= limit) {
        showToast(`Device limit reached (${limit}). Remove one first.`);
        return prev;
      }
      const next = [...prev, device];
      if (activeUrl) setTimeout(() => connect(device, activeUrl), 0);
      return next;
    });
  };

  const removeDevice = (id: string) => {
    cleanupDeviceClient(id);
    setDevices((prev) => prev.filter((d) => d.id !== id));
  };

  const getViewportHeight = (device: DevicePreset) =>
    states[device.id]?.keyboardOpen && device.keyboardHeight > 0
      ? Math.max(200, device.height - device.keyboardHeight)
      : device.height;

  const toViewport = (device: DevicePreset, canvas: HTMLCanvasElement, ev: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    const vh = getViewportHeight(device);
    const x = ((ev.clientX - rect.left) / rect.width) * device.width;
    const y = ((ev.clientY - rect.top) / rect.height) * vh;
    return {
      x: Math.max(0, Math.min(device.width, Math.round(x))),
      y: Math.max(0, Math.min(vh, Math.round(y))),
    };
  };

  const handlePointer = (device: DevicePreset, kind: 'mouse' | 'down' | 'up') => (ev: React.MouseEvent) => {
    const canvas = canvasRefs.current[device.id];
    if (!canvas) return;
    ev.preventDefault();
    if (kind === 'down') canvas.focus();
    const { x, y } = toViewport(device, canvas, ev);
    const button = ev.button === 2 ? 'right' : ev.button === 1 ? 'middle' : 'left';
    sendEvent(device.id, { kind, x, y, button });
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

  const handleWheel = (device: DevicePreset) => (ev: React.WheelEvent) => {
    const canvas = canvasRefs.current[device.id];
    if (!canvas) return;
    const { x, y } = toViewport(device, canvas, ev);
    sendEvent(device.id, { kind: 'wheel', x, y, dx: ev.deltaX, dy: ev.deltaY });
    if (syncMode !== 'off') {
      const now = Date.now();
      if (now - (lastScrollSend.current[device.id] || 0) > 80) {
        lastScrollSend.current[device.id] = now;
        isSyncing.current = true;
        sendToAll({ kind: 'wheel', x, y, dx: ev.deltaX, dy: ev.deltaY }, device.id);
        setTimeout(() => (isSyncing.current = false), 120);
      }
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
    const key = keyToPlaywright(ev);
    if (!key) return;
    ev.preventDefault();
    sendEvent(device.id, { kind: 'key', action: 'press', key });
    if (syncMode === 'click-scroll') sendToAll({ kind: 'key', action: 'press', key }, device.id);
  };

  const navAction = (action: 'back' | 'forward' | 'reload') => {
    sendToAll({ kind: action });
    setStates((prev) => {
      const next = { ...prev };
      for (const d of devices) next[d.id] = { ...(next[d.id] || initialDeviceState), loading: true };
      return next;
    });
  };

  return (
    <div className="app-shell">
      {!toolbarHidden ? (
        <div className="toolbar">
          <button type="button" className="btn-back" onClick={onBack}>
            &lt; Back
          </button>
          <div className="nav-group">
            <button type="button" onClick={() => navAction('back')} title="Back">
              &lt;
            </button>
            <button type="button" onClick={() => navAction('forward')} title="Forward">
              &gt;
            </button>
            <button type="button" onClick={() => navAction('reload')} title="Reload all">
              Reload
            </button>
          </div>
          <input
            className="url-input"
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="http://localhost:3000"
            onKeyDown={(e) => e.key === 'Enter' && loadAll()}
          />
          <button type="button" className="btn-load" onClick={() => loadAll()}>
            Load All
          </button>

          <div className="device-menu-wrap" ref={deviceMenuRef}>
            <button
              type="button"
              className={`icon-btn toggle${devicesOpen ? ' on' : ''}`}
              onClick={() => setDevicesOpen((v) => !v)}
              title="Select devices"
            >
              Devices ({devices.length}/{limit})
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
              </div>
            )}
          </div>

          <div className="segmented">
            {(['off', 'scroll', 'click-scroll'] as SyncMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={syncMode === mode ? 'active' : ''}
                onClick={() => setSyncMode(mode)}
              >
                {mode === 'off' ? 'Off' : mode === 'scroll' ? 'Scroll' : 'Click+Scroll'}
              </button>
            ))}
          </div>
          <div className="segmented zoom-group" title="Workspace zoom">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))}
              title="Zoom out"
            >
              -
            </button>
            <button
              type="button"
              className={zoom === 1 ? 'active' : ''}
              onClick={() => setZoom(1)}
              title="Reset zoom (100%)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
              title="Zoom in"
            >
              +
            </button>
          </div>
          <button
            type="button"
            className={`icon-btn toggle${showBezel ? ' on' : ''}`}
            onClick={() => setShowBezel((v) => !v)}
            title={showBezel ? 'Hide device frames' : 'Show device frames'}
          >
            {showBezel ? 'Bezel On' : 'Bezel Off'}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title="Toggle theme"
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            className="icon-btn toggle"
            onClick={() => {
              setDevicesOpen(false);
              setToolbarHidden(true);
            }}
            title="Hide toolbar (H)"
          >
            Hide
          </button>
        </div>
      ) : (
        <div className="toolbar-pill">
          <button type="button" onClick={() => setToolbarHidden(false)} title="Show toolbar (H)">
            Show Bar (H)
          </button>
          <button type="button" onClick={() => navAction('reload')} title="Reload all">
            Reload
          </button>
        </div>
      )}

      <div className="preview-area" ref={previewAreaRef}>
        {devices.map((device) => {
          const state = states[device.id] || initialDeviceState;
          const m = metrics[device.id];
          const fpsVal = fps[device.id];
          const kbOpen = state.keyboardOpen && device.keyboardHeight > 0;
          const viewportH = kbOpen ? Math.max(200, device.height - device.keyboardHeight) : device.height;
          return (
            <div
              key={device.id}
              className="device-frame"
              ref={setFrameRef(device.id)}
              data-device-id={device.id}
              style={{ zoom }}
            >
              <div className="device-label" style={{ maxWidth: `${device.width}px` }}>
                <span>
                  {device.name} <span className="dimensions">{device.width}x{device.height}</span>
                  {state.title ? <span className="dimensions"> | {state.title}</span> : null}
                </span>
                <div className="device-actions">
                  {device.keyboardHeight > 0 && (
                    <button
                      type="button"
                      className={`kb-toggle${kbOpen ? ' active' : ''}`}
                      onClick={() => setKeyboardOpen(device, !kbOpen)}
                      title={kbOpen ? 'Hide virtual keyboard' : 'Show virtual keyboard'}
                    >
                      {kbOpen ? 'KB On' : 'KB Off'}
                    </button>
                  )}
                  <button type="button" className="remove-device" onClick={() => removeDevice(device.id)} title="Remove">
                    X
                  </button>
                </div>
              </div>

              <DeviceChrome device={device} showFrame={showBezel}>
                <canvas
                  ref={setCanvasRef(device.id)}
                  className="device-canvas"
                  tabIndex={0}
                  width={device.width}
                  height={viewportH}
                  style={{ aspectRatio: `${device.width} / ${viewportH}` }}
                  onMouseMove={handlePointer(device, 'mouse')}
                  onMouseDown={handlePointer(device, 'down')}
                  onMouseUp={handlePointer(device, 'up')}
                  onWheel={handleWheel(device)}
                  onKeyDown={handleKey(device)}
                  onContextMenu={(e) => e.preventDefault()}
                />
                {kbOpen && (
                  <VirtualKeyboard
                    family={device.family}
                    height={device.keyboardHeight}
                    enterKeyHint={state.enterKeyHint}
                    inputType={state.inputType}
                    onType={(text) => {
                      sendEvent(device.id, { kind: 'type', text });
                      if (syncMode === 'click-scroll') sendToAll({ kind: 'type', text }, device.id);
                    }}
                    onKey={(key) => {
                      sendEvent(device.id, { kind: 'key', action: 'press', key });
                      if (syncMode === 'click-scroll') sendToAll({ kind: 'key', action: 'press', key }, device.id);
                    }}
                    onDismiss={() => setKeyboardOpen(device, false)}
                  />
                )}
                {showStats && (
                  <div className="fps-badge">
                    {fpsVal !== undefined ? `${fpsVal} fps` : '— fps'}
                    {m ? ` · ${m.mode} · ${m.cpuPct}% CPU · ${m.ramMb} MB` : ''}
                  </div>
                )}
                {state.paused && (
                  <div className="overlay">
                    <span>Paused (offscreen)</span>
                  </div>
                )}
                {state.loading && !state.paused && (
                  <div className="overlay">
                    <div className="spinner" />
                    <span>Loading...</span>
                  </div>
                )}
                {state.error && (
                  <div className="overlay error">
                    <span>{state.error}</span>
                    <button type="button" onClick={() => activeUrl && connect(device, activeUrl)}>
                      Retry
                    </button>
                  </div>
                )}
              </DeviceChrome>
            </div>
          );
        })}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
