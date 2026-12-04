// Big screen: draws the shared pond. The server runs the game.
import { radiusFor, TIERS } from './parts.js';
import { drawCell } from './render.js';

const cv = document.querySelector('#world'), ctx = cv.getContext('2d');
const mini = document.querySelector('#minimap'), mctx = mini.getContext('2d');
const connection = document.querySelector('#connection');
let W = 5200, H = 5200, dpr = 1;
const cells = new Map();
let food = [], clouds = [], toxins = [], shots = [], fx = [];
const bannerEl = document.querySelector('#banner');
let bannerText = null, round = null;
const roundEl = document.querySelector('#roundHud');
const cam = { x: 2600, y: 2600, zoom: 0.3 };
const specks = Array.from({ length: 220 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.6, r: Math.random() * 2 + 0.5 }));

function resize() { dpr = devicePixelRatio || 1; cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
addEventListener('resize', resize); resize();

// ---------- network ----------
function connect() {
  const ws = new WebSocket(`ws://${location.host}`);
  ws.onopen = () => { connection.textContent = 'Pond is live'; connection.classList.remove('offline'); ws.send(JSON.stringify({ t: 'host' })); };
  ws.onclose = () => { connection.textContent = 'Reconnecting…'; connection.classList.add('offline'); setTimeout(connect, 1000); };
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.t === 's') onState(m); else if (m.t === 'hello') showJoin(m.joinUrls); };
}
connect();

function showJoin(urls) {
  const list = document.querySelector('#joinUrls'); list.replaceChildren();
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) urls = [`${location.origin}/play`];
  if (!urls.length) { list.textContent = 'Connect this computer to Wi-Fi to show its phone address.'; return; }
  for (const url of urls) { const a = document.createElement('a'); a.href = url; a.textContent = url.replace('http://', ''); list.append(a); }
}

let lastUi = 0;
function onState(m) {
  W = m.width; H = m.height;
  const seen = new Set();
  for (const [id, x, y, angle, mass, color, name, parts, hp, human, boost, hurt, shape, tier, shield, flags, look] of m.c) {
    seen.add(id);
    let c = cells.get(id);
    if (!c) { c = { id, rx: x, ry: y, rang: angle, rmass: mass, seed: Math.random() * 100 }; cells.set(id, c); }
    Object.assign(c, { tx: x, ty: y, tang: angle, tmass: mass, color, name, parts, hp, human, boost, hurt, shape, tier, shield, look: look || null, follower: flags & 1, boss: flags & 2, poison: flags & 4, frenzy: flags & 8, bot: !human && !(flags & 1) });
  }
  for (const id of cells.keys()) if (!seen.has(id)) cells.delete(id);
  if (m.f) food = m.f;
  round = m.round; renderRound(m.round);
  clouds = m.cl; toxins = m.tx; shots = m.sh || [];
  if (m.banner !== bannerText) { bannerText = m.banner; bannerEl.textContent = m.banner || ''; bannerEl.classList.toggle('on', !!m.banner); if (m.banner) blip(330, 0.5, 'triangle', 0.06, 200); }
  for (const e of m.e) effect(e);
  if (performance.now() - lastUi > 250) { lastUi = performance.now(); ui(m); }
}

let lastMode = null;
function renderRound(r) {
  if (!r) return;
  if (r.mode !== lastMode) {
    if (r.mode === 'over' && r.winner) { for (let i = 0; i < 160; i++) { const a = Math.random() * 6.28, s = 200 + Math.random() * 700; fx.push({ x: cam.x, y: cam.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 2.5, max: 2.5, color: i % 2 ? r.winner.color : '#f5e681', r: 6 + Math.random() * 8 }); } [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'triangle', 0.08), i * 150)); }
    if (r.mode === 'round') blip(392, 0.6, 'sawtooth', 0.05, 200);
    lastMode = r.mode;
  }
  const mm = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  let text = '';
  if (r.mode === 'free') text = 'FREE SWIM · 2 players start a species war';
  else if (r.mode === 'countdown') text = `SPECIES WAR IN ${r.countdown}`;
  else if (r.mode === 'round') text = `ROUND ${r.n} · ${r.species.filter((s) => s.alive).length} species left · ${mm(r.t)}${r.t > 240 ? ' · ☣ TIDE RISING' : ''}`;
  else text = r.winner ? `ROUND ${r.n} WINNER: ${r.winner.name}` : `ROUND ${r.n}: NO SURVIVORS`;
  roundEl.textContent = text;
  roundEl.style.borderColor = r.mode === 'over' && r.winner ? r.winner.color : '';
}

