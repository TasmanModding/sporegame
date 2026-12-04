// Cell drawing shared by the big screen and the phone editor preview.
import { PART_COLORS, radiusFor } from './parts.js';

export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// A sculpted body is 8 radius multipliers around the cell (index 0 = front), smoothly blended.
export function bodyScale(c, a) {
  const b = c.look && c.look.body;
  if (!b) return shapeScale(c.shape, a);
  const n = b.length, t = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(t) % n, f = t - Math.floor(t);
  const k = (1 - Math.cos(f * Math.PI)) / 2;
  return b[i] * (1 - k) + b[(i + 1) % n] * k;
}

export function shapeScale(shape, a) {
  if (shape === 1) return 1 + 0.18 * Math.cos(a * 2);                          // oval
  if (shape === 2) return 1 + 0.1 * Math.cos(a * 3);                           // lobed
  if (shape === 3) return 1 + 0.25 * Math.cos(a) * (Math.cos(a) > 0 ? 0.5 : 1); // teardrop
  return 1;
}

function bodyPath(ctx, r, c, t, seed) {
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const rr = r * bodyScale(c, a) * (1 + 0.04 * Math.sin(a * 5 + t * 3 + seed) + 0.03 * Math.sin(a * 3 - t * 2 + seed));
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

export function drawPart(ctx, type, a, r, t, c = {}) {
  const col = PART_COLORS[type] || '#fff';
  ctx.save(); ctx.rotate(a); ctx.translate(r * 0.95 * bodyScale(c, a), 0);
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, r * 0.06); ctx.lineCap = 'round';
  const s = Math.max(5, r * 0.32);
  switch (type) {
    case 'sieve': ctx.beginPath(); ctx.arc(0, 0, s * 0.55, -1.2, 1.2); ctx.stroke(); for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(0, i * s * 0.18); ctx.lineTo(s * 0.35, i * s * 0.18); ctx.stroke(); } break;
    case 'fang': ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.5); ctx.lineTo(s * 0.7, -s * 0.15); ctx.lineTo(s * 0.15, 0); ctx.lineTo(s * 0.7, s * 0.15); ctx.lineTo(-s * 0.1, s * 0.5); ctx.closePath(); ctx.fill(); break;
    case 'whip': ctx.beginPath(); ctx.moveTo(0, 0); for (let i = 1; i <= 12; i++) ctx.lineTo(i * s * 0.22, Math.sin(i * 0.9 - t * 14) * s * 0.25 * (i / 12)); ctx.stroke(); break;
    case 'cilia': for (let i = -3; i <= 3; i++) { ctx.save(); ctx.rotate(i * 0.22); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 0.45, Math.sin(t * 12 + i) * s * 0.12); ctx.stroke(); ctx.restore(); } break;
    case 'thorn': ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.28); ctx.lineTo(s * 0.95, 0); ctx.lineTo(-s * 0.1, s * 0.28); ctx.closePath(); ctx.fill(); break;
    case 'plate': ctx.beginPath(); ctx.ellipse(-s * 0.1, 0, s * 0.25, s * 0.6, 0, 0, 6.28); ctx.fill(); break;
    case 'feeler': ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.5, Math.sin(t * 3) * s * 0.4, s * 1.1, Math.sin(t * 3 + 1) * s * 0.2); ctx.stroke(); ctx.beginPath(); ctx.arc(s * 1.1, Math.sin(t * 3 + 1) * s * 0.2, s * 0.12, 0, 6.28); ctx.fill(); break;
    case 'vacuole': ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(-s * 0.6, 0, s * 0.35, 0, 6.28); ctx.fill(); ctx.globalAlpha = 1; break;
    case 'jet': ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.3); ctx.lineTo(s * 0.5, -s * 0.18); ctx.lineTo(s * 0.5, s * 0.18); ctx.lineTo(-s * 0.1, s * 0.3); ctx.closePath(); ctx.fill(); break;
    case 'murk': ctx.beginPath(); ctx.arc(-s * 0.2, 0, s * 0.32, 0, 6.28); ctx.fill(); ctx.fillStyle = '#1b1030'; ctx.beginPath(); ctx.arc(-s * 0.2, 0, s * 0.14, 0, 6.28); ctx.fill(); break;
    case 'zap': ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.35); ctx.lineTo(s * 0.25, -s * 0.05); ctx.lineTo(0, 0); ctx.lineTo(s * 0.35, s * 0.35); ctx.lineTo(-s * 0.05, s * 0.05); ctx.lineTo(s * 0.1, 0); ctx.closePath(); ctx.fill(); break;
    case 'bile': ctx.beginPath(); ctx.arc(-s * 0.1, 0, s * 0.22, 0, 6.28); ctx.fill(); ctx.beginPath(); ctx.arc(s * 0.22, s * 0.1, s * 0.1, 0, 6.28); ctx.fill(); break;
    case 'split': ctx.beginPath(); ctx.arc(s * 0.1, 0, s * 0.28, 0, 6.28); ctx.fill(); break;
  }
  ctx.restore();
}

