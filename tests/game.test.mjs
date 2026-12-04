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
  g.gain(c, TIERS[1].minMass); assert.equal(c.tier, 1); assert.ok(p.notices.some((n) => n.t === 'tierUp'));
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

test('reaching a new stage offers two mutations; picking one changes your cell', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p);
  g.gain(c, TIERS[1].minMass);
  assert.equal(p.offer.length, 2); assert.equal(p.notices.some((n) => n.t === 'mutate'), true);
  assert.throws(() => g.mutate(p, 'nope'), /No mutation/);
  const hp = c.maxHp; p.offer = ['tough', 'swift']; g.mutate(p, 'tough');
  assert.ok(c.maxHp > hp); assert.equal(p.offer, null); assert.ok(c.muts.has('tough'));
});

test('brood: hatching costs DNA, is capped by stage, and followers never hurt their own leader', () => {
  const g = quiet(), p = g.join({ parts: [{ type: 'fang', a: 0 }] }), c = swim(g, p);
  p.dna = 100;
  assert.throws(() => g.hatch(p), /unlocks|Grow/);
  g.gain(c, TIERS[1].minMass); p.offer = null;
  const f = g.hatch(p); assert.equal(f.team, c.team); assert.equal(g.broodOf(c).length, 1);
  assert.throws(() => g.hatch(p), /full/);
  // a follower sitting on its leader does no damage and is not swallowed
  c.shield = f.shield = 0; f.x = c.x; f.y = c.y; const hp = c.hp;
  for (let i = 0; i < 10; i++) g.tick(0.03, i * 30);
  assert.equal(c.hp >= hp, true); assert.equal(f.dead, undefined);
});

test('brood attack enemies near their leader, and go feral when the leader dies', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p), enemy = g.makeCell({ bot: true, mass: 20, x: c.x + 120, y: c.y });
  g.gain(c, TIERS[1].minMass); p.dna = 50; p.offer = null;
  const f = g.hatch(p); f.shield = c.shield = enemy.shield = 0; p.broodMode = 'hunt';
  enemy.botThink = () => {}; const hp = enemy.hp;
  for (let i = 0; i < 90; i++) { g.input(p, { x: 0, y: 0 }, i * 33); g.botThink = () => {}; g.tick(1 / 30, i * 33); }
  assert.ok(enemy.dead || enemy.hp < hp, 'the brood bit the enemy');
  g.kill(c, null);
  assert.equal(f.follower, false); assert.equal(f.team, null);
});

test('pond events: the apex beast shares a DNA prize among everyone who hurt it', () => {
  const g = quiet(), a = g.join({}), b = g.join({}), ca = swim(g, a), cb = swim(g, b);
  g.runEvent('apex'); const boss = g.cells.find((c) => c.boss);
  assert.ok(boss && g.banner);
  const da = a.dna, db = b.dna;
  g.damage(boss, 300, ca); g.damage(boss, 100, cb); g.damage(boss, 1e6, ca);
  assert.ok(boss.dead); assert.ok(a.dna - da > b.dna - db); assert.ok(b.dna > db);
  assert.equal(g.runEvent('bloom'), 'bloom'); assert.ok(g.food.length >= 160);
});

test('playtest fixes: no repeat mutations from shrinking, poison wears off, boss prize ignores overkill', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p);
  g.gain(c, TIERS[1].minMass); p.offer = null;
  c.mass = 40; g.tick(0.03, 10); g.gain(c, 20);
  assert.equal(p.offer, null, 'growing back past the same stage offers nothing new');
  const a = g.join({}), ca = swim(g, a); ca.muts.add('venom');
  const v = g.makeCell({ bot: true, mass: 200 }); v.botThink = () => {};
  g.damage(v, 1, ca); assert.ok(v.poison > 0);
  for (let i = 0; i < 150; i++) g.tick(1 / 30, 100 + i * 33);
  assert.ok(v.poison <= 0, 'poison wears off');
  g.runEvent('apex'); const boss = g.cells.find((x) => x.boss), b = g.join({}), cb = swim(g, b);
  const da = a.dna, db = b.dna; boss.hp = 600;
  g.damage(boss, 300 / boss.armor, cb); g.damage(boss, 1e6, ca);
  assert.ok(Math.abs((a.dna - da) - (b.dna - db)) <= 1, 'even split when damage was even');
});

