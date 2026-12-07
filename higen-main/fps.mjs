import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

const API_PORT = Number(process.env.HIGEN_PORT || 8787);
const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const pages = {
  '/static': `<html><body style="margin:0;font:16px system-ui;background:#eef;height:400vh">
    ${Array.from({ length: 40 }, (_, i) => `<section style="height:220px;padding:16px;border-bottom:1px solid #ccd">Static ${i + 1}</section>`).join('')}
  </body></html>`,
  '/animated': `<html><body style="margin:0;background:#123;color:#fff;font:28px system-ui;height:400vh">
    <div id="t" style="padding:20px">tick</div>
    ${Array.from({ length: 20 }, (_, i) => `<section style="height:220px;padding:16px">Animated ${i + 1}</section>`).join('')}
    <script>let n=0;requestAnimationFrame(function f(){n++;document.getElementById('t').textContent='tick '+n;requestAnimationFrame(f)})</script>
  </body></html>`,
  '/heavy': `<html><head><style>
    body{margin:0;background:#0f172a;color:#e2e8f0;font:14px system-ui}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;padding:12px}
    .card{padding:12px;border-radius:10px;background:linear-gradient(135deg,#1e293b,#334155);box-shadow:0 8px 24px rgba(0,0,0,.45);backdrop-filter:blur(4px)}
  </style></head><body>
    <div id="tick" style="padding:10px;font-weight:700">heavy 0</div>
    <div class="grid">${Array.from({ length: 280 }, (_, i) => `<div class="card"><b>Card #${i + 1}</b><p>Shadow + gradient + layout load</p></div>`).join('')}</div>
    <script>let k=0;setInterval(()=>{k++;document.getElementById('tick').textContent='heavy '+k;document.querySelectorAll('.card')[k%280].style.opacity=k%2?'0.7':'1'},50)</script>
  </body></html>`,
};

const distDir = path.resolve('dist');
const srv = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/localhost' || urlPath === '/localhost/' || urlPath.startsWith('/assets/') || urlPath === '/logo.png' || urlPath === '/favicon.svg') {
    const rel = urlPath === '/localhost' || urlPath === '/localhost/' ? 'index.html' : urlPath.replace(/^\//, '');
    const filePath = path.join(distDir, rel);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }
  const body = pages[urlPath] || pages['/static'];
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(body);
});
await new Promise((r) => srv.listen(4331, '127.0.0.1', r));

const DEVICES = [
  { id: 'iphone-14', w: 390, h: 844, mobile: 1 },
  { id: 'pixel-7', w: 412, h: 915, mobile: 1 },
  { id: 'ipad-mini', w: 768, h: 1024, mobile: 0 },
  { id: 'macbook-air', w: 1280, h: 800, mobile: 0 },
];

function openDevice(sessionId, dev, targetUrl) {
  return new Promise((resolve) => {
    const frames = [];
    const bytes = [];
    let loaded = false;
    const ws = new WebSocket(
      `ws://127.0.0.1:${API_PORT}/ws?sessionId=${sessionId}&deviceId=${dev.id}&width=${dev.w}&height=${dev.h}&mobile=${dev.mobile}`,
    );
    ws.on('message', (d, binary) => {
      if (binary) {
        frames.push(Date.now());
        bytes.push(d.length);
        return;
      }
      const m = JSON.parse(d.toString());
      if (m.type === 'ready') ws.send(JSON.stringify({ type: 'open', url: targetUrl }));
      if (m.type === 'meta' && m.loading === false) loaded = true;
    });
    const check = setInterval(() => {
      if (loaded) {
        clearInterval(check);
        resolve({ dev, ws, frames, bytes });
      }
    }, 100);
    setTimeout(() => {
      clearInterval(check);
      resolve({ dev, ws, frames, bytes });
    }, 12000);
  });
}

async function runSuite(name, url) {
  const sid = `b${Date.now()}`;
  const conns = await Promise.all(DEVICES.map((d) => openDevice(sid, d, url)));
  // Settle initial load frame
  await new Promise((r) => setTimeout(r, 1500));

  // Phase 1: All 4 devices idle (3s)
  const idleStart = conns.map((c) => c.frames.length);
  const idleT0 = Date.now();
  await new Promise((r) => setTimeout(r, 3000));
  const idleDt = (Date.now() - idleT0) / 1000;
  const idleFps = conns.map((c, i) => +((c.frames.length - idleStart[i]) / idleDt).toFixed(1));

  // Phase 2: Interact actively on conns[0] (iPhone 14) for ~3s, others idle
  const target = conns[0];
  const isLocalhost = name === 'localhost';
  if (isLocalhost) {
    target.ws.send(JSON.stringify({ type: 'input', event: { kind: 'wheel', x: 195, y: 420, dx: 0, dy: 420 } }));
    await new Promise((r) => setTimeout(r, 200));
  }
  const activeStart = conns.map((c) => c.frames.length);
  const bytesStart = conns.map((c) => c.bytes.reduce((a, b) => a + b, 0));
  const activeT0 = Date.now();
  for (let i = 0; i < 75; i++) {
    target.ws.send(
      JSON.stringify({
        type: 'input',
        event: isLocalhost
          ? {
              kind: 'mouse',
              x: 80 + ((i * 19) % 230),
              y: 260 + ((i * 13) % 260),
            }
          : {
              kind: 'wheel',
              x: 195,
              y: 420,
              dx: 0,
              dy: 45,
            },
      }),
    );
    await new Promise((r) => setTimeout(r, 35));
  }
  const activeDt = (Date.now() - activeT0) / 1000;
  const activeFps = conns.map((c, i) => +((c.frames.length - activeStart[i]) / activeDt).toFixed(1));
  const kbps = conns.map((c, i) => {
    const totalBytes = c.bytes.reduce((a, b) => a + b, 0) - bytesStart[i];
    return +(totalBytes / 1024 / activeDt).toFixed(1);
  });

  const statsRes = await fetch(`http://127.0.0.1:${API_PORT}/api/stats`).then((r) => r.json()).catch(() => null);

  for (const c of conns) {
    c.ws.terminate();
    await fetch(`http://127.0.0.1:${API_PORT}/api/device?sessionId=${sid}&deviceId=${c.dev.id}`, {
      method: 'DELETE',
    }).catch(() => {});
  }

  console.log(
    JSON.stringify({
      suite: name,
      url,
      idleFps: Object.fromEntries(DEVICES.map((d, i) => [d.id, idleFps[i]])),
      activePhaseFps: Object.fromEntries(DEVICES.map((d, i) => [d.id, activeFps[i]])),
      activePhaseKBps: Object.fromEntries(DEVICES.map((d, i) => [d.id, kbps[i]])),
      stats: statsRes,
    }),
  );
}

const suites = [
  ['static', 'http://127.0.0.1:4331/static'],
  ['animated', 'http://127.0.0.1:4331/animated'],
  ['heavy', 'http://127.0.0.1:4331/heavy'],
  ['localhost', process.argv[2] || 'http://127.0.0.1:4331/localhost/'],
];

for (const [name, url] of suites) {
  await runSuite(name, url);
}

srv.close();
process.exit(0);
