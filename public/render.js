export const COLORS = ['#72efc1', '#ffb86c', '#b497ff', '#ff799c', '#7ad5ff', '#f5e681'];
export function cell(ctx, p, time, scale = 1) {
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle || 0); ctx.scale(scale, scale);
  const r = p.radius || 24, c = p.color || '#6f9ca8';
  ctx.lineCap = 'round'; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.globalAlpha = .6;
  for (let i = 0; i < 2 + (p.speed || 0); i++) {
    const offset = (i - (1 + (p.speed || 0)) / 2) * 9;
    ctx.beginPath(); ctx.moveTo(-r * .7, offset);
    ctx.bezierCurveTo(-r - 16, offset + Math.sin(time * 6 + i) * 18, -r - 29, offset + Math.cos(time * 5 + i) * 15, -r - 44, offset + Math.sin(time * 7 + i) * 9); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (p.shield > 0) { ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, Math.PI * 2); ctx.strokeStyle = '#dbf8e755'; ctx.lineWidth = 1.5; ctx.stroke(); }
  const gradient = ctx.createRadialGradient(-r * .25, -r * .3, r * .1, 0, 0, r * 1.2);
  gradient.addColorStop(0, c + 'dd'); gradient.addColorStop(.7, c + '66'); gradient.addColorStop(1, c + '22');
  ctx.fillStyle = gradient; ctx.strokeStyle = c; ctx.lineWidth = 1.7 + (p.armor || 0); ctx.shadowColor = c + '44'; ctx.shadowBlur = 20;
  ctx.beginPath();
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; const wobble = 1 + Math.sin(a * (p.shape === 'star' ? 5 : 3) + time * 2) * (p.shape === 'star' ? .13 : .035); const x = Math.cos(a) * r * wobble * (p.shape === 'oval' ? 1.25 : 1); const y = Math.sin(a) * r * wobble; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = c + '66'; ctx.beginPath(); ctx.ellipse(-r * .22, 1, r * .33, r * .4, -.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = c + '88'; ctx.lineWidth = 1; ctx.stroke();
  for (let i = 0; i < 5; i++) { const a = i * 2.4; ctx.fillStyle = c + '99'; ctx.beginPath(); ctx.arc(Math.cos(a) * r * .58, Math.sin(a) * r * .58, 1.8, 0, Math.PI * 2); ctx.fill(); }
  if (p.diet && p.diet !== 'herbivore') { ctx.strokeStyle = '#e9f8e0'; ctx.lineWidth = 2; for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(r * .83, side * 7); ctx.lineTo(r + 6 + (p.mouth || 0) * 3, side * 9); ctx.lineTo(r + 4, side * 2); ctx.stroke(); } }
  for (const side of [-1, 1]) { ctx.fillStyle = '#e8f9eb'; ctx.beginPath(); ctx.arc(r * .46, side * r * .36, r * .18, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#102e36'; ctx.beginPath(); ctx.arc(r * .51, side * r * .36, r * .09, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

export function createWorld(canvas) {
  const ctx = canvas.getContext('2d'); let state = null, last = performance.now(); const positions = new Map();
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(w * .5, h * .5, 0, w * .5, h * .5, w * .65); bg.addColorStop(0, '#16464d'); bg.addColorStop(.6, '#0c303a'); bg.addColorStop(1, '#061d27'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 55; i++) { const x = (i * 137.2 + Math.sin(now * .0001 + i) * 30) % w, y = (i * 71.7 + now * .003 * (1 + i % 3)) % h; ctx.beginPath(); ctx.arc(x, y, 1 + i % 3, 0, Math.PI * 2); ctx.fillStyle = '#a8e4c30a'; ctx.fill(); }
    if (state) {
      const left = w > 900 ? 340 : w > 600 ? 275 : 12, right = w > 900 ? 280 : w > 600 ? 220 : 12;
      const top = w > 600 ? 160 : 310, bottom = w > 600 ? 80 : 260;
      const scale = Math.max(.05, Math.min((w - left - right) / state.width, Math.max(70, h - top - bottom) / state.height));
      const ox = left + (w - left - right - state.width * scale) / 2, oy = top + Math.max(0, (h - top - bottom - state.height * scale) / 2);
      ctx.save(); ctx.translate(ox, oy); ctx.scale(scale, scale);
      ctx.fillStyle = '#28616a16'; ctx.strokeStyle = '#73b4b426'; ctx.lineWidth = 1 / scale; ctx.beginPath(); ctx.roundRect(0, 0, state.width, state.height, 90); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 18; i++) { const x = (i * 347) % state.width, y = (i * 509) % state.height; ctx.strokeStyle = '#80c9ad08'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(x, y, 110 + i % 4 * 30, 60 + i % 3 * 20, i, 0, Math.PI * 2); ctx.stroke(); }
      for (const f of state.food) { const pulse = 1 + .15 * Math.sin(now * .002 + f.id); ctx.fillStyle = f.type === 'plant' ? '#b4e783' : '#f1a8a3'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.beginPath(); if (f.type === 'plant') ctx.ellipse(f.x, f.y, 6 * pulse, 9 * pulse, f.id, 0, Math.PI * 2); else ctx.arc(f.x, f.y, 7 * pulse, 0, Math.PI * 2); ctx.fill(); }
      ctx.shadowBlur = 0;
      const active = new Set();
      for (const p of [...state.bots, ...state.players]) {
        active.add(p.id); let pos = positions.get(p.id);
        if (!pos || Math.hypot(pos.x - p.x, pos.y - p.y) > 200) { pos = { x: p.x, y: p.y, angle: p.angle }; positions.set(p.id, pos); }
        const blend = 1 - Math.exp(-dt * 18); pos.x += (p.x - pos.x) * blend; pos.y += (p.y - pos.y) * blend;
        pos.angle += Math.atan2(Math.sin(p.angle - pos.angle), Math.cos(p.angle - pos.angle)) * blend;
        cell(ctx, { ...p, ...pos }, now / 1000);
        if (p.name) { ctx.textAlign = 'center'; ctx.font = `500 ${Math.max(24, 11 / scale)}px Segoe UI, sans-serif`; ctx.fillStyle = '#e2f6e9'; ctx.fillText(p.name, pos.x, pos.y + p.radius + Math.max(30, 16 / scale));
          if (p.health < 95) { ctx.fillStyle = '#244149'; ctx.fillRect(pos.x - 25, pos.y - p.radius - 15, 50, 4); ctx.fillStyle = p.color; ctx.fillRect(pos.x - 25, pos.y - p.radius - 15, 50 * p.health / 100, 4); }
        }
      }
      for (const id of positions.keys()) if (!active.has(id)) positions.delete(id);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame); return value => { state = value; };
}
