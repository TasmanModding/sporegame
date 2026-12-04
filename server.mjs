// Tidal Cells server: serves the pages and runs the shared pond. Node built-ins only.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Game } from './game.mjs';

const port = Number(process.env.PORT || 3000);
const TICK = 1 / 30;
const game = new Game();
const routes = {
  '/': ['index.html', 'text/html'], '/play': ['play.html', 'text/html'], '/style.css': ['style.css', 'text/css'],
  '/render.js': ['render.js', 'text/javascript'], '/host.js': ['host.js', 'text/javascript'],
  '/controller.js': ['controller.js', 'text/javascript'], '/parts.js': ['parts.js', 'text/javascript'],
};
const isPrivate = (a) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
const addresses = () => [...new Set(Object.values(networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address))]
  .sort((a, b) => Number(isPrivate(b)) - Number(isPrivate(a)))
  .map((a) => `http://${a}:${port}/play`);
function json(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); }

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && Object.hasOwn(routes, url.pathname)) {
      const [file, type] = routes[url.pathname];
      const data = await readFile(fileURLToPath(new URL(`./public/${file}`, import.meta.url)));
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' }); return res.end(data);
    }
    if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, { joinUrls: addresses(), maxPlayers: 8 });
    if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, game.snapshot({ withFood: false }));
    json(res, 404, { error: 'Not found.' });
  } catch (error) { if (!res.headersSent) json(res, 400, { error: error.message }); else res.end(); }
});

// ---------- minimal WebSocket (RFC 6455): text frames, ping/pong, close ----------
const hosts = new Set(), pads = new Set();
server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  try { if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw 0; } catch { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  if (!key || hosts.size + pads.size >= 40) { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const conn = { socket, buf: Buffer.alloc(0), open: true, player: null };
  conn.send = (value) => {
    if (!conn.open || socket.writableLength > 1_000_000) return;
    const data = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
    let head;
    if (data.length < 126) head = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
    socket.write(Buffer.concat([head, data]));
  };
  socket.on('data', (chunk) => {
    conn.buf = Buffer.concat([conn.buf, chunk]);
    if (conn.buf.length > 65536) return close(conn);
    while (conn.buf.length >= 2) {
      const op = conn.buf[0] & 0x0f, masked = conn.buf[1] & 0x80;
      let len = conn.buf[1] & 0x7f, off = 2;
      if (len === 126) { if (conn.buf.length < 4) return; len = conn.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) return close(conn);
      if (conn.buf.length < off + (masked ? 4 : 0) + len) return;
      const mask = masked ? conn.buf.subarray(off, off + 4) : null; off += masked ? 4 : 0;
      const payload = Buffer.from(conn.buf.subarray(off, off + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      conn.buf = conn.buf.subarray(off + len);
      if (op === 0x8) return close(conn);
      if (op === 0x9) { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); continue; }
      if (op === 0x1) { let m; try { m = JSON.parse(payload.toString()); } catch { continue; } onMessage(conn, m); }
    }
  });
  socket.on('close', () => close(conn));
  socket.on('error', () => close(conn));
});
function close(conn) {
  if (!conn.open) return;
  conn.open = false; hosts.delete(conn); pads.delete(conn);
  try { conn.socket.end(); } catch {}
}

function onMessage(conn, m) {
  if (!m || typeof m !== 'object') return;
  try {
    if (m.t === 'host') { hosts.add(conn); conn.send({ t: 'hello', width: game.snapshot({ withFood: false }).width, joinUrls: addresses() }); conn.send(game.snapshot()); return; }
    if (m.t === 'join') {
      const p = game.join(m.design, typeof m.token === 'string' ? m.token : null);
      for (const other of pads) if (other !== conn && other.player === p) close(other);   // one controller per cell
      conn.player = p; pads.add(conn);
      conn.send({ t: 'welcome', id: p.id, token: p.token, design: p.design, dna: Math.floor(p.dna), alive: !!p.cell });
      return;
    }
    const p = conn.player;
    if (!p || !game.players.has(p.token)) return conn.send({ t: 'error', error: 'Your cell has left the pond. Join again.', rejoin: true });
    p.lastSeen = Date.now();
    if (m.t === 'in') game.input(p, m);
    else if (m.t === 'ab') game.ability(p, m.a);
    else if (m.t === 'spawn') game.spawn(p);
    else if (m.t === 'design') { game.evolve(p, m.design || {}); conn.send({ t: 'designResult', ok: true, design: p.design, dna: Math.floor(p.dna) }); if (!p.cell) game.spawn(p); }
    else if (m.t === 'leave') { game.leave(p); conn.player = null; }
    else if (m.t === 'hatch') game.hatch(p);
    else if (m.t === 'upgrade') { const lv = game.upgrade(p, String(m.key)); conn.send({ t: 'toast', text: `Upgraded to level ${lv}!` }); }
    else if (m.t === 'mode') game.setBroodMode(p, m.mode);
    else if (m.t === 'mutate') game.mutate(p, String(m.key));
  } catch (error) {
    conn.send({ t: m.t === 'design' ? 'designResult' : 'error', ok: false, error: error.message });
  }
}

let tick = 0;
const timer = setInterval(() => {
  game.tick(TICK);
  if (hosts.size) { const s = JSON.stringify(game.snapshot({ withFood: tick % 3 === 0 })); for (const h of hosts) h.send(s); }
  game.flushEvents();
  for (const c of pads) {
    const p = c.player; if (!p) continue;
    p.lastSeen = Date.now();   // an open controller keeps its cell, even while in the editor
    while (p.notices.length) c.send(p.notices.shift());
    if (tick % 5 === 0) c.send(game.status(p));
  }
  tick++;
}, TICK * 1000);

server.listen(port, '0.0.0.0', () => {
  console.log(`\nTIDAL CELLS\nMain screen: http://localhost:${port}\nPhone controllers (same Wi-Fi):\n${addresses().join('\n')}\nKeep this window open. Press Ctrl+C to stop.\n`);
});
server.on('error', (error) => { console.error(error.message); clearInterval(timer); process.exitCode = 1; });
function stop() { clearInterval(timer); for (const c of [...hosts, ...pads]) close(c); server.close(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