function ui(m) {
  document.querySelector('#count').textContent = `${m.pl.length} / 8`;
  document.querySelector('#joinPanel').classList.toggle('compact', m.pl.length > 0);
  const list = document.querySelector('#players'); list.replaceChildren();
  if (!m.pl.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'The water’s ready. Be the first to dive in.'; list.append(p); }
  for (const p of [...m.pl].sort((a, b) => b.mass - a.mass)) {
    const row = document.createElement('div'); row.className = 'player-row' + (p.alive ? '' : ' dead');
    const dot = document.createElement('i'); dot.style.background = p.color; dot.style.color = p.color;
    const text = document.createElement('div'), name = document.createElement('strong'), detail = document.createElement('small'), score = document.createElement('em');
    name.textContent = p.name; detail.textContent = p.extinct ? 'Extinct' : p.waiting ? 'Waiting for next round' : p.alive ? `${TIERS[p.tier].name} · ${p.kills} eaten${p.brood ? ` · brood ${p.brood}` : ''}${p.muts ? ` · ${p.muts} mut.` : ''}` : 'Designing or respawning…'; score.textContent = (p.wins ? `${p.wins}🏆 ` : '') + (p.alive ? p.mass : '–');
    text.append(name, detail); row.append(dot, text, score); list.append(row);
  }
  const lb = document.querySelector('#leaders'); lb.replaceChildren();
  m.lb.forEach(([name, mass, human, color], i) => {
    const row = document.createElement('div'); row.className = 'lb-row' + (human ? ' human' : '');
    const n = document.createElement('span'); n.textContent = `${i + 1}. ${name}`; if (human) n.style.color = color;
    const s = document.createElement('span'); s.textContent = mass; row.append(n, s); lb.append(row);
  });
}

// ---------- sound (made in the browser, no files) ----------
let actx = null, soundOn = true;
const soundBtn = document.querySelector('#sound');
addEventListener('pointerdown', () => { actx ||= new AudioContext(); }, { once: true });
soundBtn.onclick = () => { actx ||= new AudioContext(); soundOn = !soundOn; soundBtn.textContent = soundOn ? 'Sound on' : 'Sound off'; };
function blip(freq, dur, type = 'sine', vol = 0.06, slide = 0) {
  if (!actx || !soundOn) return;
  const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime;
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(actx.destination); o.start(); o.stop(t0 + dur);
}
function effect(e) {
  if (e.k === 'death' || e.k === 'eat') {
    for (let i = 0; i < 24; i++) { const a = Math.random() * 6.28, s = 60 + Math.random() * 220; fx.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.8, max: 0.8, color: e.color, r: 3 + Math.random() * 5 }); }
    blip(e.k === 'eat' ? 220 : 160, 0.35, 'triangle', 0.08, -120);
  } else if (e.k === 'zap') { fx.push({ ring: true, x: e.x, y: e.y, r: e.r, t: 0.4, max: 0.4, color: '#fff36b' }); blip(880, 0.2, 'square', 0.04, -600); }
  else if (e.k === 'evolve') { fx.push({ ring: true, x: e.x, y: e.y, r: 160, t: 1, max: 1, color: '#b6efad' }); blip(523, 0.15, 'sine', 0.07); setTimeout(() => blip(784, 0.25, 'sine', 0.07), 120); }
  else if (e.k === 'hatch') { fx.push({ ring: true, x: e.x, y: e.y, r: 60, t: 0.6, max: 0.6, color: e.color }); blip(660, 0.12, 'sine', 0.05, 300); }
  else if (e.k === 'frenzy') { fx.push({ ring: true, x: e.x, y: e.y, r: e.r, t: 0.7, max: 0.7, color: '#ff5e8a' }); blip(200, 0.4, 'sawtooth', 0.05, 300); }
  else if (e.k === 'hit') { for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; fx.push({ x: e.x, y: e.y, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, t: 0.3, max: 0.3, color: '#e0e0ff', r: 2 }); } blip(1200, 0.05, 'square', 0.02); }
  else if (e.k === 'jet') {
    for (let i = 0; i < 14; i++) { const a = e.a + Math.PI + (Math.random() - 0.5) * 0.8, s = 150 + Math.random() * 200; fx.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.5, max: 0.5, color: '#ff9f43', r: 3 }); }
    blip(300, 0.15, 'sawtooth', 0.03, 200);
  }
}

