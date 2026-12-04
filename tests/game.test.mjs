import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, WIDTH, MAX_PLAYERS } from '../game.mjs';

test('players have separate identities; reconnect preserves progress and tokens stay private', () => {
  const game = new Game(), a = game.join({ name: 'One' }), b = game.join({ name: 'Two' });
  a.dna = 17;
  assert.notEqual(a.token, b.token); assert.equal(game.join({}, a.token).dna, 17);
  const snapshot = game.snapshot(); assert.equal(snapshot.players.length, 2);
  assert.equal(JSON.stringify(snapshot).includes(a.token), false);
});
test('room capacity and stale player cleanup', () => {
  const game = new Game(); for (let i = 0; i < MAX_PLAYERS; i++) game.join({}, null, 0);
  assert.throws(() => game.join({}), /full/); game.tick(.05, 120001); assert.equal(game.players.size, 0);
});
test('movement normalizes input, obeys bounds and stops after lost input', () => {
  const game = new Game(), p = game.join({}, null, 0); game.food = []; game.bots = []; p.x = 300; p.y = 300;
  game.input(p, { x: 999, y: 999 }, 0); game.tick(.1, 100);
  assert.ok(Math.abs(Math.hypot(p.x - 300, p.y - 300) - 15) < .001);
  const x = p.x; game.tick(.1, 500); assert.equal(p.x, x);
  p.x = WIDTH - p.radius; game.input(p, { x: 1, y: 0 }, 500); game.tick(.1, 550); assert.equal(p.x, WIDTH - p.radius);
  game.input(p, { x: 'bad', y: Infinity }); assert.equal(p.input.x, 0); assert.equal(p.input.y, 0);
});
test('diet determines food; food rewards DNA and growth', () => {
  const game = new Game(), p = game.join({ diet: 'herbivore' }); game.bots = [];
  game.food = [{ id: 1, x: p.x, y: p.y, type: 'meat' }]; game.tick(.05); assert.equal(p.dna, 0);
  game.food = [{ id: 1, x: p.x, y: p.y, type: 'plant' }]; p.score = 11; game.tick(.05);
  assert.equal(p.dna, 1); assert.equal(p.score, 12); assert.equal(p.level, 2); assert.equal(p.radius, 26);
});
test('upgrades charge increasing DNA and cap at three', () => {
  const game = new Game(), p = game.join({});
  assert.throws(() => game.upgrade(p, 'speed'), /5 DNA/); p.dna = 30;
  game.upgrade(p, 'speed'); game.upgrade(p, 'speed'); game.upgrade(p, 'speed');
  assert.equal(p.dna, 0); assert.equal(p.speed, 3); assert.throws(() => game.upgrade(p, 'speed'), /fully evolved/);
  assert.throws(() => game.upgrade(p, 'token'), /Unknown/);
});
test('burst has a cooldown and danger triggers respawn', () => {
  const game = new Game(), p = game.join({ diet: 'herbivore' }); game.food = []; game.bots = [];
  game.input(p, { x: 1, y: 0, dash: true }); game.tick(.05); assert.equal(p.dashCooldown, 3);
  game.tick(.05); assert.ok(p.dashCooldown < 3);
  p.health = 1; p.shield = 0; p.dna = 11;
  game.bots = [{ id: 'danger', x: p.x, y: p.y, radius: 100, angle: 0, phase: 0 }]; game.tick(.05);
  assert.equal(p.health, 100); assert.equal(p.dna, 5); assert.equal(p.shield, 4);
});
