// Regression tests for the control server, driven only through its public
// seams: REST endpoints and the /ws upgrade path. The server is spawned as a
// real child process on a dedicated port so tests exercise the same startup
// path as production.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 8899;
const BASE = `http://127.0.0.1:${PORT}`;
const GRACE_MS = 1500;
const EVICT_WAIT_MS = 2500;
let child;

async function waitForServer() {
  for (let i = 0; i < 75; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not become healthy in time');
}

before(async () => {
  child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    env: { ...process.env, HIGEN_PORT: String(PORT), HIGEN_IDLE_CLOSE_MS: String(GRACE_MS) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  await waitForServer();
});

after(async () => {
  child?.kill();
});

async function health() {
  const r = await fetch(`${BASE}/api/health`);
  return r.json();
}

async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

async function delDevice(sessionId, deviceId) {
  await fetch(`${BASE}/api/device?sessionId=${sessionId}&deviceId=${deviceId}`, { method: 'DELETE' });
}

// Resolves with the first meaningful WS message ('ready' or 'error').
function wsOpen(query, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?${query}`);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error('ws open timeout'));
    }, timeoutMs);
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === 'ready' || m.type === 'error') {
        clearTimeout(timer);
        resolve({ ws, first: m });
      }
    });
    ws.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ws, error: e });
    });
  });
}

test('normalize endpoint: localhost:3000 is host:port, not a scheme', async () => {
  const { status, json } = await post('/api/normalize', { url: 'localhost:3000/foo' });
  assert.equal(status, 200);
  assert.equal(json.url, 'http://localhost:3000/foo');
});

test('normalize endpoint: bare host gets http:// prefix', async () => {
  const { status, json } = await post('/api/normalize', { url: 'example.com' });
  assert.equal(status, 200);
  assert.equal(json.url, 'http://example.com/');
});

test('normalize endpoint: https URL is kept as-is', async () => {
  const { status, json } = await post('/api/normalize', { url: 'https://example.dev/a?b=1' });
  assert.equal(status, 200);
  assert.equal(json.url, 'https://example.dev/a?b=1');
});

test('normalize endpoint: empty URL is rejected', async () => {
  const { status } = await post('/api/normalize', { url: '' });
  assert.equal(status, 400);
});

test('normalize endpoint: private network addresses are blocked', async () => {
  const { status, json } = await post('/api/normalize', { url: 'http://192.168.1.10/admin' });
  assert.equal(status, 400);
  assert.match(json.error || '', /blocked/i);
});

test('WS creates a device and answers ready', async () => {
  const { ws, first } = await wsOpen('sessionId=t-ws&deviceId=one&width=390&height=844&mobile=1');
  assert.equal(first.type, 'ready');
  ws.close();
  await delDevice('t-ws', 'one');
});

test('WS refuses to create a device beyond the cap', async () => {
  const conns = [];
  try {
    for (let i = 0; i < 6; i++) {
      const { ws, first, error } = await wsOpen(`sessionId=t-cap&deviceId=d${i}&width=800&height=600`);
      assert.equal(first?.type, 'ready', `device ${i} should open`);
      assert.ok(!error);
      conns.push(ws);
    }
    const seventh = await wsOpen('sessionId=t-cap&deviceId=d6&width=800&height=600');
    assert.match(seventh.first?.message || '', /Device limit reached/);
  } finally {
    for (const ws of conns) ws.close();
    await new Promise((r) => setTimeout(r, 200));
    for (let i = 0; i < 6; i++) await delDevice('t-cap', `d${i}`);
  }
});

test('WS device is evicted after the grace period', { timeout: 20000 }, async () => {
  const baseline = (await health()).devices;
  const { ws, first } = await wsOpen('sessionId=t-evict&deviceId=gone&width=390&height=844');
  assert.equal(first.type, 'ready');
  assert.equal((await health()).devices, baseline + 1);
  ws.close();
  await new Promise((r) => setTimeout(r, EVICT_WAIT_MS));
  assert.equal((await health()).devices, baseline, 'device must be evicted after the grace period');
});