test('upgrades: cost rises per level, cap at five, and only count up to your stage', () => {
  const g = quiet(), p = g.join({}), c = swim(g, p);
  p.dna = 200; const base = c.speedMul;
  assert.equal(g.upgrade(p, 'speed'), 1); assert.ok(c.speedMul > base);
  g.upgrade(p, 'speed'); const atSpeck = c.speedMul;
  assert.equal(p.levels.speed, 2); assert.equal(g.lvl(c, 'speed'), 1, 'a Speck only uses level 1');
  assert.equal(atSpeck, c.speedMul);
  g.gain(c, TIERS[1].minMass); assert.equal(g.lvl(c, 'speed'), 2); assert.ok(c.speedMul > atSpeck);
  for (let i = 0; i < 3; i++) g.upgrade(p, 'speed');
  assert.throws(() => g.upgrade(p, 'speed'), /fully/); assert.throws(() => g.upgrade(p, 'nope'), /Unknown/);
  p.dna = 0; assert.throws(() => g.upgrade(p, 'bite'), /DNA/);
});

test('species war: two players start a round, brood act as extra lives, last species standing wins', () => {
  const g = quiet(), a = g.join({ name: 'Ana' }), b = g.join({ name: 'Bo' });
  swim(g, a); swim(g, b);
  g.tick(0.05, 0); assert.equal(g.mode, 'countdown');
  for (let i = 0; i < 230; i++) g.tick(0.05, i * 50);
  assert.equal(g.mode, 'round'); assert.ok(a.cell && b.cell && a.inRound && b.inRound);
  // Ana grows and hatches one follower
  g.gain(a.cell, TIERS[1].minMass); a.dna = 50; a.offer = null; const f = g.hatch(a);
  g.kill(a.cell, b.cell);
  assert.equal(a.cell, f, 'a follower takes over'); assert.equal(a.extinct, false); assert.equal(f.follower, false);
  g.kill(b.cell, a.cell);
  assert.equal(b.extinct, true); assert.equal(g.spawn(b, 1e9), false, 'no respawns during a round');
  g.tick(0.05, 20000);
  assert.equal(g.mode, 'over'); assert.equal(a.wins, 1); assert.match(g.banner.text, /Ana/);
  for (let i = 0; i < 260; i++) g.tick(0.05, 30000 + i * 50);
  assert.ok(['countdown', 'round'].includes(g.mode));
});

test('the toxic tide hurts cells outside the safe circle late in a round', () => {
  const g = quiet(), a = g.join({}), b = g.join({}); swim(g, a); swim(g, b);
  g.startRound(); g.roundT = 420; g.tick(0.05, 0);
  const c = a.cell; c.shield = 0; c.x = 50; c.y = 50; const hp = c.hp;
  g.tick(0.05, 50); assert.ok(c.hp < hp);
});

test('look: colors, pattern, eyes and sculpted body are kept and sanitized', () => {
  const g = quiet(), p = g.join({ color: '#123ABC', color2: 'red', pattern: 9, eyes: 3, body: [1, 1.2, 9, 0.1, 1, 1, 1, 1] });
  assert.equal(p.design.color, '#123abc'); assert.equal(p.design.color2, '#102e36'); assert.equal(p.design.pattern, 5);
  assert.equal(p.design.eyes, 3); assert.deepEqual(p.design.body, [1, 1.2, 1.4, 0.7, 1, 1, 1, 1]);
  const c = swim(g, p); assert.deepEqual(c.look.body, p.design.body);
  assert.equal(g.join({ body: [1, 2] }).design.body, null);
});
