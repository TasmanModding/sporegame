// Tidal Cells game simulation. Pure logic, no networking, so it can be tested directly.
import { randomUUID } from 'node:crypto';
import { PARTS, TIERS, tierFor, radiusFor } from './public/parts.js';

export const WIDTH = 5200, HEIGHT = 5200, MAX_PLAYERS = 8;
export const START_MASS = 20, START_DNA = 14, RESPAWN_MS = 3000;
export const COLORS = ['#72efc1', '#ffb86c', '#b497ff', '#ff799c', '#7ad5ff', '#f5e681', '#c3ff6b', '#ff6b6b'];
const PLANT_TARGET = 1300, MEAT_TARGET = 160, BOT_TARGET = 18;
const DECAY = 0.01;    // big cells slowly burn mass, so nobody stays on top forever
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };

export function design(value = {}) {
  const parts = [];
  if (Array.isArray(value.parts)) for (const p of value.parts.slice(0, 7)) {
    if (p && Object.hasOwn(PARTS, p.type) && Number.isFinite(p.a)) parts.push({ type: p.type, a: clamp(p.a, -Math.PI, Math.PI) });
  }
  return {
    name: String(value.name || 'Little cell').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 16) || 'Little cell',
    color: COLORS.includes(value.color) ? value.color : COLORS[0],
    shape: clamp(Math.floor(Number(value.shape) || 0), 0, 3),
    parts,
  };
}
export const designCost = (parts) => parts.reduce((s, p) => s + PARTS[p.type].cost, 0);
const countParts = (c, type) => c.parts.reduce((n, p) => n + (p.type === type), 0);

const BOT_NAMES = ['Glim', 'Ooze', 'Pip', 'Vorp', 'Squib', 'Nub', 'Zell', 'Blot', 'Mire', 'Fizz', 'Wob', 'Grub', 'Plink', 'Drub', 'Quill', 'Snib', 'Toff', 'Yarl'];

export class Game {
  constructor({ bots = 10 } = {}) {
    this.players = new Map();   // token -> player (DNA, design, link to their cell)
    this.cells = [];            // every living cell: players, wild organisms and decoy buds
    this.food = []; this.clouds = []; this.toxins = []; this.events = [];
    this.nextId = 1; this.time = 0; this.now = Date.now(); this.autoBots = bots > 0;
    for (let i = 0; i < bots; i++) this.spawnBot();
    if (this.autoBots) { for (let i = 0; i < PLANT_TARGET; i++) this.spawnFood('plant'); for (let i = 0; i < MEAT_TARGET; i++) this.spawnFood('meat'); }
  }