// ---------- camera: keep every player on screen ----------
function updateCamera(dt) {
  let list = [...cells.values()].filter((c) => c.human);
  const vw = innerWidth, vh = innerHeight;
  let x0 = 0, y0 = 0, x1 = W, y1 = H;
  if (list.length) {
    x0 = y0 = Infinity; x1 = y1 = -Infinity;
    for (const c of list) { const r = radiusFor(c.rmass) * 3 + 200; x0 = Math.min(x0, c.rx - r); y0 = Math.min(y0, c.ry - r); x1 = Math.max(x1, c.rx + r); y1 = Math.max(y1, c.ry + r); }
  }
  const z = Math.max(Math.min(vw / Math.max(x1 - x0, 950), vh / Math.max(y1 - y0, 950 * vh / vw)), Math.min(vw / W, vh / H) * 0.95);
  const k = 1 - Math.exp(-dt * 2.5);
  cam.x += ((x0 + x1) / 2 - cam.x) * k; cam.y += ((y0 + y1) / 2 - cam.y) * k; cam.zoom += (z - cam.zoom) * k;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000; last = now;
  const k = 1 - Math.exp(-dt * 18);
  for (const c of cells.values()) {
    c.rx += (c.tx - c.rx) * k; c.ry += (c.ty - c.ry) * k; c.rmass += (c.tmass - c.rmass) * k;
    const d = Math.atan2(Math.sin(c.tang - c.rang), Math.cos(c.tang - c.rang)); c.rang += d * k;
  }
  updateCamera(dt);
  const vw = innerWidth, vh = innerHeight, z = cam.zoom;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createRadialGradient(vw / 2, vh / 2, 50, vw / 2, vh / 2, Math.max(vw, vh));
  bg.addColorStop(0, '#0d3440'); bg.addColorStop(1, '#04141a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, vw, vh);
  ctx.fillStyle = 'rgba(182,239,173,.12)';
  for (const s of specks) {
    const x = ((s.x * vw * 2 - cam.x * z * s.z * 0.4) % vw + vw) % vw, y = ((s.y * vh * 2 - cam.y * z * s.z * 0.4 + Math.sin(t * 0.3 + s.x * 10) * 8) % vh + vh) % vh;
    ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.28); ctx.fill();
  }
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (vw / 2 - cam.x * z), dpr * (vh / 2 - cam.y * z));
  ctx.strokeStyle = 'rgba(182,239,173,.05)'; ctx.lineWidth = 2 / z;
  for (let x = 0; x <= W; x += 260) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 260) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(182,239,173,.45)'; ctx.lineWidth = 6 / z; ctx.strokeRect(0, 0, W, H);

  if (round && round.zone && round.zone[2] < Math.hypot(W, H) / 2) {
    const [zx, zy, zr] = round.zone;
    ctx.save(); ctx.beginPath(); ctx.rect(-W, -H, W * 3, H * 3); ctx.arc(zx, zy, zr, 0, 6.28, true);
    ctx.fillStyle = `rgba(120,200,60,${0.16 + 0.05 * Math.sin(t * 3)})`; ctx.fill('evenodd'); ctx.restore();
    ctx.strokeStyle = '#9be36b'; ctx.lineWidth = 8 / z; ctx.setLineDash([30 / z, 20 / z]); ctx.beginPath(); ctx.arc(zx, zy, zr, 0, 6.28); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = 'rgba(155,227,107,.18)';
  for (const [x, y, r] of toxins) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill(); }
  for (const [x, y, r, life] of clouds) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(60,30,110,${Math.min(0.75, life / 2)})`); g.addColorStop(1, 'rgba(60,30,110,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill();
  }
  ctx.globalAlpha = 0.85;
  for (const [id, x, y, kind, v] of food) {
    ctx.fillStyle = kind ? '#ff799c' : '#8ef0a0';
    ctx.beginPath(); ctx.arc(x + Math.sin(t * 2 + id) * 1.5, y, 3 + v * 1.6, 0, 6.28); ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = '#e0e0ff'; ctx.lineWidth = 3;
  for (const [x, y, a] of shots) { ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 16, y - Math.sin(a) * 16); ctx.lineTo(x, y); ctx.stroke(); }
  const list = [...cells.values()].sort((a, b) => b.rmass - a.rmass);
  // brood: faint ring in the leader's color so you can tell whose they are
  for (const c of list) if (c.follower) { ctx.strokeStyle = c.frenzy ? '#ff5e8a' : c.color; ctx.globalAlpha = 0.6; ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.arc(c.rx, c.ry, radiusFor(c.rmass) * 1.35, 0, 6.28); ctx.stroke(); ctx.globalAlpha = 1; }
  for (const c of list) drawCell(ctx, { ...c, x: c.rx, y: c.ry, angle: c.rang, mass: c.rmass }, t);
  // labels on top
  ctx.textAlign = 'center';
  for (const c of list) {
    const r = radiusFor(c.rmass);
    if (c.follower || (!c.human && !c.boss && r * z < 9)) continue;
    const size = Math.max(12, r * 0.38 * z) / z, ny = c.ry - r * 1.3 - 6 / z;
    ctx.font = `600 ${size}px Inter, Segoe UI, sans-serif`;
    ctx.lineWidth = 3 / z; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.fillStyle = c.boss ? '#ff799c' : c.human ? '#fff' : 'rgba(255,255,255,.5)';
    const label = c.human ? `${c.name} · ${TIERS[c.tier].name}` : c.name;
    ctx.strokeText(label, c.rx, ny); ctx.fillText(label, c.rx, ny);
    if (c.hp < 0.99 || c.boss) { const w = r * 1.4, h = 5 / z; ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(c.rx - w / 2, ny + 4 / z, w, h); ctx.fillStyle = c.hp > 0.4 ? '#b6efad' : '#ff799c'; ctx.fillRect(c.rx - w / 2, ny + 4 / z, w * c.hp, h); }
  }
  for (const p of fx) {
    p.t -= dt; const a = Math.max(0, p.t / p.max); ctx.globalAlpha = a;
    if (p.ring) { ctx.strokeStyle = p.color; ctx.lineWidth = 6 / z; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.1 - a * 0.6), 0, 6.28); ctx.stroke(); }
    else { p.x += p.vx * dt; p.y += p.vy * dt; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.28); ctx.fill(); }
  }
  ctx.globalAlpha = 1; fx = fx.filter((p) => p.t > 0);
  drawMinimap();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function drawMinimap() {
  const s = mini.width;
  mctx.clearRect(0, 0, s, s);
  mctx.fillStyle = 'rgba(10,39,48,.85)'; mctx.fillRect(0, 0, s, s);
  for (const c of cells.values()) {
    mctx.fillStyle = c.boss ? '#ff799c' : c.human || c.follower ? c.color : 'rgba(228,244,237,.3)';
    mctx.beginPath(); mctx.arc(c.rx / W * s, c.ry / H * s, c.boss ? 6 : c.human ? 4 : c.follower ? 2 : 1.5 + Math.min(3, c.rmass / 80), 0, 6.28); mctx.fill();
  }
  const vw = innerWidth / cam.zoom, vh = innerHeight / cam.zoom;
  mctx.strokeStyle = 'rgba(182,239,173,.6)';
  mctx.strokeRect((cam.x - vw / 2) / W * s, (cam.y - vh / 2) / H * s, vw / W * s, vh / H * s);
}

document.querySelector('#fullscreen').onclick = async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { connection.textContent = 'Use your browser’s full screen option'; }
};
