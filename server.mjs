import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Game, design } from './game.mjs';

const port = Number(process.env.PORT || 3000);
const game = new Game(), streams = new Set();
const routes = { '/': ['index.html', 'text/html'], '/play': ['play.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/render.js': ['render.js', 'text/javascript'], '/host.js': ['host.js', 'text/javascript'], '/controller.js': ['controller.js', 'text/javascript'] };
const isPrivate = address => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);
const addresses = () => [...new Set(Object.values(networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address))]
  .sort((a, b) => Number(isPrivate(b)) - Number(isPrivate(a)))
  .map(address => `http://${address}:${port}/play`);
function json(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); }
async function body(req) {
  let text = '';
  for await (const chunk of req) { text += chunk; if (Buffer.byteLength(text) > 4096) throw new Error('Request is too large.'); }
  const value = JSON.parse(text || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.');
  return value;
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && routes[url.pathname]) {
      const [file, type] = routes[url.pathname];
      const data = await readFile(fileURLToPath(new URL(`./public/${file}`, import.meta.url)));
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' }); return res.end(data);
    }
    if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, { joinUrls: addresses(), maxPlayers: 8 });
    if (req.method === 'GET' && url.pathname === '/api/state') return json(res, 200, game.snapshot());
    if (req.method === 'GET' && url.pathname === '/events') {
      if (streams.size >= 40) return json(res, 503, { error: 'Too many connections.' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify(game.snapshot())}\n\n`); streams.add(res);
      req.on('close', () => streams.delete(res)); return;
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(res, 403, { error: 'Use the same game address to join.' });
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Expected JSON.' });
      const value = await body(req);
      if (url.pathname === '/api/join') { const p = game.join(value.design, value.token); return json(res, 200, { id: p.id, token: p.token }); }
      const p = game.players.get(value.token);
      if (!p) return json(res, 401, { error: 'Your cell has left the pond. Join again.' });
      p.lastSeen = Date.now();
      if (url.pathname === '/api/input') game.input(p, value);
      else if (url.pathname === '/api/design') Object.assign(p, design(value.design));
      else if (url.pathname === '/api/upgrade') game.upgrade(p, value.part);
      else if (url.pathname === '/api/leave') game.players.delete(p.token);
      else return json(res, 404, { error: 'Not found.' });
      return json(res, 200, { ok: true });
    }
    json(res, 404, { error: 'Not found.' });
  } catch (error) { if (!res.headersSent) json(res, 400, { error: error.message }); else res.end(); }
});
const timer = setInterval(() => {
  game.tick(.05);
  const data = `data: ${JSON.stringify(game.snapshot())}\n\n`;
  for (const stream of streams) { if (stream.writableLength > 100000) { stream.destroy(); streams.delete(stream); } else stream.write(data); }
}, 50);
server.listen(port, '0.0.0.0', () => {
  console.log(`\nTIDAL CELLS\nMain screen: http://localhost:${port}\nPhone controllers (same Wi-Fi):\n${addresses().join('\n')}\nKeep this window open. Press Ctrl+C to stop.\n`);
});
server.on('error', error => { console.error(error.message); clearInterval(timer); process.exitCode = 1; });
function stop() { clearInterval(timer); for (const stream of streams) stream.end(); server.close(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