  // ---------- spawning ----------
  spawnFood(kind, x, y, v) {
    const f = { id: this.nextId++, kind, x: x ?? rnd(40, WIDTH - 40), y: y ?? rnd(40, HEIGHT - 40), v: v ?? rnd(0.8, 1.6), vx: 0, vy: 0 };
    this.food.push(f); return f;
  }
  makeCell(o) {
    const c = {
      id: this.nextId++, name: o.name || 'cell', color: o.color || COLORS[0], shape: o.shape ?? 0,
      bot: !!o.bot, bud: !!o.bud, playerToken: o.playerToken || null, owner: o.owner || null, life: o.life || 0,
      x: o.x ?? rnd(200, WIDTH - 200), y: o.y ?? rnd(200, HEIGHT - 200), vx: 0, vy: 0, angle: rnd(0, Math.PI * 2),
      mass: o.mass ?? START_MASS, hp: 0, parts: (o.parts || [{ type: 'sieve', a: 0 }]).map((p) => ({ ...p })),
      cd: {}, input: { x: 0, y: 0, boost: false }, hurt: 0, shield: 0, score: 0, kills: 0, boosting: false, shed: 0, ai: { tx: 0, ty: 0, t: 0 },
    };
    c.tier = tierFor(c.mass);
    this.recompute(c); c.hp = c.maxHp;
    this.cells.push(c); return c;
  }
  recompute(c) {
    const n = (t) => countParts(c, t);
    c.eatsPlant = n('sieve') > 0; c.eatsMeat = n('fang') > 0;
    if (!c.eatsPlant && !c.eatsMeat) c.eatsPlant = true;
    c.speedMul = (1 + 0.18 * n('whip')) * Math.pow(0.94, n('plate'));
    c.accel = 5 + 3 * n('cilia');
    c.armor = Math.pow(0.75, n('plate'));
    c.magnet = 70 * n('feeler');
    c.maxHp = 60 + c.mass * 0.9 + 40 * n('vacuole');
    c.regen = 2 + 3 * n('vacuole');
    c.actives = [...new Set(c.parts.filter((p) => PARTS[p.type].kind === 'active').map((p) => p.type))];
    for (const a of c.actives) c.cd[a] ??= 0;
  }
  spawnBot() {
    const mass = Math.random() < 0.6 ? rnd(12, 40) : rnd(40, 160), t = tierFor(mass), hunter = Math.random() < 0.4;
    const parts = [{ type: hunter ? 'fang' : 'sieve', a: 0 }];
    if (Math.random() < 0.25) parts.push({ type: hunter ? 'sieve' : 'fang', a: 0.4 });
    const pool = Object.keys(PARTS).filter((k) => PARTS[k].kind !== 'mouth' && PARTS[k].tier <= t);
    const extra = Math.floor(rnd(0, TIERS[t].slots - parts.length));
    for (let i = 0; i < extra; i++) { const type = pool[Math.floor(Math.random() * pool.length)]; parts.push({ type, a: type === 'whip' || type === 'jet' ? Math.PI : rnd(-2.6, 2.6) }); }
    return this.makeCell({ bot: true, name: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)], color: '#8aa9ad', mass, parts, shape: Math.floor(rnd(0, 4)) });
  }

  // ---------- players ----------
  join(value, token, now = Date.now()) {
    if (token && this.players.has(token)) { const p = this.players.get(token); p.lastSeen = now; return p; }
    if (this.players.size >= MAX_PLAYERS) throw new Error('The pond is full. Up to 8 players can join.');
    const d = design(value);
    const fits = d.parts.length && d.parts.length <= TIERS[0].slots && d.parts.every((p) => PARTS[p.type].tier === 0) && designCost(d.parts) <= START_DNA;
    if (!fits) d.parts = [{ type: 'sieve', a: 0 }];
    const p = { id: randomUUID(), token: randomUUID(), dna: START_DNA - designCost(d.parts), design: d, cell: null, deadUntil: 0, lastSeen: now, lastInput: now, best: 0, notices: [] };
    this.players.set(p.token, p);
    return p;
  }
  leave(p) { if (p.cell) p.cell.dead = true; p.cell = null; this.players.delete(p.token); }
  spawn(p, now = Date.now()) {
    if (p.cell || now < p.deadUntil) return false;
    let best = { x: WIDTH / 2, y: HEIGHT / 2 }, bestD = -1;
    for (let i = 0; i < 12; i++) {
      const x = rnd(300, WIDTH - 300), y = rnd(300, HEIGHT - 300);
      let d = Infinity; for (const o of this.cells) if (o.mass > 40 || o.eatsMeat) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    // you start small again, so parts from bigger stages come off and half their DNA comes back
    const keep = p.design.parts.filter((q) => PARTS[q.type].tier === 0).slice(0, TIERS[0].slots);
    p.dna += Math.floor((designCost(p.design.parts) - designCost(keep)) / 2);
    p.design.parts = keep;
    p.cell = this.makeCell({ ...p.design, ...best, playerToken: p.token, mass: START_MASS });
    p.cell.shield = 3;
    p.lastInput = now;
    return true;
  }
  input(p, value, now = Date.now()) {
    let x = clamp(Number(value.x), -1, 1), y = clamp(Number(value.y), -1, 1);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    p.lastSeen = now; p.lastInput = now;
    if (p.cell) p.cell.input = { x, y, boost: value.b === true || value.b === 1 };
  }
  // Apply a new body design. Adding parts costs DNA; removing refunds half.
  evolve(p, value) {
    const d = design(value), c = p.cell, tier = c ? c.tier : 0;
    if (d.parts.length > TIERS[tier].slots) throw new Error(`Only ${TIERS[tier].slots} part slots at your size.`);
    for (const q of d.parts) if (PARTS[q.type].tier > tier) throw new Error(`${PARTS[q.type].name} unlocks at ${TIERS[PARTS[q.type].tier].name}.`);
    if (!d.parts.some((q) => PARTS[q.type].kind === 'mouth')) throw new Error('Your cell needs a mouth to eat.');
    const newCost = designCost(d.parts), oldCost = designCost(p.design.parts);
    const price = newCost > oldCost ? newCost - oldCost : -Math.floor((oldCost - newCost) / 2);
    if (price > p.dna) throw new Error(`You need ${price} DNA.`);
    p.dna -= price; p.design = d;
    if (c) {
      Object.assign(c, { name: d.name, color: d.color, shape: d.shape, parts: d.parts.map((q) => ({ ...q })) });
      const frac = c.hp / c.maxHp; this.recompute(c); c.hp = frac * c.maxHp;
      this.events.push({ k: 'evolve', x: c.x, y: c.y });
    }
    return p;
  }
  ability(p, a) { return p.cell ? this.useAbility(p.cell, String(a)) : false; }

  useAbility(c, a) {
    if (!c.actives.includes(a) || c.cd[a] > 0) return false;
    c.cd[a] = PARTS[a].cd;
    const r = radiusFor(c.mass);
    if (a === 'jet') {
      c.vx += Math.cos(c.angle) * 900; c.vy += Math.sin(c.angle) * 900;
      this.events.push({ k: 'jet', x: c.x, y: c.y, a: c.angle });
    } else if (a === 'murk') {
      this.clouds.push({ x: c.x - Math.cos(c.angle) * r * 1.5, y: c.y - Math.sin(c.angle) * r * 1.5, r: 90 + r * 1.6, t: 5, owner: c.id });
    } else if (a === 'zap') {
      const R = r * 2.6 + 60;
      for (const o of this.cells) if (o !== c && !o.dead && o.owner !== c.id && Math.hypot(o.x - c.x, o.y - c.y) < R + radiusFor(o.mass)) this.damage(o, 22 + c.mass * 0.08, c);
      this.events.push({ k: 'zap', x: c.x, y: c.y, r: R });
    } else if (a === 'split') {
      if (c.mass < 30) { c.cd[a] = 1; return false; }
      const m = c.mass * 0.2; c.mass -= m;
      const ang = c.angle + (Math.random() < 0.5 ? 1 : -1) * 1.2;
      const b = this.makeCell({ bud: true, name: c.name, color: c.color, shape: c.shape, mass: m, parts: c.parts.filter((q) => PARTS[q.type].kind !== 'active'), x: c.x, y: c.y, life: 8, owner: c.id });
      b.vx = Math.cos(ang) * 600; b.vy = Math.sin(ang) * 600; b.angle = ang; b.input = { x: Math.cos(ang), y: Math.sin(ang), boost: false };
    }
    return true;
  }

  // ---------- combat ----------
  damage(c, amt, src) {
    if (c.dead || c.shield > 0) return;
    c.hp -= amt * c.armor; c.hurt = 0.25;
    if (c.hp <= 0) this.kill(c, src);
  }
  kill(c, killer, eaten = false) {
    if (c.dead) return;
    c.dead = true;
    const r = radiusFor(c.mass);
    if (eaten) this.events.push({ k: 'eat', x: c.x, y: c.y, color: c.color });
    else {
      const chunks = clamp(Math.round(c.mass / 4), 3, 40);
      for (let i = 0; i < chunks; i++) {
        const a = rnd(0, Math.PI * 2), d = rnd(0, r), f = this.spawnFood('meat', c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, (c.mass * 0.7) / chunks);
        f.vx = Math.cos(a) * rnd(40, 160); f.vy = Math.sin(a) * rnd(40, 160);
      }
      this.events.push({ k: 'death', x: c.x, y: c.y, r, color: c.color });
    }
    if (killer && !killer.dead && !c.bud) { killer.kills++; killer.score += Math.round(c.mass); }
    if (c.playerToken) {
      const p = this.players.get(c.playerToken);
      if (p && p.cell === c) {
        p.cell = null; p.deadUntil = this.now + RESPAWN_MS; p.best = Math.max(p.best, Math.round(c.score));
        p.notices.push({ t: 'died', by: killer ? killer.name : null, score: Math.round(c.score), mass: Math.round(c.mass) });
      }
    }
  }
  gain(c, m) {
    const before = c.tier;
    c.mass += m; c.score += m; c.tier = tierFor(c.mass);
    const p = c.playerToken && this.players.get(c.playerToken);
    if (!p) return;
    p.dna += m * 0.35;
    if (c.tier > before) { this.events.push({ k: 'evolve', x: c.x, y: c.y }); p.notices.push({ t: 'tierUp', tier: c.tier }); }
  }
  hitWith(att, def, dir, dt) {
    for (const p of att.parts) {
      if (p.type !== 'thorn' && p.type !== 'fang') continue;
      if (Math.abs(angDiff(dir, att.angle + p.a)) > 0.75) continue;
      this.damage(def, (p.type === 'thorn' ? 40 : 28) * (1 + att.mass / 150) * dt, att);
      if (p.type === 'thorn') { def.vx += Math.cos(dir) * 2600 * dt; def.vy += Math.sin(dir) * 2600 * dt; }
      if (def.dead) return;
    }
  }

  // ---------- simulation ----------
  tick(dt, now = Date.now()) {
    dt = clamp(dt, 0, 0.1); this.time += dt; this.now = now;
    for (const p of [...this.players.values()]) {
      if (now - p.lastSeen > 120000) { this.leave(p); continue; }
      if (p.cell && now - p.lastInput > 350) p.cell.input = { x: 0, y: 0, boost: false };
    }
    if (this.autoBots) {
      const humans = this.cells.filter((c) => c.playerToken).length, bots = this.cells.filter((c) => c.bot).length;
      if (bots < Math.max(6, BOT_TARGET - humans * 2) && Math.random() < 0.05) this.spawnBot();
      let plants = 0; for (const f of this.food) if (f.kind === 'plant') plants++;
      for (let i = plants; i < PLANT_TARGET && i < plants + 8; i++) this.spawnFood('plant');
      const meat = this.food.length - plants;
      if (meat < MEAT_TARGET && Math.random() < 0.5) this.spawnFood('meat');
    }

    // spatial grid for food lookups
    const G = 200, gw = Math.ceil(WIDTH / G), gh = Math.ceil(HEIGHT / G), grid = new Array(gw * gh);
    for (const f of this.food) {
      if (f.vx || f.vy) { f.x = clamp(f.x + f.vx * dt, 5, WIDTH - 5); f.y = clamp(f.y + f.vy * dt, 5, HEIGHT - 5); f.vx *= 0.9; f.vy *= 0.9; if (Math.abs(f.vx) + Math.abs(f.vy) < 2) f.vx = f.vy = 0; }
      const k = clamp(Math.floor(f.x / G), 0, gw - 1) + clamp(Math.floor(f.y / G), 0, gh - 1) * gw;
      (grid[k] ||= []).push(f);
    }

    for (const c of this.cells) {
      if (c.dead) continue;
      if (c.bot) this.botThink(c, dt);
      if (c.bud && (c.life -= dt) <= 0) { c.dead = true; for (let i = 0; i < 4; i++) this.spawnFood('meat', c.x + rnd(-10, 10), c.y + rnd(-10, 10), c.mass / 4); continue; }
      const r = radiusFor(c.mass);
      c.tier = tierFor(c.mass);
      for (const k in c.cd) c.cd[k] = Math.max(0, c.cd[k] - dt);
      c.hurt = Math.max(0, c.hurt - dt); c.shield = Math.max(0, c.shield - dt);

      const { x: ix, y: iy } = c.input, mag = Math.min(1, Math.hypot(ix, iy));
      let slow = 1; for (const cl of this.clouds) if (cl.owner !== c.id && Math.hypot(cl.x - c.x, cl.y - c.y) < cl.r) slow = 0.5;
      c.boosting = c.input.boost && c.mass > 14 && mag > 0.2;
      const top = 330 * Math.pow(c.mass / 20, -0.22) * c.speedMul * slow * (c.boosting ? 1.75 : 1);
      const k = 1 - Math.exp(-c.accel * dt);
      c.vx += (ix * top - c.vx) * k; c.vy += (iy * top - c.vy) * k;
      c.x = clamp(c.x + c.vx * dt, r, WIDTH - r); c.y = clamp(c.y + c.vy * dt, r, HEIGHT - r);
      if (mag > 0.15) c.angle += angDiff(Math.atan2(iy, ix), c.angle) * Math.min(1, dt * (4 + 2 * countParts(c, 'cilia')));

      // boosting sheds mass behind you, like a trail other cells can eat
      if (c.boosting) {
        const loss = (2.5 + c.mass * 0.012) * dt; c.mass -= loss; c.shed += loss;
        if (c.shed > 1.5) {
          const bx = c.x - Math.cos(c.angle) * r, by = c.y - Math.sin(c.angle) * r;
          this.spawnFood('plant', bx + rnd(-4, 4), by + rnd(-4, 4), c.shed * 0.8);
          if (countParts(c, 'bile')) this.toxins.push({ x: bx, y: by, t: 3, owner: c.id, r: 14 + r * 0.25 });
          c.shed = 0;
        }
      }
      if (c.mass > 30) c.mass -= (c.mass - 30) * DECAY * dt;
      c.maxHp = 60 + c.mass * 0.9 + 40 * countParts(c, 'vacuole');
      c.hp = Math.min(c.maxHp, c.hp + c.regen * dt);

      const reach = r + 4, mg = c.magnet;
      const gx0 = clamp(Math.floor((c.x - r - mg) / G), 0, gw - 1), gx1 = clamp(Math.floor((c.x + r + mg) / G), 0, gw - 1);
      const gy0 = clamp(Math.floor((c.y - r - mg) / G), 0, gh - 1), gy1 = clamp(Math.floor((c.y + r + mg) / G), 0, gh - 1);
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) for (const f of grid[gx + gy * gw] || []) {
        if (f.eaten || !(f.kind === 'plant' ? c.eatsPlant : c.eatsMeat)) continue;
        const d = Math.hypot(f.x - c.x, f.y - c.y);
        if (d < reach) { f.eaten = true; this.gain(c, f.v * (c.eatsPlant && c.eatsMeat ? 0.8 : 1) * (f.kind === 'meat' ? 1.3 : 1)); }
        else if (mg && d < reach + mg) { f.x += (c.x - f.x) / d * 220 * dt; f.y += (c.y - f.y) / d * 220 * dt; }
      }
    }
    this.food = this.food.filter((f) => !f.eaten);

    // cell against cell: swallow, push apart, thorns and fangs
    const live = this.cells.filter((c) => !c.dead);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (a.dead || b.dead || a.owner === b.id || b.owner === a.id) continue;
      const ra = radiusFor(a.mass), rb = radiusFor(b.mass), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d > ra + rb) continue;
      const [big, small, rbig, rsmall] = a.mass >= b.mass ? [a, b, ra, rb] : [b, a, rb, ra];
      if (big.eatsMeat && big.mass > small.mass * 1.2 && d < rbig - rsmall * 0.3 && !(small.shield > 0)) {
        this.gain(big, small.mass * 0.65 + 2); this.kill(small, big, true); continue;
      }
      const overlap = ra + rb - d, nx = dx / d, ny = dy / d, wa = b.mass / (a.mass + b.mass);
      a.x -= nx * overlap * wa; a.y -= ny * overlap * wa; b.x += nx * overlap * (1 - wa); b.y += ny * overlap * (1 - wa);
      this.hitWith(a, b, Math.atan2(dy, dx), dt); this.hitWith(b, a, Math.atan2(-dy, -dx), dt);
    }

    for (const cl of this.clouds) cl.t -= dt;
    this.clouds = this.clouds.filter((c) => c.t > 0);
    for (const t of this.toxins) {
      t.t -= dt;
      for (const c of live) if (!c.dead && c.id !== t.owner && Math.hypot(c.x - t.x, c.y - t.y) < radiusFor(c.mass) + t.r) this.damage(c, 14 * dt, this.cells.find((o) => o.id === t.owner));
    }
    this.toxins = this.toxins.filter((t) => t.t > 0).slice(-600);
    this.cells = this.cells.filter((c) => !c.dead);
  }

  botThink(c, dt) {
    c.ai.t -= dt;
    const r = radiusFor(c.mass);
    let fx = 0, fy = 0, threat = null, td = Infinity, prey = null, pd = Infinity;
    for (const o of this.cells) {
      if (o === c || o.dead) continue;
      const d = Math.hypot(o.x - c.x, o.y - c.y); if (d > 600) continue;
      if (o.eatsMeat && o.mass > c.mass * 1.2 && d < td) { threat = o; td = d; }
      if (c.eatsMeat && c.mass > o.mass * 1.25 && d < pd) { prey = o; pd = d; }
    }
    const has = (a) => c.actives.includes(a);
    if (threat && td < 320 + r) {
      fx = c.x - threat.x; fy = c.y - threat.y; c.input.boost = td < 180 + r && c.mass > 25;
      if (has('murk')) this.useAbility(c, 'murk');
      if (has('jet') && td < 150 + r) this.useAbility(c, 'jet');
      if (has('split') && td < 160 + r) this.useAbility(c, 'split');
    } else if (prey) {
      fx = prey.x - c.x; fy = prey.y - c.y; c.input.boost = pd < 200 && c.mass > 40 && Math.random() < 0.5;
      if (has('zap') && pd < r * 2.5 + 60) this.useAbility(c, 'zap');
      if (has('jet') && pd < 220) this.useAbility(c, 'jet');
    } else {
      c.input.boost = false;
      if (c.ai.t <= 0) {
        c.ai.t = rnd(1, 3);
        let best = null, bd = Infinity;
        for (let i = 0; i < 40 && this.food.length; i++) {
          const f = this.food[Math.floor(Math.random() * this.food.length)];
          if (!(f.kind === 'plant' ? c.eatsPlant : c.eatsMeat)) continue;
          const d = Math.hypot(f.x - c.x, f.y - c.y); if (d < bd) { bd = d; best = f; }
        }
        c.ai.tx = best ? best.x : rnd(200, WIDTH - 200); c.ai.ty = best ? best.y : rnd(200, HEIGHT - 200);
      }
      fx = c.ai.tx - c.x; fy = c.ai.ty - c.y; if (Math.hypot(fx, fy) < 20) c.ai.t = 0;
    }
    if (c.x < 150) fx += 200; if (c.x > WIDTH - 150) fx -= 200; if (c.y < 150) fy += 200; if (c.y > HEIGHT - 150) fy -= 200;
    const m = Math.hypot(fx, fy) || 1; c.input.x = fx / m * 0.85; c.input.y = fy / m * 0.85;
  }

  // ---------- views ----------
  // Shared screen snapshot. Player tokens never appear here.
  snapshot({ withFood = true } = {}) {
    const R = Math.round;
    const s = {
      t: 's', width: WIDTH, height: HEIGHT,
      c: this.cells.map((c) => [c.id, R(c.x), R(c.y), +c.angle.toFixed(2), +c.mass.toFixed(1), c.color, c.name, c.parts.map((p) => [p.type, +p.a.toFixed(2)]),
        +(c.hp / c.maxHp).toFixed(2), c.playerToken ? 1 : 0, c.boosting ? 1 : 0, c.hurt > 0 ? 1 : 0, c.shape, c.tier, c.shield > 0 ? 1 : 0]),
      cl: this.clouds.map((c) => [R(c.x), R(c.y), R(c.r), +c.t.toFixed(1)]),
      tx: this.toxins.map((t) => [R(t.x), R(t.y), R(t.r)]),
      e: this.events,
      lb: this.cells.filter((c) => !c.bud).sort((a, b) => b.mass - a.mass).slice(0, 8).map((c) => [c.name, R(c.mass), c.playerToken ? 1 : 0, c.color]),
      pl: [...this.players.values()].map((p) => ({ id: p.id, name: p.design.name, color: p.design.color, mass: p.cell ? R(p.cell.mass) : 0, tier: p.cell ? p.cell.tier : 0, alive: !!p.cell, best: p.best, kills: p.cell ? p.cell.kills : 0 })),
    };
    if (withFood) s.f = this.food.map((f) => [f.id, R(f.x), R(f.y), f.kind === 'plant' ? 0 : 1, +f.v.toFixed(1)]);
    return s;
  }
  flushEvents() { this.events = []; }
  // Private status for one phone.
  status(p, now = Date.now()) {
    const c = p.cell, ranked = this.cells.filter((x) => !x.bud).sort((a, b) => b.mass - a.mass);
    return {
      t: 'me', dna: Math.floor(p.dna), alive: !!c, respawnIn: c ? 0 : Math.max(0, p.deadUntil - now), design: p.design,
      mass: c ? Math.round(c.mass) : 0, hp: c ? +(c.hp / c.maxHp).toFixed(2) : 0, tier: c ? c.tier : 0,
      cd: c ? c.actives.map((a) => [a, +(c.cd[a] / PARTS[a].cd).toFixed(2)]) : [],
      rank: c ? ranked.indexOf(c) + 1 : 0, of: ranked.length, score: c ? Math.round(c.score) : 0, best: p.best,
    };
  }
}
