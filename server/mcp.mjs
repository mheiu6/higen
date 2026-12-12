// Higen MCP server: a thin Model Context Protocol bridge over the Higen
// control HTTP API, so AI agents (Cursor, Claude Desktop, ...) can open URLs
// on the emulated devices, take screenshots, run page JS and navigate.
//
// Transport: newline-delimited JSON-RPC 2.0 over stdio (MCP stdio transport).
// Requires the Higen control server to be running (npm run dev, or
// HIGEN_URL pointing at it).
import http from 'node:http';

const HIGEN_URL = process.env.HIGEN_URL || 'http://127.0.0.1:8787';
const SESSION = 'mcp-agent';
const PROTOCOL_VERSION = '2024-11-05';

function callApi(path, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(path, HIGEN_URL);
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      target,
      {
        method,
        headers: {
          ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(raw);
          } catch {
            return reject(new Error(`Higen API returned non-JSON (${res.statusCode})`));
          }
          if (res.statusCode >= 400) {
            return reject(new Error(parsed.error || `HTTP ${res.statusCode}`));
          }
          resolve(parsed);
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const toolSchemas = {
  higen_health: {
    description:
      'Check that the Higen remote-browser server is running and how many device panels are open (max 6).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  higen_devices: {
    description: 'List all open Higen device panels with their id, size, mobile flag and current URL.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  higen_open_url: {
    description:
      'Open a URL in a Higen device panel (a real headless Chromium with the chosen device emulation). ' +
      'Re-opening an existing deviceId reuses and navigates it. Device ids must be unique per panel.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'http(s) URL to load' },
        deviceId: { type: 'string', description: 'panel id, e.g. "phone" (default "phone")' },
        width: { type: 'number', description: 'viewport width in px (default 390)' },
        height: { type: 'number', description: 'viewport height in px (default 844)' },
        mobile: { type: 'boolean', description: 'mobile emulation with touch (default true)' },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  higen_navigate: {
    description: 'Navigate a panel: back, forward or reload.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', description: 'panel id' },
        action: { type: 'string', enum: ['back', 'forward', 'reload'] },
      },
      required: ['deviceId', 'action'],
      additionalProperties: false,
    },
  },
  higen_screenshot: {
    description: 'Take a PNG screenshot of a panel and return it as an image so the agent can inspect the layout.',
    inputSchema: {
      type: 'object',
      properties: { deviceId: { type: 'string', description: 'panel id' } },
      required: ['deviceId'],
      additionalProperties: false,
    },
  },
  higen_evaluate: {
    description:
      'Run a JavaScript expression in the panel page and get the JSON-serialized result. ' +
      'Use it to inspect layout/CSS, e.g. `document.querySelector("h1")?.innerText` or ' +
      '`getComputedStyle(document.body).fontSize`. Runs in the page main frame.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', description: 'panel id' },
        expression: { type: 'string', description: 'JavaScript expression to evaluate' },
      },
      required: ['deviceId', 'expression'],
      additionalProperties: false,
    },
  },
  higen_close: {
    description: 'Close a device panel and free its browser context.',
    inputSchema: {
      type: 'object',
      properties: { deviceId: { type: 'string', description: 'panel id' } },
      required: ['deviceId'],
      additionalProperties: false,
    },
  },
};

const text = (t) => ({ content: [{ type: 'text', text: t }] });

async function callTool(name, args) {
  switch (name) {
    case 'higen_health':
      return text(JSON.stringify(await callApi('/api/health')));
    case 'higen_devices':
      return text(JSON.stringify((await callApi('/api/devices')).devices, null, 2));
    case 'higen_open_url': {
      const deviceId = String(args.deviceId || 'phone');
      const spec = {
        width: Number(args.width) || 390,
        height: Number(args.height) || 844,
        isMobile: args.mobile !== false,
        safeTop: 0,
        safeBottom: 0,
        kbHeight: 0,
      };
      const r = await callApi('/api/device/open', {
        method: 'POST',
        body: { sessionId: SESSION, deviceId, url: args.url, spec },
      });
      return text(`Opened ${args.url} on "${deviceId}" (${r.width}x${r.height}${spec.isMobile ? ', mobile' : ''}).`);
    }
    case 'higen_navigate': {
      const r = await callApi('/api/device/nav', {
        method: 'POST',
        body: { sessionId: SESSION, deviceId: args.deviceId, action: args.action },
      });
      return text(`${args.action} done. Current URL: ${r.url}`);
    }
    case 'higen_screenshot': {
      const r = await callApi(`/api/device?sessionId=${SESSION}&deviceId=${encodeURIComponent(args.deviceId)}&action=screenshot`);
      return {
        content: [{ type: 'image', data: r.data, mimeType: 'image/png' }],
      };
    }
    case 'higen_evaluate': {
      const r = await callApi('/api/device/eval', {
        method: 'POST',
        body: { sessionId: SESSION, deviceId: args.deviceId, expression: args.expression },
      });
      if (r.ok === false) return { content: [{ type: 'text', text: `Evaluation error: ${r.error}` }], isError: true };
      return text(r.result);
    }
    case 'higen_close': {
      await callApi(`/api/device?sessionId=${SESSION}&deviceId=${encodeURIComponent(args.deviceId)}`, { method: 'DELETE' });
      return text(`Closed "${args.deviceId}".`);
    }
    default:
      return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (line) void handleMessage(line);
  }
});
process.stdin.on('end', () => process.exit(0));

async function handleMessage(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const respond = (result) => {
    if (msg.id === undefined) return; // notification
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  };
  try {
    switch (msg.method) {
      case 'initialize':
        respond({
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'higen', version: '0.1.0' },
        });
        return;
      case 'ping':
        respond({});
        return;
      case 'tools/list':
        respond({
          tools: Object.entries(toolSchemas).map(([name, t]) => ({ name, ...t })),
        });
        return;
      case 'tools/call': {
        const { name, arguments: args } = msg.params || {};
        try {
          respond(await callTool(name, args || {}));
        } catch (err) {
          respond({ content: [{ type: 'text', text: String(err.message || err) }], isError: true });
        }
        return;
      }
      default:
        if (msg.id !== undefined) {
          process.stdout.write(
            JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } }) + '\n',
          );
        }
    }
  } catch (err) {
    if (msg.id !== undefined) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(err.message || err) } }) +
          '\n',
      );
    }
  }
}
