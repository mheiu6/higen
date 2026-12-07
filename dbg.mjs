import http from 'node:http';
import WebSocket from 'ws';

const srv = http.createServer((q, r) => {
  r.writeHead(200, { 'content-type': 'text/html' });
  r.end('<html><body style="margin:0;background:#eef;font:16px system-ui"><div style="height:300vh">tall</div></body></html>');
});
await new Promise((r) => srv.listen(4333, '127.0.0.1', r));

const frames = [];
const ws = new WebSocket('ws://127.0.0.1:8787/ws?sessionId=c1&deviceId=cast-dev&width=390&height=844&mobile=1');
ws.on('message', (d, bin) => {
  if (bin) {
    frames.push(d.length);
    return;
  }
  const m = JSON.parse(d.toString());
  if (m.type === 'ready') ws.send(JSON.stringify({ type: 'open', url: 'http://127.0.0.1:4333/' }));
});
await new Promise((r) => setTimeout(r, 9000));
console.log('frames:', frames.length, frames.slice(0, 5));
ws.terminate();
srv.close();
process.exit(0);