// patterns are drawn clipped inside the body, in the second color
export const PATTERNS = ['Plain', 'Spots', 'Stripes', 'Rings', 'Speckles', 'Two-tone'];
function drawPattern(ctx, kind, col, r) {
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.globalAlpha = 0.55;
  if (kind === 1) { for (const [x, y, s] of [[0.1, -0.45, 0.16], [-0.45, 0.35, 0.2], [0.25, 0.5, 0.12], [-0.6, -0.3, 0.13], [0.55, 0.05, 0.1], [-0.1, 0.05, 0.09]]) { ctx.beginPath(); ctx.arc(x * r, y * r, s * r, 0, 6.28); ctx.fill(); } }
  else if (kind === 2) { ctx.lineWidth = r * 0.13; for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * r * 0.32, -r * 1.5); ctx.quadraticCurveTo(i * r * 0.32 + r * 0.15, 0, i * r * 0.32, r * 1.5); ctx.stroke(); } }
  else if (kind === 3) { ctx.lineWidth = r * 0.09; for (const k of [0.45, 0.75, 1.05]) { ctx.beginPath(); ctx.arc(-r * 0.1, 0, r * k, 0, 6.28); ctx.stroke(); } }
  else if (kind === 4) { for (let i = 0; i < 26; i++) { const a = i * 2.39996, d = Math.sqrt(i / 26) * r * 1.1; ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.045, 0, 6.28); ctx.fill(); } }
  else if (kind === 5) { ctx.beginPath(); ctx.rect(-r * 2, 0, r * 4, r * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
}

const BEHIND = new Set(['whip', 'vacuole', 'feeler']);

// c: { x, y, angle, mass, color, parts:[[type,a]], shape, seed, hurt, boost, human, shield }
export function drawCell(ctx, c, t, radius = radiusFor(c.mass)) {
  const r = radius;
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
  if (c.human) { ctx.shadowColor = c.color; ctx.shadowBlur = 25; }
  for (const [type, a] of c.parts) if (BEHIND.has(type)) drawPart(ctx, type, a, r, t + c.seed, c);
  ctx.shadowBlur = 0;
  bodyPath(ctx, r, c, t, c.seed);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.2);
  g.addColorStop(0, shade(c.color, 0.45)); g.addColorStop(0.7, c.color); g.addColorStop(1, shade(c.color, -0.35));
  ctx.fillStyle = c.hurt ? '#ff9b9b' : g; ctx.globalAlpha = c.bot ? 0.75 : 0.92; ctx.fill(); ctx.globalAlpha = 1;
  const look = c.look || {};
  if (look.pattern) { ctx.save(); ctx.clip(); drawPattern(ctx, look.pattern, look.color2 || '#102e36', r); ctx.restore(); bodyPath(ctx, r, c, t, c.seed); }
  ctx.lineWidth = Math.max(2, r * 0.08); ctx.strokeStyle = shade(c.color, 0.6); ctx.stroke();
  ctx.fillStyle = shade(c.color, -0.45); ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.ellipse(-r * 0.18, r * 0.08, r * 0.3, r * 0.36, -0.5, 0, 6.28); ctx.fill();
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(Math.cos(i * 1.7 + c.seed) * r * 0.5, Math.sin(i * 2.3 + c.seed) * r * 0.5, r * 0.08, 0, 6.28); ctx.fill(); }
  ctx.globalAlpha = 1;
  const eyes = look.eyes || 2, es = [0.13, 0.17, 0.22][look.eyeSize ?? 1];
  const spots = eyes === 1 ? [0] : eyes === 2 ? [-1, 1] : [-1.3, 0, 1.3];
  const ex = r * 0.45 * bodyScale(c, 0);
  for (const s of spots) {
    const y = s * r * 0.27;
    ctx.fillStyle = '#e8f9eb'; ctx.beginPath(); ctx.arc(ex, y, r * es, 0, 6.28); ctx.fill();
    ctx.fillStyle = '#102e36'; ctx.beginPath(); ctx.arc(ex + r * es * 0.35, y, r * es * 0.48, 0, 6.28); ctx.fill();
  }
  for (const [type, a] of c.parts) if (!BEHIND.has(type)) drawPart(ctx, type, a, r, t + c.seed, c);
  if (c.boost) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 2.4, 3.9); ctx.stroke(); }
  if (c.poison) { ctx.fillStyle = 'rgba(155,227,107,.35)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.1, 0, 6.28); ctx.fill(); }
  if (c.boss) { ctx.strokeStyle = 'rgba(255,121,156,.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r * 1.15 + Math.sin(t * 3) * 4, 0, 6.28); ctx.stroke(); }
  if (c.shield) { ctx.strokeStyle = '#dbf8e788'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, 6.28); ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore();
}
