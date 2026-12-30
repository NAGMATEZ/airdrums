// Static files + room relay. Two phones share a 4-digit room.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const FILES = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/core.js': ['core.js', 'text/javascript'], '/sw.js': ['sw.js', 'text/javascript'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
  '/icon-192.png': ['icon-192.png', 'image/png'], '/icon-512.png': ['icon-512.png', 'image/png']
};
const server = http.createServer(async (req, res) => {
  const f = FILES[req.url.split('?')[0]];
  if (!f) { res.writeHead(404).end(); return; }
  const body = await readFile(new URL('./public/' + f[0], import.meta.url));
  res.writeHead(200, { 'Content-Type': f[1], 'Cache-Control': 'no-cache' }).end(body);
});

const rooms = new Map();
const wss = new WebSocketServer({ server, maxPayload: 8192 });
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
wss.on('connection', ws => {
  let room = null;
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('message', data => {
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m) return;
    if (m.t === 'join' && !room && /^\d{4}$/.test(m.room)) {
      const set = rooms.get(m.room) ?? new Set();
      if (set.size >= 2) return send(ws, { t: 'full' });
      rooms.set(m.room, set.add(ws));
      room = m.room;
      set.forEach(c => send(c, { t: 'peers', n: set.size }));
    } else if (room) {
      rooms.get(room).forEach(c => c !== ws && send(c, m));
    }
  });
  ws.on('close', () => {
    const set = rooms.get(room);
    if (!set) return;
    set.delete(ws);
    if (!set.size) rooms.delete(room);
    else set.forEach(c => send(c, { t: 'peers', n: set.size }));
  });
});
setInterval(() => wss.clients.forEach(ws => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false; ws.ping();
}), 20000);
server.listen(process.env.PORT || 3000);
