import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MAX_PLAYERS, WIDTH, START_DNA, RESPAWN_MS } from '../game.mjs';
import { PARTS, TIERS, radiusFor } from '../public/parts.js';

const quiet = () => { const g = new Game({ bots: 0 }); g.food = []; return g; };
const swim = (g, p) => { g.spawn(p, 0); return p.cell; };

test('players have separate identities; reconnect keeps progress and tokens stay private', () => {
  const g = quiet(), a = g.join({ name: 'One' }), b = g.join({ name: 'Two' });
  a.dna = 17;
  assert.notEqual(a.token, b.token); assert.equal(g.join({}, a.token).dna, 17);
  swim(g, a); swim(g, b);
  const snap = JSON.stringify(g.snapshot());
  assert.equal(snap.includes(a.token), false); assert.equal(snap.includes(b.token), false);
});

test('room capacity and stale player cleanup', () => {
  const g = quiet(); for (let i = 0; i < MAX_PLAYERS; i++) g.join({}, null, 0);
  assert.throws(() => g.join({}), /full/); g.tick(0.05, 120001); assert.equal(g.players.size, 0);
});

test('starting design is charged from the starting DNA, and unaffordable designs fall back to a sieve mouth', () => {
  const g = quiet();
  const a = g.join({ parts: [{ type: 'fang', a: 0 }] }); assert.equal(a.dna, START_DNA - PARTS.fang.cost);
  const b = g.join({ parts: [{ type: 'zap', a: 0 }] }); assert.deepEqual(b.design.parts.map((p) => p.type), ['sieve']);
  const c = g.join({ parts: [{ type: 'nope', a: 0 }, { type: '__proto__', a: 1 }] }); assert.deepEqual(c.design.parts.map((p) => p.type), ['sieve']);
});

test('movement normalizes input, obeys bounds and stops after lost input', () => {
  const g = quiet(), p = g.join({}, null, 0), c = swim(g, p);
  c.x = 300; c.y = 300; c.angle = 0;
  g.input(p, { x: 999, y: 0 }, 0);
  for (let i = 0; i < 10; i++) g.tick(0.03, i * 30);
  assert.ok(c.x > 300); assert.ok(Math.abs(c.y - 300) < 1);
  const x = c.x; for (let i = 0; i < 40; i++) g.tick(0.03, 1000 + i * 30);
  assert.ok(c.x - x < 80, 'cell coasts to a stop after input stops');
  const stopped = c.x; g.tick(0.03, 2300); assert.ok(c.x - stopped < 0.5);
  c.x = WIDTH - 1; g.input(p, { x: 1, y: 0 }, 3000); g.tick(0.05, 3010); assert.ok(c.x <= WIDTH - radiusFor(c.mass));
  g.input(p, { x: 'bad', y: Infinity }, 3020); assert.equal(c.input.x, 0); assert.equal(c.input.y, 0);
});

test('mouths decide what you can eat; eating gives mass and DNA', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p), dna = p.dna;
  g.spawnFood('meat', c.x, c.y, 2); g.tick(0.03, 10); assert.equal(g.food.length, 1, 'sieve mouth cannot eat meat');
  g.food = []; g.spawnFood('plant', c.x, c.y, 2); g.tick(0.03, 20);
  assert.equal(g.food.length, 0); assert.ok(c.mass > 20); assert.ok(p.dna > dna);
});

test('growing reaches a new stage and unlocks slots; evolving charges DNA and refunds half', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p);
  g.gain(c, TIERS[1].minMass); assert.equal(c.tier, 1); assert.equal(p.notices.at(-1).t, 'tierUp');
  p.dna = 30;
  g.evolve(p, { name: 'Zip', parts: [{ type: 'sieve', a: 0 }, { type: 'jet', a: Math.PI }] });
  assert.equal(p.dna, 30 - PARTS.jet.cost); assert.deepEqual(c.actives, ['jet']);
  assert.throws(() => g.evolve(p, { parts: [{ type: 'zap', a: 0 }, { type: 'sieve', a: 0 }] }), /unlocks/);
  assert.throws(() => g.evolve(p, { parts: [{ type: 'whip', a: 0 }] }), /mouth/);
  assert.throws(() => g.evolve(p, { parts: Array(TIERS[1].slots + 1).fill({ type: 'sieve', a: 0 }) }), /slots/);
  const before = p.dna; g.evolve(p, { parts: [{ type: 'sieve', a: 0 }] }); assert.equal(p.dna, before + Math.floor(PARTS.jet.cost / 2));
});

test('fang mouths swallow cells that are clearly smaller; the eaten player respawns after a delay', () => {
  const g = quiet(), hunter = g.join({ parts: [{ type: 'fang', a: 0 }] }), prey = g.join({});
  const h = swim(g, hunter), v = swim(g, prey);
  h.shield = v.shield = 0; h.mass = 80; v.x = h.x + 2; v.y = h.y;
  g.tick(0.03, 100);
  assert.equal(prey.cell, null); assert.ok(h.mass > 80); assert.equal(prey.notices.at(-1).t, 'died');
  assert.equal(g.spawn(prey, 100), false); assert.equal(g.spawn(prey, 100 + RESPAWN_MS), true);
});

test('boosting is faster but sheds mass as food behind you', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p); c.mass = 60;
  for (let i = 0; i < 30; i++) { g.input(p, { x: 1, y: 0, b: 1 }, i * 30); g.tick(0.03, i * 30); }
  assert.ok(c.mass < 60); assert.ok(g.food.length > 0);
});

test('abilities have cooldowns: zap hurts nearby cells', () => {
  const g = quiet(), a = g.join({}), b = g.join({});
  const ca = swim(g, a), cb = swim(g, b); ca.shield = cb.shield = 0;
  ca.parts.push({ type: 'zap', a: 1 }); g.recompute(ca);
  cb.x = ca.x + 40; cb.y = ca.y; const hp = cb.hp;
  assert.equal(g.ability(a, 'zap'), true); assert.ok(cb.hp < hp);
  assert.equal(g.ability(a, 'zap'), false, 'on cooldown');
  assert.equal(g.ability(a, 'jet'), false, 'cannot use a part you do not have');
});

test('the pond fills itself with food and wild microbes', () => {
  const g = new Game();
  for (let i = 0; i < 200; i++) g.tick(1 / 30, i * 33);
  assert.ok(g.food.length > 500); assert.ok(g.cells.filter((c) => c.bot).length >= 6);
});
