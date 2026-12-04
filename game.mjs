import { randomUUID } from 'node:crypto';

export const WIDTH = 2400, HEIGHT = 1500, MAX_PLAYERS = 8;
export const COLORS = ['#72efc1', '#ffb86c', '#b497ff', '#ff799c', '#7ad5ff', '#f5e681'];
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));
const rand = (a, b) => a + Math.random() * (b - a);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function design(value = {}) {
  return {
    name: String(value.name || 'Little cell').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 20) || 'Little cell',
    color: COLORS.includes(value.color) ? value.color : COLORS[0],
    shape: ['round', 'oval', 'star'].includes(value.shape) ? value.shape : 'round',
    diet: ['herbivore', 'carnivore', 'omnivore'].includes(value.diet) ? value.diet : 'omnivore'
  };
}

export class Game {
  constructor() {
    this.players = new Map(); this.time = 0;
    this.food = Array.from({ length: 160 }, (_, id) => this.newFood(id));
    this.bots = Array.from({ length: 12 }, (_, id) => ({ id: `bot-${id}`, x: rand(100, WIDTH - 100), y: rand(100, HEIGHT - 100), angle: rand(0, 7), radius: rand(17, 30), phase: rand(0, 9) }));
  }
  newFood(id) { return { id, x: rand(35, WIDTH - 35), y: rand(35, HEIGHT - 35), type: Math.random() < .65 ? 'plant' : 'meat' }; }
  join(value, token, now = Date.now()) {
    if (token && this.players.has(token)) { const p = this.players.get(token); p.lastSeen = now; return p; }
    if (this.players.size >= MAX_PLAYERS) throw new Error('The pond is full. Up to 8 players can join.');
    const p = { id: randomUUID(), token: randomUUID(), ...design(value), x: rand(200, WIDTH - 200), y: rand(200, HEIGHT - 200), angle: 0, radius: 24, dna: 0, score: 0, health: 100, level: 1, speed: 0, armor: 0, mouth: 0, input: { x: 0, y: 0, dash: false }, lastSeen: now, lastInput: now, shield: 3, dashCooldown: 0, dashTime: 0 };
    this.players.set(p.token, p); return p;
  }
  input(p, value, now = Date.now()) {
    let x = clamp(Number(value.x), -1, 1), y = clamp(Number(value.y), -1, 1);
    const length = Math.hypot(x, y); if (length > 1) { x /= length; y /= length; }
    p.input = { x, y, dash: value.dash === true }; p.lastSeen = now; p.lastInput = now;
  }
  upgrade(p, part) {
    if (!['speed', 'armor', 'mouth'].includes(part)) throw new Error('Unknown part.');
    if (p[part] >= 3) throw new Error('This part is fully evolved.');
    const cost = (p[part] + 1) * 5;
    if (p.dna < cost) throw new Error(`You need ${cost} DNA.`);
    p.dna -= cost; p[part]++; return p;
  }
  tick(dt, now = Date.now()) {
    dt = clamp(dt, 0, .1); this.time += dt;
    for (const [token, p] of this.players) {
      if (now - p.lastSeen > 120000) { this.players.delete(token); continue; }
      if (now - p.lastInput > 350) p.input = { x: 0, y: 0, dash: false };
      p.shield = Math.max(0, p.shield - dt); p.dashCooldown = Math.max(0, p.dashCooldown - dt); p.dashTime = Math.max(0, p.dashTime - dt);
      if (p.input.dash && p.dashCooldown <= 0) { p.dashTime = .25; p.dashCooldown = 3; }
      const speed = (150 + p.speed * 28) * (p.dashTime > 0 ? 2.7 : 1);
      p.x = clamp(p.x + p.input.x * speed * dt, p.radius, WIDTH - p.radius);
      p.y = clamp(p.y + p.input.y * speed * dt, p.radius, HEIGHT - p.radius);
      if (Math.hypot(p.input.x, p.input.y) > .05) p.angle = Math.atan2(p.input.y, p.input.x);
      p.health = Math.min(100, p.health + dt * 2);
      for (let i = 0; i < this.food.length; i++) {
        const food = this.food[i];
        const edible = p.diet === 'omnivore' || (p.diet === 'herbivore' ? food.type === 'plant' : food.type === 'meat');
        if (edible && distance(p, food) < p.radius + 9) { p.dna++; p.score++; p.health = Math.min(100, p.health + 3); this.food[i] = this.newFood(food.id); }
      }
      p.level = 1 + Math.floor(p.score / 12); p.radius = Math.min(44, 24 + (p.level - 1) * 2);
    }
    for (const b of this.bots) {
      b.angle += Math.sin(this.time * .5 + b.phase) * dt;
      b.x += Math.cos(b.angle) * 55 * dt; b.y += Math.sin(b.angle) * 55 * dt;
      if (b.x < 35 || b.x > WIDTH - 35) b.angle = Math.PI - b.angle;
      if (b.y < 35 || b.y > HEIGHT - 35) b.angle = -b.angle;
      b.x = clamp(b.x, 35, WIDTH - 35); b.y = clamp(b.y, 35, HEIGHT - 35);
      for (const p of this.players.values()) {
        if (distance(b, p) > b.radius + p.radius || p.shield > 0) continue;
        if (p.diet !== 'herbivore' && (p.radius + p.mouth * 5 > b.radius + 2 || p.dashTime > 0)) {
          p.dna += 3; p.score += 3; b.x = rand(50, WIDTH - 50); b.y = rand(50, HEIGHT - 50); p.shield = .4;
        } else { p.health -= 15 / (1 + p.armor * .5); p.shield = .8; }
        if (p.health <= 0) { p.health = 100; p.x = rand(100, WIDTH - 100); p.y = rand(100, HEIGHT - 100); p.dna = Math.floor(p.dna / 2); p.shield = 4; }
      }
    }
  }
  snapshot() {
    return { width: WIDTH, height: HEIGHT, time: this.time, food: this.food, bots: this.bots, players: [...this.players.values()].map(({ token, input, lastSeen, lastInput, ...p }) => p) };
  }
}
