// Smoke sweep for Higen main functions. One command, per-function PASS/FAIL.
// Usage: node smokesweep.mjs
import http from 'node:http';
import { WebSocket } from 'file:///D:/C/higen/node_modules/ws/index.js';

const BASE = 'http://127.0.0.1:8787';
const results = [];
const ok = (name, cond, extra = '') => {
  results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' | ' + extra : ''}`);
};
const j = async (path, opts) => {
  const r = await fetch(BASE + path, opts);
  let body = null;
  try { body = await r.json(); } catch {}
  return { status: r.status, body };
};

// 1. health
{
  const { status, body } = await j('/api/health');
  ok('health', status === 200 && body?.ok === true, `devices=${body?.devices} max=${body?.maxDevices}`);
  if ((body?.devices ?? 0) > (body?.maxDevices ?? 6)) {
    ok('device limit respected', false, `${body.devices} live > ${body.maxDevices} max (leak or bypass)`);
  }
}

// 2. normalize
{
  const { status, body } = await j('/api/normalize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'localhost:3000/foo' }) });
  ok('normalize', status === 200 && body?.url === 'http://localhost:3000/foo', body?.url);
}

// 3. private-network guard (SSRF)
{
  const { status } = await j('/api/normalize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'http://169.254.169.254/latest' }) });
  ok('ssrf guard', status === 400, `status=${status}`);
}

// 4. config roundtrip
{
  const { body: g1 } = await j('/api/config');
  const before = g1?.config;
  await j('/api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'http://example.com/', devices: [] }) });
  const { body: g2 } = await j('/api/config');
  ok('config roundtrip', g2?.config?.url === 'http://example.com/');
  await j('/api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(before ?? {}) });
}

// 5. WS streaming: fresh session, open a real page, count frames
{
  const testSrv = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end('<html><body style="margin:0;background:#dfd"><div style="height:300vh">tall</div></body></html>');
  });
  await new Promise((r) => testSrv.listen(4471, '127.0.0.1', r));
  const frames = [];
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws?sessionId=smoke1&deviceId=s1&width=390&height=844&mobile=1`);
  let opened = false;
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 12000);
    ws.on('message', (d, bin) => {
      if (bin) { frames.push(d.length); return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'ready' && !opened) {
        opened = true;
        ws.send(JSON.stringify({ type: 'open', url: 'http://127.0.0.1:4471/' }));
      }
      if (m.type === 'ready2') {} // unknown types ignored
    });
    ws.on('error', () => { clearTimeout(timer); resolve(); });
    setTimeout(() => { clearTimeout(timer); resolve(); }, 12000);
  });
  ok('ws stream frames', frames.length > 10, `${frames.length} frames in ~12s`);
  ws.terminate();

  // 6. eval
  const { body: ev } = await j('/api/device/eval', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'smoke1', deviceId: 's1', expression: '({vw: document.documentElement.clientWidth, bg: getComputedStyle(document.body).backgroundColor})' }) });
  ok('eval', ev?.ok === true && JSON.parse(ev.result).vw === 390, ev?.result);

  // 7. screenshot
  const { body: sc } = await j('/api/device?action=screenshot&sessionId=smoke1&deviceId=s1');
  ok('screenshot', sc?.ok === true && typeof sc.data === 'string' && sc.data.length > 1000, `${(sc?.data || '').length} b64 chars`);

  // 8. nav
  const { body: nv } = await j('/api/device/nav', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'smoke1', deviceId: 's1', action: 'reload' }) });
  ok('nav reload', nv?.ok === true, nv?.url || nv?.error);

  // 9. delete device
  const { body: del } = await j('/api/device?sessionId=smoke1&deviceId=s1', { method: 'DELETE' });
  ok('device delete', del?.ok === true);
  const { body: list } = await j('/api/devices');
  ok('delete removed device', !(list?.devices || []).some((d) => d.deviceId === 's1'), `live=${list?.devices?.length}`);
  testSrv.close();
}

// 10. limit enforcement via REST open
{
  let last = null;
  for (let i = 0; i < 8; i++) {
    last = await j('/api/device/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'smokelim', deviceId: 'lim' + i, spec: { width: 320, height: 568 }, url: 'about:blank' }) });
    if (last.status === 429) break;
  }
  ok('open limit enforced (429)', last?.status === 429, `last=${last?.status} err=${last?.body?.error}`);
  for (let i = 0; i < 8; i++) await j('/api/device?sessionId=smokelim&deviceId=lim' + i, { method: 'DELETE' });
}

// 11. AI fix endpoint
{
  const { body } = await j('/api/ai/fix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'http://x/', vw: 390, vh: 844, kind: 'overflowX', sev: 'error', detail: 'right edge 500px > viewport 390px', selector: '.box', styles: { width: '500px' }, html: '<div class="box"></div>' }) });
  ok('ai fix', body?.ok === true && (body.css || '').includes('{'), body?.model || body?.error);
}

// 12. stats endpoint
{
  const { status, body } = await j('/api/stats');
  ok('stats', status === 200 && body?.ok === true && typeof body.nodeRssMb === 'number', `rss=${body?.nodeRssMb}MB devices=${body?.devices?.length}`);
}

console.log(results.join('\n'));
console.log(results.some((r) => r.startsWith('FAIL')) ? 'SWEEP RED' : 'SWEEP GREEN');
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
