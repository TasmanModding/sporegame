// Tidal Cells game simulation. Pure logic, no networking, so it can be tested directly.
import { randomUUID } from 'node:crypto';
import { PARTS, TIERS, MUTATIONS, UPGRADES, UPGRADE_MAX, upgradeCost, tierFor, radiusFor } from './public/parts.js';

export const WIDTH = 5200, HEIGHT = 5200, MAX_PLAYERS = 8;
export const START_MASS = 20, START_DNA = 14, RESPAWN_MS = 3000;
export const COLORS = ['#72efc1', '#ffb86c', '#b497ff', '#ff799c', '#7ad5ff', '#f5e681', '#c3ff6b', '#ff6b6b'];
const PLANT_TARGET = 1300, MEAT_TARGET = 160, BOT_TARGET = 18;
const DECAY = 0.01;            // big cells slowly burn mass, so nobody stays on top forever
export const BROOD_COST = 10;  // DNA to hatch one follower
const EVENT_GAP = [70, 110];   // seconds between pond events
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
const BROOD_MODES = ['guard', 'hunt', 'forage'];

export function design(value = {}) {
  const parts = [];
  if (Array.isArray(value.parts)) for (const p of value.parts.slice(0, 8)) {
    if (p && Object.hasOwn(PARTS, p.type) && Number.isFinite(p.a)) parts.push({ type: p.type, a: clamp(p.a, -Math.PI, Math.PI) });
  }
  const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
  const body = Array.isArray(value.body) && value.body.length === BODY_POINTS ? value.body.map((v) => +clamp(Number(v) || 1, 0.7, 1.4).toFixed(2)) : null;
  return {
    name: String(value.name || 'Little cell').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 16) || 'Little cell',
    color: hex(value.color, COLORS[0]),
    color2: hex(value.color2, '#102e36'),
    pattern: clamp(Math.floor(Number(value.pattern) || 0), 0, 5),
    eyes: clamp(Math.floor(Number(value.eyes) || 2), 1, 3),
    eyeSize: clamp(Math.floor(Number(value.eyeSize) || 1), 0, 2),
    shape: clamp(Math.floor(Number(value.shape) || 0), 0, 3),
    body,
    parts,
  };
}
export const BODY_POINTS = 8;
const lookOf = (d) => ({ color2: d.color2, pattern: d.pattern, eyes: d.eyes, eyeSize: d.eyeSize, body: d.body });
export const designCost = (parts) => parts.reduce((s, p) => s + PARTS[p.type].cost, 0);
const countParts = (c, type) => c.parts.reduce((n, p) => n + (p.type === type), 0);

const BOT_NAMES = ['Glim', 'Ooze', 'Pip', 'Vorp', 'Squib', 'Nub', 'Zell', 'Blot', 'Mire', 'Fizz', 'Wob', 'Grub', 'Plink', 'Drub', 'Quill', 'Snib', 'Toff', 'Yarl'];
const BOT_PARTS = Object.keys(PARTS).filter((k) => PARTS[k].kind !== 'mouth' && !['chamber', 'frenzy'].includes(k));

export class Game {
  constructor({ bots = 10, events = true } = {}) {
    this.players = new Map();   // token -> player (DNA, design, link to their cell)
    this.cells = [];            // every living cell: players, brood, wild microbes, decoy buds and apex beasts
    this.food = []; this.clouds = []; this.toxins = []; this.shots = []; this.events = [];
    this.nextId = 1; this.time = 0; this.now = Date.now(); this.autoBots = bots > 0;
    this.mode = 'free'; this.zone = null; this.round = 0; this.winner = null;
    this.banner = null; this.nextEvent = events && bots > 0 ? rnd(45, 70) : Infinity;
    for (let i = 0; i < bots; i++) this.spawnBot();
    if (this.autoBots) { for (let i = 0; i < PLANT_TARGET; i++) this.spawnFood('plant'); for (let i = 0; i < MEAT_TARGET; i++) this.spawnFood('meat'); }
  }

  // ---------- spawning ----------
  spawnFood(kind, x, y, v) {
    if (x === undefined && this.zone && this.zone.r < WIDTH / 2) { const a = rnd(0, Math.PI * 2), d = Math.sqrt(Math.random()) * this.zone.r; x = this.zone.x + Math.cos(a) * d; y = this.zone.y + Math.sin(a) * d; }
    const f = { id: this.nextId++, kind, x: clamp(x ?? rnd(40, WIDTH - 40), 5, WIDTH - 5), y: clamp(y ?? rnd(40, HEIGHT - 40), 5, HEIGHT - 5), v: v ?? rnd(0.8, 1.6), vx: 0, vy: 0 };
    this.food.push(f); return f;
  }
  makeCell(o) {
    const c = {
      id: this.nextId++, name: o.name ?? 'cell', color: o.color || COLORS[0], shape: o.shape ?? 0, look: o.look || null,
      bot: !!o.bot, bud: !!o.bud, follower: !!o.follower, boss: !!o.boss, playerToken: o.playerToken || null,
      team: o.team || null, owner: o.owner || null, life: o.life || 0, muts: new Set(o.muts || []),
      x: clamp(o.x ?? rnd(200, WIDTH - 200), 30, WIDTH - 30), y: clamp(o.y ?? rnd(200, HEIGHT - 200), 30, HEIGHT - 30), vx: 0, vy: 0, angle: rnd(0, Math.PI * 2),
      mass: o.mass ?? START_MASS, hp: 0, parts: (o.parts || [{ type: 'sieve', a: 0 }]).map((p) => ({ ...p })),
      levels: o.levels || null, cd: {}, input: { x: 0, y: 0, boost: false }, hurt: 0, shield: 0, poison: 0, frenzy: 0, score: 0, kills: 0, boosting: false, shed: 0,
      ai: { tx: 0, ty: 0, t: 0, target: null, orbit: rnd(0, Math.PI * 2) }, damagers: o.boss ? new Map() : null,
    };
    c.tier = tierFor(c.mass);
    this.recompute(c); c.hp = c.maxHp;
    this.cells.push(c); return c;
  }
  // upgrade level that counts right now: capped by how big you are
  lvl(c, k) { return c && c.levels ? Math.min(c.levels[k] || 0, c.tier + 1) : 0; }
  recompute(c) {
    const n = (t) => countParts(c, t), m = (k) => c.muts.has(k), L = (k) => this.lvl(c, k);
    c.eatsPlant = n('sieve') > 0; c.eatsMeat = n('fang') > 0;
    if (!c.eatsPlant && !c.eatsMeat) c.eatsPlant = true;
    c.speedMul = (1 + 0.18 * n('whip')) * Math.pow(0.94, n('plate')) * (m('swift') ? 1.1 : 1) * (c.boss ? 0.7 : 1) * (1 + 0.07 * L('speed'));
    c.dmgMul = 1 + 0.15 * L('bite');
    c.accel = 5 + 3 * n('cilia');
    c.armor = Math.pow(0.75, n('plate')) * (c.boss ? 0.6 : 1) * Math.pow(0.95, L('tough'));
    c.magnet = 70 * n('feeler') + (m('keen') ? 110 : 0);
    c.regen = (2 + 3 * n('vacuole')) * (m('regen') ? 2 : 1);
    c.actives = [...new Set(c.parts.filter((p) => PARTS[p.type].kind === 'active').map((p) => p.type))];
    for (const a of c.actives) c.cd[a] ??= 0;
    this.updateMaxHp(c);
  }
  updateMaxHp(c) { c.maxHp = (60 + c.mass * 0.9 + 40 * countParts(c, 'vacuole')) * (c.muts.has('tough') ? 1.3 : 1) * (1 + 0.12 * this.lvl(c, 'tough')); }
  spawnBot() {
    const mass = Math.random() < 0.6 ? rnd(12, 40) : rnd(40, 160), t = tierFor(mass), hunter = Math.random() < 0.4;
    const parts = [{ type: hunter ? 'fang' : 'sieve', a: 0 }];
    if (Math.random() < 0.25) parts.push({ type: hunter ? 'sieve' : 'fang', a: 0.4 });
    const pool = BOT_PARTS.filter((k) => PARTS[k].tier <= t);
    const extra = Math.floor(rnd(0, TIERS[t].slots - parts.length));
    for (let i = 0; i < extra; i++) { const type = pick(pool); parts.push({ type, a: type === 'whip' || type === 'jet' ? Math.PI : rnd(-2.6, 2.6) }); }
    return this.makeCell({ bot: true, name: pick(BOT_NAMES), color: '#8aa9ad', mass, parts, shape: Math.floor(rnd(0, 4)) });
  }
  spawnApex() {
    const parts = [{ type: 'fang', a: 0 }, { type: 'thorn', a: 0.9 }, { type: 'thorn', a: -0.9 }, { type: 'plate', a: 2.3 }, { type: 'plate', a: -2.3 }, { type: 'whip', a: Math.PI }, { type: 'zap', a: Math.PI / 2 }];
    const b = this.makeCell({ bot: true, boss: true, name: 'Abyssal Gulper', color: '#5b3a6e', mass: 650, parts, shape: 2, ...this.farSpot() });
    b.life = 180; // sinks back into the deep after three minutes
    return b;
  }
  farSpot(fromMass = 40) {
    let best = { x: WIDTH / 2, y: HEIGHT / 2 }, bestD = -1;
    for (let i = 0; i < 14; i++) {
      const x = rnd(300, WIDTH - 300), y = rnd(300, HEIGHT - 300);
      let d = Infinity; for (const o of this.cells) if (o.mass > fromMass || o.eatsMeat || o.playerToken) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    return best;
  }

  // ---------- players ----------
  join(value, token, now = Date.now()) {
    if (token && this.players.has(token)) { const p = this.players.get(token); p.lastSeen = now; return p; }
    if (this.players.size >= MAX_PLAYERS) throw new Error('The pond is full. Up to 8 players can join.');
    const d = design(value);
    const fits = d.parts.length && d.parts.length <= TIERS[0].slots && d.parts.every((p) => PARTS[p.type].tier === 0) && designCost(d.parts) <= START_DNA;
    if (!fits) d.parts = [{ type: 'sieve', a: 0 }];
    // every species should be easy to tell apart on the big screen
    const taken = new Set([...this.players.values()].map((q) => q.design.color));
    if (taken.has(d.color)) d.color = COLORS.find((c) => !taken.has(c)) || d.color;
    const p = { id: randomUUID(), token: randomUUID(), dna: START_DNA - designCost(d.parts), design: d, cell: null, deadUntil: 0, lastSeen: now, lastInput: now, best: 0, notices: [], broodMode: 'guard', offer: null, levels: Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, 0])) };
    this.players.set(p.token, p);
    return p;
  }
  leave(p) { if (p.cell) { this.orphanBrood(p.cell); p.cell.dead = true; } p.cell = null; this.players.delete(p.token); }
  spawn(p, now = Date.now(), pos = null) {
    if (p.cell || now < p.deadUntil) return false;
    if ((this.mode === 'round' || this.mode === 'over') && (!p.inRound || p.extinct)) return false;
    // you start small again, so parts from bigger stages come off and half their DNA comes back
    const keep = p.design.parts.filter((q) => PARTS[q.type].tier === 0).slice(0, TIERS[0].slots);
    p.dna += Math.floor((designCost(p.design.parts) - designCost(keep)) / 2);
    p.design.parts = keep; p.offer = null;
    p.cell = this.makeCell({ ...p.design, look: lookOf(p.design), ...(pos || this.farSpot()), playerToken: p.token, team: p.id, mass: START_MASS, levels: p.levels });
    p.cell.shield = 3; p.maxTier = 0; p.ready = true;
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
      Object.assign(c, { name: d.name, color: d.color, shape: d.shape, look: lookOf(d), parts: d.parts.map((q) => ({ ...q })) });
      const frac = c.hp / c.maxHp; this.recompute(c); c.hp = frac * c.maxHp;
      for (const f of this.broodOf(c)) { f.color = d.color; f.shape = d.shape; f.look = lookOf(d); }
      this.events.push({ k: 'evolve', x: c.x, y: c.y });
    }
    return p;
  }
  ability(p, a) { return p.cell ? this.useAbility(p.cell, String(a)) : false; }

  // ---------- upgrades ----------
  upgrade(p, key) {
    if (!Object.hasOwn(UPGRADES, key)) throw new Error('Unknown upgrade.');
    const level = p.levels[key];
    if (level >= UPGRADE_MAX) throw new Error(`${UPGRADES[key].name} is fully evolved.`);
    const cost = upgradeCost(level);
    if (p.dna < cost) throw new Error(`You need ${cost} DNA.`);
    p.dna -= cost; p.levels[key]++;
    if (p.cell) { const frac = p.cell.hp / p.cell.maxHp; this.recompute(p.cell); p.cell.hp = frac * p.cell.maxHp; this.events.push({ k: 'evolve', x: p.cell.x, y: p.cell.y }); }
    return p.levels[key];
  }

  // ---------- mutations ----------
  offerMutation(p) {
    const c = p.cell; if (!c) return;
    const pool = Object.keys(MUTATIONS).filter((k) => !c.muts.has(k));
    if (pool.length < 2) return;
    const a = pick(pool), b = pick(pool.filter((k) => k !== a));
    p.offer = [a, b];
    p.notices.push({ t: 'mutate', options: p.offer });
  }
  mutate(p, key) {
    if (!p.cell || !p.offer || !p.offer.includes(key)) throw new Error('No mutation to choose right now.');
    p.cell.muts.add(key); p.offer = null;
    const frac = p.cell.hp / p.cell.maxHp; this.recompute(p.cell); p.cell.hp = frac * p.cell.maxHp;
    this.events.push({ k: 'evolve', x: p.cell.x, y: p.cell.y });
    return p;
  }

  // ---------- brood: followers that fight for you ----------
  broodOf(c) { return this.cells.filter((f) => f.follower && f.owner === c.id && !f.dead); }
  broodCap(c) { return Math.max(0, c.tier) + countParts(c, 'chamber') + (c.muts.has('brood') ? 1 : 0); }
  broodCost(c) { return c.muts.has('brood') ? Math.round(BROOD_COST * 0.6) : BROOD_COST; }
  hatch(p) {
    const c = p.cell; if (!c) throw new Error('Swim first.');
    const cap = this.broodCap(c), have = this.broodOf(c).length, cost = this.broodCost(c);
    if (cap === 0) throw new Error(`Grow to ${TIERS[1].name} to raise a brood.`);
    if (c.inTide) throw new Error('You cannot hatch inside the toxic tide.');
    if (have >= cap) throw new Error(`Your brood is full (${cap}). Grow or add a Brood Chamber for more.`);
    if (p.dna < cost) throw new Error(`Hatching needs ${cost} DNA.`);
    p.dna -= cost;
    const mass = clamp(c.mass * (0.22 + 0.06 * countParts(c, 'chamber')) * (1 + 0.15 * this.lvl(c, 'brood')), 10, 140);
    // brood copy your mouths and weapons, nothing fancy
    const parts = c.parts.filter((q) => ['sieve', 'fang', 'thorn', 'whip', 'plate'].includes(q.type)).slice(0, 3);
    if (!parts.some((q) => PARTS[q.type].kind === 'mouth')) parts.unshift({ type: c.eatsMeat ? 'fang' : 'sieve', a: 0 });
    const a = rnd(0, Math.PI * 2), r = radiusFor(c.mass);
    const f = this.makeCell({ follower: true, owner: c.id, team: c.team, name: '', color: c.color, shape: c.shape, look: c.look, mass, parts, x: c.x + Math.cos(a) * r * 1.6, y: c.y + Math.sin(a) * r * 1.6 });
    f.shield = 1.5;
    this.events.push({ k: 'hatch', x: f.x, y: f.y, color: c.color });
    return f;
  }
  setBroodMode(p, mode) { if (BROOD_MODES.includes(mode)) p.broodMode = mode; return p.broodMode; }
  // a leader died or left: its brood go wild
  orphanBrood(c) {
    for (const f of this.cells) if (f.follower && f.owner === c.id) Object.assign(f, { follower: false, bot: true, team: null, owner: null, color: '#8aa9ad', look: null, name: 'Feral' });
  }

  useAbility(c, a) {
    if (!c.actives.includes(a) || c.cd[a] > 0) return false;
    c.cd[a] = PARTS[a].cd;
    const r = radiusFor(c.mass);
    if (a === 'jet') {
      c.vx += Math.cos(c.angle) * 900; c.vy += Math.sin(c.angle) * 900;
      this.events.push({ k: 'jet', x: c.x, y: c.y, a: c.angle });
    } else if (a === 'murk') {
      this.clouds.push({ x: c.x - Math.cos(c.angle) * r * 1.5, y: c.y - Math.sin(c.angle) * r * 1.5, r: 90 + r * 1.6, t: 5, team: c.team, owner: c.id });
    } else if (a === 'zap') {
      const R = r * 2.6 + 60;
      for (const o of this.cells) if (o !== c && !o.dead && !this.allied(o, c) && Math.hypot(o.x - c.x, o.y - c.y) < R + radiusFor(o.mass)) this.damage(o, (22 + c.mass * 0.08) * c.dmgMul, c);
      this.events.push({ k: 'zap', x: c.x, y: c.y, r: R });
    } else if (a === 'split') {
      if (c.mass < 30) { c.cd[a] = 1; return false; }
      const m = c.mass * 0.2; c.mass -= m;
      const ang = c.angle + (Math.random() < 0.5 ? 1 : -1) * 1.2;
      const b = this.makeCell({ bud: true, name: c.name, color: c.color, shape: c.shape, mass: m, parts: c.parts.filter((q) => PARTS[q.type].kind !== 'active'), x: c.x, y: c.y, life: 8, owner: c.id, team: c.team });
      b.vx = Math.cos(ang) * 600; b.vy = Math.sin(ang) * 600; b.angle = ang; b.input = { x: Math.cos(ang), y: Math.sin(ang), boost: false };
    } else if (a === 'barb') {
      const sp = 950;
      this.shots.push({ x: c.x + Math.cos(c.angle) * r, y: c.y + Math.sin(c.angle) * r, vx: Math.cos(c.angle) * sp + c.vx * 0.5, vy: Math.sin(c.angle) * sp + c.vy * 0.5, t: 0.9, src: c, dmg: (16 + c.mass * 0.05) * c.dmgMul });
    } else if (a === 'frenzy') {
      const brood = this.broodOf(c);
      if (!brood.length) { c.cd[a] = 1; return false; }
      for (const f of brood) f.frenzy = 6;
      this.events.push({ k: 'frenzy', x: c.x, y: c.y, r: r * 4 });
    }
    return true;
  }

  // ---------- combat ----------
  allied(a, b) { return !!(a.team && a.team === b.team) || a.owner === b.id || b.owner === a.id; }
  leaderOf(c) { return c && c.follower ? this.cells.find((o) => o.id === c.owner && !o.dead) || c : c; }
  damage(c, amt, src, fromPoison = false) {
    if (c.dead || c.shield > 0) return;
    const lead = this.leaderOf(src);
    if (!fromPoison && lead && lead.muts?.has('venom')) { c.poison = Math.max(c.poison, 3); c.poisonBy = lead; }
    const dealt = Math.min(amt * c.armor, Math.max(0, c.hp));
    c.hp -= amt * c.armor; c.hurt = 0.25;
    if (c.damagers && lead && lead.team) c.damagers.set(lead.team, (c.damagers.get(lead.team) || 0) + dealt);
    if (c.hp <= 0) this.kill(c, lead);
  }
  kill(c, killer, eaten = false) {
    if (c.dead) return;
    c.dead = true;
    const r = radiusFor(c.mass);
    if (eaten) this.events.push({ k: 'eat', x: c.x, y: c.y, color: c.color });
    else {
      const chunks = clamp(Math.round(c.mass / 4), 3, c.boss ? 70 : 40);
      for (let i = 0; i < chunks; i++) {
        const a = rnd(0, Math.PI * 2), d = rnd(0, r), f = this.spawnFood('meat', c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, (c.mass * 0.7) / chunks);
        f.vx = Math.cos(a) * rnd(40, 160); f.vy = Math.sin(a) * rnd(40, 160);
      }
      this.events.push({ k: 'death', x: c.x, y: c.y, r, color: c.color });
    }
    if (killer && !killer.dead && !c.bud) { killer.kills++; killer.score += Math.round(c.mass); }
    if (c.boss) this.rewardApex(c, killer);
    if (c.playerToken) {
      const p = this.players.get(c.playerToken);
      if (p && p.cell === c && this.mode === 'round' && this.promote(p, c)) return;
      this.orphanBrood(c);
      if (p && p.cell === c && this.mode === 'round') {
        p.cell = null; p.offer = null; p.extinct = true; p.best = Math.max(p.best, Math.round(c.score));
        p.notices.push({ t: 'extinct', by: killer ? killer.name || 'a brood' : null, left: this.speciesAlive().length });
        this.setBanner(`${p.design.name}'s species has gone extinct!`, 4);
        return;
      }
      if (p && p.cell === c) {
        p.cell = null; p.offer = null; p.deadUntil = this.now + RESPAWN_MS; p.best = Math.max(p.best, Math.round(c.score));
        p.notices.push({ t: 'died', by: killer ? killer.name || 'a brood' : null, score: Math.round(c.score), mass: Math.round(c.mass) });
      }
    }
  }
  // the biggest surviving brood member becomes the new leader of the species
  promote(p, old) {
    const brood = this.broodOf(old).sort((a, b) => b.mass - a.mass);
    if (!brood.length) return false;
    const n = brood[0];
    Object.assign(n, { follower: false, owner: null, playerToken: p.token, name: p.design.name, levels: p.levels, muts: new Set(old.muts), shield: 2, kills: old.kills, score: old.score * 0.5 });
    n.parts = old.parts.map((q) => ({ ...q })); n.tier = tierFor(n.mass);
    // parts the new body is too small for come off, refunding half
    const ok = n.parts.filter((q) => PARTS[q.type].tier <= n.tier).slice(0, TIERS[n.tier].slots);
    p.dna += Math.floor((designCost(n.parts) - designCost(ok)) / 2);
    n.parts = ok; p.design.parts = ok.map((q) => ({ ...q }));
    if (!n.parts.some((q) => PARTS[q.type].kind === 'mouth')) { n.parts.unshift({ type: old.eatsMeat ? 'fang' : 'sieve', a: 0 }); p.design.parts = n.parts.map((q) => ({ ...q })); }
    this.recompute(n); n.hp = n.maxHp;
    for (const f of brood.slice(1)) f.owner = n.id;
    p.cell = n; p.offer = null; p.maxTier = n.tier;
    p.notices.push({ t: 'promoted', left: brood.length - 1 });
    this.events.push({ k: 'evolve', x: n.x, y: n.y });
    return true;
  }
  rewardApex(c, killer) {
    // everyone who helped bring it down shares a big DNA prize, by how much damage they did
    const total = [...c.damagers.values()].reduce((a, b) => a + b, 0) || 1;
    for (const p of this.players.values()) {
      const share = (c.damagers.get(p.id) || 0) / total;
      if (share > 0) { const dna = Math.round(10 + 70 * share); p.dna += dna; p.notices.push({ t: 'toast', text: `The Abyssal Gulper fell! You earned ${dna} DNA.` }); }
    }
    this.setBanner(killer && killer.name ? `${killer.name} landed the final blow on the Abyssal Gulper!` : 'The Abyssal Gulper has fallen!', 6);
  }
  gain(c, m) {
    if (c.follower) {
      // brood keep a little and pass DNA to their leader
      const lead = this.leaderOf(c);
      c.mass = Math.min(c.mass + m * 0.4, lead && lead !== c ? lead.mass * 0.6 : c.mass);
      const p = lead && lead.playerToken && this.players.get(lead.playerToken);
      if (p) p.dna += m * 0.25;
      return;
    }
    if (c.muts.has('glutton')) m *= 1.2;
    m *= 1 + 0.1 * this.lvl(c, 'digest');
    const before = c.tier;
    c.mass += m; c.score += m; c.tier = tierFor(c.mass);
    if (c.tier !== before && c.levels) this.recompute(c);
    const p = c.playerToken && this.players.get(c.playerToken);
    if (!p) return;
    p.dna += m * 0.35;
    if (c.tier > before && c.tier > (p.maxTier || 0)) {
      p.maxTier = c.tier;
      this.events.push({ k: 'evolve', x: c.x, y: c.y });
      p.notices.push({ t: 'tierUp', tier: c.tier });
      if (!p.offer) this.offerMutation(p);
    }
  }
  hitWith(att, def, dir, dt) {
    const lead = this.leaderOf(att), boost = att.follower ? (att.frenzy > 0 ? 1.6 : 1) * (lead?.muts.has('alpha') ? 1.3 : 1) * (1 + 0.15 * this.lvl(lead, 'brood')) : att.dmgMul;
    let total = 0;
    for (const p of att.parts) {
      if (p.type !== 'thorn' && p.type !== 'fang') continue;
      if (Math.abs(angDiff(dir, att.angle + p.a)) > 0.75) continue;
      const dmg = (p.type === 'thorn' ? 40 : 28) * (1 + att.mass / 150) * dt * boost;
      this.damage(def, dmg, att); total += dmg;
      if (p.type === 'thorn') { def.vx += Math.cos(dir) * 2600 * dt; def.vy += Math.sin(dir) * 2600 * dt; }
      if (def.dead) return;
    }
    // brood always nip, even without weapons
    if (att.follower) { const dmg = 14 * (1 + att.mass / 80) * dt * boost; this.damage(def, dmg, att); total += dmg; }
    if (total && def.muts.has('barbed') && !att.dead) this.damage(att, total * 0.3, def);
  }

  // ---------- species war rounds ----------
  // Free swim until two players are in. Then rounds: no respawns, brood are extra lives,
  // and the last species alive wins. After a few minutes a toxic tide closes in so rounds always end.
  roundPlayers() { return [...this.players.values()].filter((p) => p.ready); }
  speciesAlive() { return this.roundPlayers().filter((p) => p.inRound && !p.extinct); }
  startRound() {
    this.mode = 'round'; this.roundT = 0; this.round = (this.round || 0) + 1;
    this.zone = { x: WIDTH / 2, y: HEIGHT / 2, r: Math.hypot(WIDTH, HEIGHT) / 2 };
    for (const c of this.cells) if (c.boss || c.playerToken || c.follower || c.bud) c.dead = true;
    this.cells = this.cells.filter((c) => !c.dead);
    const ps = this.roundPlayers();
    ps.forEach((p, i) => {
      p.cell = null; p.deadUntil = 0; p.offer = null; p.extinct = false; p.inRound = true;
      p.dna = START_DNA + 6; for (const k in p.levels) p.levels[k] = 0;
      const a = (i / ps.length) * Math.PI * 2, R = Math.min(1700, 450 + 220 * ps.length);
      this.spawn(p, this.now, { x: WIDTH / 2 + Math.cos(a) * R, y: HEIGHT / 2 + Math.sin(a) * R });
      p.notices.push({ t: 'roundStart', round: this.round });
    });
    this.setBanner(`Round ${this.round}: last species standing wins! Brood are extra lives.`, 6);
  }
  updateRound(dt) {
    const ready = this.roundPlayers().length;
    if (this.mode === 'free') {
      if (ready >= 2) { this.mode = 'countdown'; this.countdown = 10; this.setBanner('Species war begins in 10 seconds…', 3); }
    } else if (this.mode === 'countdown') {
      if (ready < 2) { this.mode = 'free'; this.setBanner('Waiting for another player…', 3); return; }
      if ((this.countdown -= dt) <= 0) this.startRound();
    } else if (this.mode === 'round') {
      this.roundT += dt;
      // the tide starts closing in after 4 minutes and reaches its smallest at 7
      const t = clamp((this.roundT - 240) / 180, 0, 1), full = Math.hypot(WIDTH, HEIGHT) / 2;
      this.zone.r = full - (full - 550) * t;
      if (this.roundT > 240 && !this.tideWarned) { this.tideWarned = true; this.setBanner('The toxic tide is rising! Get to the middle of the pond.', 5); }
      const alive = this.speciesAlive();
      if (alive.length <= 1) {
        const w = alive[0];
        this.mode = 'over'; this.overT = 12; this.tideWarned = false;
        if (w) { w.wins = (w.wins || 0) + 1; this.winner = { name: w.design.name, color: w.design.color }; this.setBanner(`🏆 ${w.design.name}'s species rules the pond!`, 12); }
        else { this.winner = null; this.setBanner('Every species died out. Nobody wins this round!', 12); }
        for (const p of this.roundPlayers()) p.notices.push({ t: 'roundOver', winner: w ? w.design.name : null, you: p === w });
      }
    } else if (this.mode === 'over') {
      if ((this.overT -= dt) <= 0) {
        this.winner = null;
        for (const p of this.players.values()) { p.inRound = false; p.extinct = false; }
        if (ready >= 2) { this.mode = 'countdown'; this.countdown = 8; }
        else { this.mode = 'free'; for (const p of this.players.values()) p.deadUntil = 0; }
        this.zone = null;
      }
    }
  }

  // ---------- pond events ----------
  setBanner(text, secs = 5) { this.banner = { text, t: secs }; }
  runEvent(kind) {
    const apexAlive = this.cells.some((c) => c.boss), humans = this.cells.some((c) => c.playerToken);
    const choices = ['bloom', 'carrion', 'swarm'];
    if (!apexAlive && humans) choices.push('apex', 'apex');
    const e = kind || pick(choices), x = rnd(600, WIDTH - 600), y = rnd(600, HEIGHT - 600);
    if (e === 'bloom') {
      for (let i = 0; i < 160; i++) { const a = rnd(0, 6.28), d = Math.sqrt(Math.random()) * 450; this.spawnFood('plant', x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(1.2, 2.2)); }
      this.setBanner('An algae bloom has appeared! Look for the green patch.');
    } else if (e === 'carrion') {
      for (let i = 0; i < 90; i++) { const a = rnd(0, 6.28), d = Math.sqrt(Math.random()) * 400; this.spawnFood('meat', x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(1.5, 2.5)); }
      this.setBanner('Something big died nearby. Meat is drifting down!');
    } else if (e === 'swarm') {
      for (let i = 0; i < 8; i++) this.makeCell({ bot: true, name: 'Mite', color: '#8aa9ad', mass: rnd(8, 14), parts: [{ type: 'sieve', a: 0 }, { type: 'whip', a: Math.PI }], x: x + rnd(-200, 200), y: y + rnd(-200, 200), shape: 1 });
      this.setBanner('A swarm of tiny mites drifted in. Easy prey for fangs!');
    } else {
      if (apexAlive) return this.runEvent('bloom');
      this.spawnApex();
      this.setBanner('The ABYSSAL GULPER rises! Team up and bring it down for a DNA prize.', 7);
    }
    this.events.push({ k: 'event', x, y });
    return e;
  }

  // ---------- simulation ----------
  tick(dt, now = Date.now()) {
    dt = clamp(dt, 0, 0.1); this.time += dt; this.now = now;
    for (const p of [...this.players.values()]) {
      if (now - p.lastSeen > 120000) { this.leave(p); continue; }
      if (p.cell && now - p.lastInput > 350) p.cell.input = { x: 0, y: 0, boost: false };
    }
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    this.updateRound(dt);
    if ((this.nextEvent -= dt) <= 0) { this.nextEvent = rnd(...EVENT_GAP); this.runEvent(); }
    if (this.autoBots) {
      const humans = this.cells.filter((c) => c.playerToken).length, bots = this.cells.filter((c) => c.bot && !c.boss).length;
      if (bots < Math.max(6, BOT_TARGET - humans * 2) && Math.random() < 0.05) this.spawnBot();
      let plants = 0; for (const f of this.food) if (f.kind === 'plant') plants++;
      for (let i = plants; i < PLANT_TARGET && i < plants + 8; i++) this.spawnFood('plant');
      if (this.food.length - plants < MEAT_TARGET && Math.random() < 0.5) this.spawnFood('meat');
    }

    // spatial grid for food lookups
    const G = 200, gw = Math.ceil(WIDTH / G), gh = Math.ceil(HEIGHT / G), grid = new Array(gw * gh);
    for (const f of this.food) {
      if (f.vx || f.vy) { f.x = clamp(f.x + f.vx * dt, 5, WIDTH - 5); f.y = clamp(f.y + f.vy * dt, 5, HEIGHT - 5); f.vx *= 0.9; f.vy *= 0.9; if (Math.abs(f.vx) + Math.abs(f.vy) < 2) f.vx = f.vy = 0; }
      const k = clamp(Math.floor(f.x / G), 0, gw - 1) + clamp(Math.floor(f.y / G), 0, gh - 1) * gw;
      (grid[k] ||= []).push(f);
    }
    this.grid = { grid, G, gw, gh };

    for (const c of this.cells) {
      if (c.dead) continue;
      if (c.follower) this.broodThink(c, dt); else if (c.bot) this.botThink(c, dt);
      if (c.boss && (c.life -= dt) <= 0) { c.dead = true; this.setBanner('The Abyssal Gulper sinks back into the deep…'); continue; }
      if (c.bud && (c.life -= dt) <= 0) { c.dead = true; for (let i = 0; i < 4; i++) this.spawnFood('meat', c.x + rnd(-10, 10), c.y + rnd(-10, 10), c.mass / 4); continue; }
      const r = radiusFor(c.mass);
      const t0 = c.tier; c.tier = tierFor(c.mass);
      if (c.tier !== t0 && c.levels) this.recompute(c);
      for (const k in c.cd) c.cd[k] = Math.max(0, c.cd[k] - dt);
      c.hurt = Math.max(0, c.hurt - dt); c.shield = Math.max(0, c.shield - dt); c.frenzy = Math.max(0, c.frenzy - dt);
      if (this.zone && !c.boss && Math.hypot(c.x - this.zone.x, c.y - this.zone.y) > this.zone.r) { c.inTide = true; const s0 = c.shield; c.shield = 0; this.damage(c, (6 + c.maxHp * 0.05) * (1 + Math.max(0, this.roundT - 420) / 20) * dt / c.armor, null, true); c.shield = s0; if (c.dead) continue; } else c.inTide = false;
      if (c.poison > 0) { c.poison -= dt; const by = c.poisonBy && !c.poisonBy.dead ? c.poisonBy : null; const s = c.shield; c.shield = 0; this.damage(c, 7 * dt / c.armor, by, true); c.shield = s; if (c.dead) continue; }

      const { x: ix, y: iy } = c.input, mag = Math.min(1, Math.hypot(ix, iy));
      let slow = 1; for (const cl of this.clouds) if (!(cl.team && cl.team === c.team) && cl.owner !== c.id && Math.hypot(cl.x - c.x, cl.y - c.y) < cl.r) slow = 0.5;
      c.boosting = c.input.boost && c.mass > 14 && mag > 0.2;
      let top = 330 * Math.pow(c.mass / 20, -0.22) * c.speedMul * slow * (c.boosting ? 1.75 : 1);
      if (c.follower) { const lead = this.leaderOf(c); top *= 1.15 * (c.frenzy > 0 ? 1.5 : 1) * (lead?.muts.has('alpha') ? 1.15 : 1); }
      const k = 1 - Math.exp(-c.accel * dt);
      c.vx += (ix * top - c.vx) * k; c.vy += (iy * top - c.vy) * k;
      c.x = clamp(c.x + c.vx * dt, r, WIDTH - r); c.y = clamp(c.y + c.vy * dt, r, HEIGHT - r);
      if (mag > 0.15) c.angle += angDiff(Math.atan2(iy, ix), c.angle) * Math.min(1, dt * (4 + 2 * countParts(c, 'cilia')));

      // boosting sheds mass behind you, like a trail other cells can eat
      if (c.boosting) {
        const loss = (2.5 + c.mass * 0.012) * dt * (c.muts.has('thrifty') ? 0.6 : 1); c.mass -= loss; c.shed += loss;
        if (c.shed > 1.5) {
          const bx = c.x - Math.cos(c.angle) * r, by = c.y - Math.sin(c.angle) * r;
          this.spawnFood('plant', bx + rnd(-4, 4), by + rnd(-4, 4), c.shed * 0.8);
          if (countParts(c, 'bile')) this.toxins.push({ x: bx, y: by, t: 3, src: c, r: 14 + r * 0.25 });
          c.shed = 0;
        }
      }
      if (c.mass > 30 && !c.boss) c.mass -= (c.mass - 30) * DECAY * dt;
      this.updateMaxHp(c);
      if (!c.inTide) c.hp = Math.min(c.maxHp, c.hp + c.regen * dt);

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

    // cell against cell: swallow, push apart, thorns, fangs and brood nips
    const live = this.cells.filter((c) => !c.dead);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      if (a.dead || b.dead) continue;
      const ra = radiusFor(a.mass), rb = radiusFor(b.mass), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d > ra + rb) continue;
      const friends = this.allied(a, b);
      const [big, small, rbig, rsmall] = a.mass >= b.mass ? [a, b, ra, rb] : [b, a, rb, ra];
      if (!friends && big.eatsMeat && big.mass > small.mass * 1.2 && d < rbig - rsmall * 0.3 && !(small.shield > 0) && !small.boss) {
        this.gain(big, small.mass * 0.65 + 2); this.kill(small, this.leaderOf(big), true); continue;
      }
      const overlap = ra + rb - d, nx = dx / d, ny = dy / d, wa = b.mass / (a.mass + b.mass), push = friends ? 0.3 : 1;
      a.x -= nx * overlap * wa * push; a.y -= ny * overlap * wa * push; b.x += nx * overlap * (1 - wa) * push; b.y += ny * overlap * (1 - wa) * push;
      if (friends) continue;
      this.hitWith(a, b, Math.atan2(dy, dx), dt); if (!a.dead && !b.dead) this.hitWith(b, a, Math.atan2(-dy, -dx), dt);
    }

    // barbs
    for (const s of this.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt;
      if (s.x < 0 || s.y < 0 || s.x > WIDTH || s.y > HEIGHT) s.t = 0;
      for (const c of this.cells) {
        if (s.t <= 0) break;
        if (c.dead || c === s.src || this.allied(c, s.src)) continue;
        if (Math.hypot(c.x - s.x, c.y - s.y) < radiusFor(c.mass) + 4) { this.damage(c, s.dmg, s.src.dead ? null : s.src); c.vx += s.vx * 0.15; c.vy += s.vy * 0.15; s.t = 0; this.events.push({ k: 'hit', x: s.x, y: s.y }); }
      }
    }
    this.shots = this.shots.filter((s) => s.t > 0);

    for (const cl of this.clouds) cl.t -= dt;
    this.clouds = this.clouds.filter((c) => c.t > 0);
    for (const t of this.toxins) {
      t.t -= dt;
      for (const c of live) if (!c.dead && c !== t.src && !this.allied(c, t.src) && Math.hypot(c.x - t.x, c.y - t.y) < radiusFor(c.mass) + t.r) this.damage(c, 14 * dt, t.src.dead ? null : t.src);
    }
    this.toxins = this.toxins.filter((t) => t.t > 0).slice(-600);
    this.cells = this.cells.filter((c) => !c.dead);
  }

  nearestFood(c, range) {
    if (!this.grid) return null;
    const { grid, G, gw, gh } = this.grid;
    let best = null, bd = range;
    const gx0 = clamp(Math.floor((c.x - range) / G), 0, gw - 1), gx1 = clamp(Math.floor((c.x + range) / G), 0, gw - 1);
    const gy0 = clamp(Math.floor((c.y - range) / G), 0, gh - 1), gy1 = clamp(Math.floor((c.y + range) / G), 0, gh - 1);
    for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) for (const f of grid[gx + gy * gw] || []) {
      if (f.eaten || !(f.kind === 'plant' ? c.eatsPlant : c.eatsMeat)) continue;
      const d = Math.hypot(f.x - c.x, f.y - c.y); if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  broodThink(f, dt) {
    const lead = this.cells.find((o) => o.id === f.owner && !o.dead);
    if (!lead) { Object.assign(f, { follower: false, bot: true, team: null, owner: null, color: '#8aa9ad', look: null, name: 'Feral' }); return; }
    const p = this.players.get(lead.playerToken), mode = p ? p.broodMode : 'guard';
    const lr = radiusFor(lead.mass), dl = Math.hypot(lead.x - f.x, lead.y - f.y);
    f.ai.t -= dt;
    // pick a target: an enemy near our leader that we can take on, or anything threatening the leader
    if (f.ai.t <= 0 || (f.ai.target && f.ai.target.dead)) {
      f.ai.t = 0.4; f.ai.target = null;
      if (mode !== 'forage' || f.frenzy > 0) {
        const range = mode === 'hunt' || f.frenzy > 0 ? 750 : 320 + lr;
        let best = null, bd = Infinity;
        for (const o of this.cells) {
          if (o.dead || this.allied(o, f) || o.bud) continue;
          const d = Math.hypot(o.x - lead.x, o.y - lead.y); if (d > range) continue;
          const threat = o.eatsMeat && o.mass > lead.mass * 1.1 && d < 260 + lr;
          if (o.mass > f.mass * 3 && !threat && !o.boss) continue;
          const score = d - (threat ? 400 : 0) - (o.playerToken ? 60 : 0);
          if (score < bd) { bd = score; best = o; }
        }
        f.ai.target = best;
      }
    }
    const t = f.ai.target;
    let tx, ty;
    if (t && !t.dead && dl < 1300) {
      tx = t.x; ty = t.y;
      // don't swim into the mouth of something that can swallow us
      if (t.eatsMeat && t.mass > f.mass * 1.2 && Math.hypot(t.x - f.x, t.y - f.y) < radiusFor(t.mass) * 0.9) { tx = f.x * 2 - t.x; ty = f.y * 2 - t.y; }
    } else if (mode === 'forage' && dl < 900) {
      const food = this.nearestFood(f, 450);
      if (food) { tx = food.x; ty = food.y; } else { tx = lead.x; ty = lead.y; }
    } else {
      f.ai.orbit += dt * 0.8;
      const ring = lr * 2 + radiusFor(f.mass) * 2 + 30;
      tx = lead.x + Math.cos(f.ai.orbit) * ring; ty = lead.y + Math.sin(f.ai.orbit) * ring;
      if (Math.hypot(tx - f.x, ty - f.y) < 25) { f.input = { x: 0, y: 0, boost: false }; return; }
    }
    const fx = tx - f.x, fy = ty - f.y, m = Math.hypot(fx, fy) || 1;
    f.input = { x: fx / m, y: fy / m, boost: false };
  }

  botThink(c, dt) {
    c.ai.t -= dt;
    const r = radiusFor(c.mass);
    let fx = 0, fy = 0, threat = null, td = Infinity, prey = null, pd = Infinity;
    const sight = c.boss ? 900 : 600;
    for (const o of this.cells) {
      if (o === c || o.dead || o.boss) continue;
      const d = Math.hypot(o.x - c.x, o.y - c.y); if (d > sight) continue;
      if (!c.boss && o.eatsMeat && o.mass > c.mass * 1.2 && d < td) { threat = o; td = d; }
      const score = d - (c.boss && o.playerToken ? 300 : 0);
      if (c.eatsMeat && (c.mass > o.mass * 1.25 || c.boss) && score < pd) { prey = o; pd = score; }
    }
    const has = (a) => c.actives.includes(a);
    if (threat && td < 320 + r) {
      fx = c.x - threat.x; fy = c.y - threat.y; c.input.boost = td < 180 + r && c.mass > 25;
      if (has('murk')) this.useAbility(c, 'murk');
      if (has('jet') && td < 150 + r) this.useAbility(c, 'jet');
      if (has('split') && td < 160 + r) this.useAbility(c, 'split');
    } else if (prey) {
      const d = Math.hypot(prey.x - c.x, prey.y - c.y);
      fx = prey.x - c.x; fy = prey.y - c.y; c.input.boost = !c.boss && d < 200 && c.mass > 40 && Math.random() < 0.5;
      if (has('zap') && d < r * 2.5 + 60) this.useAbility(c, 'zap');
      if (has('jet') && d < 220) this.useAbility(c, 'jet');
      if (has('barb') && d < 600 && Math.abs(angDiff(Math.atan2(fy, fx), c.angle)) < 0.3) this.useAbility(c, 'barb');
    } else {
      c.input.boost = false;
      if (c.ai.t <= 0) {
        c.ai.t = rnd(1, 3);
        const best = this.nearestFood(c, 700);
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
        +(c.hp / c.maxHp).toFixed(2), c.playerToken ? 1 : 0, c.boosting ? 1 : 0, c.hurt > 0 ? 1 : 0, c.shape, c.tier, c.shield > 0 ? 1 : 0,
        (c.follower ? 1 : 0) | (c.boss ? 2 : 0) | (c.poison > 0 ? 4 : 0) | (c.frenzy > 0 ? 8 : 0), c.look || 0]),
      cl: this.clouds.map((c) => [R(c.x), R(c.y), R(c.r), +c.t.toFixed(1)]),
      tx: this.toxins.map((t) => [R(t.x), R(t.y), R(t.r)]),
      sh: this.shots.map((s) => [R(s.x), R(s.y), +Math.atan2(s.vy, s.vx).toFixed(2)]),
      e: this.events, banner: this.banner ? this.banner.text : null,
      round: { mode: this.mode, n: this.round, t: Math.round(this.roundT || 0), countdown: Math.ceil(this.countdown || 0), zone: this.zone ? [R(this.zone.x), R(this.zone.y), R(this.zone.r)] : null, winner: this.winner,
        species: this.mode === 'round' || this.mode === 'over' ? this.roundPlayers().filter((p) => p.inRound).map((p) => ({ name: p.design.name, color: p.design.color, alive: !p.extinct, members: p.cell ? 1 + this.broodOf(p.cell).length : 0 })) : [] },
      lb: this.cells.filter((c) => !c.bud && !c.follower).sort((a, b) => b.mass - a.mass).slice(0, 8).map((c) => [c.name, R(c.mass), c.playerToken ? 1 : 0, c.color]),
      pl: [...this.players.values()].map((p) => ({ id: p.id, name: p.design.name, color: p.design.color, mass: p.cell ? R(p.cell.mass) : 0, tier: p.cell ? p.cell.tier : 0, alive: !!p.cell, best: p.best, kills: p.cell ? p.cell.kills : 0, brood: p.cell ? this.broodOf(p.cell).length : 0, muts: p.cell ? p.cell.muts.size : 0, wins: p.wins || 0, extinct: !!p.extinct, waiting: (this.mode === 'round' || this.mode === 'over') && !p.inRound })),
    };
    if (withFood) s.f = this.food.map((f) => [f.id, R(f.x), R(f.y), f.kind === 'plant' ? 0 : 1, +f.v.toFixed(1)]);
    return s;
  }
  flushEvents() { this.events = []; }
  // Private status for one phone.
  status(p, now = Date.now()) {
    const c = p.cell, ranked = this.cells.filter((x) => !x.bud && !x.follower).sort((a, b) => b.mass - a.mass);
    return {
      t: 'me', dna: Math.floor(p.dna), alive: !!c, respawnIn: c ? 0 : Math.max(0, p.deadUntil - now), design: p.design,
      mass: c ? Math.round(c.mass) : 0, hp: c ? +(c.hp / c.maxHp).toFixed(2) : 0, tier: c ? c.tier : 0,
      cd: c ? c.actives.map((a) => [a, +(c.cd[a] / PARTS[a].cd).toFixed(2)]) : [],
      rank: c ? ranked.indexOf(c) + 1 : 0, of: ranked.length, score: c ? Math.round(c.score) : 0, best: p.best,
      brood: c ? this.broodOf(c).length : 0, broodCap: c ? this.broodCap(c) : 0, broodCost: c ? this.broodCost(c) : BROOD_COST, broodMode: p.broodMode,
      mode: this.mode, inRound: !!p.inRound, extinct: !!p.extinct, countdown: Math.ceil(this.countdown || 0), wins: p.wins || 0,
      speciesLeft: this.speciesAlive().length, inTide: c ? !!c.inTide : false,
      muts: c ? [...c.muts] : [], offer: p.offer, levels: p.levels, levelCap: c ? c.tier + 1 : 1, poisoned: c ? c.poison > 0 : false,
    };
  }
}
