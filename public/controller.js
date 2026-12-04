// Phone controller and microbe editor.
import { PARTS, PART_COLORS, TIERS, MUTATIONS, UPGRADES, UPGRADE_MAX, upgradeCost } from './parts.js';
import { drawCell, bodyScale, PATTERNS } from './render.js';

const $ = (s) => document.querySelector(s);
const COLORS = ['#72efc1', '#ffb86c', '#b497ff', '#ff799c', '#7ad5ff', '#f5e681', '#c3ff6b', '#ff6b6b'];
const SHAPES = ['Round', 'Oval', 'Lobed', 'Teardrop'];
const stored = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const save = (s, k, v) => { try { v === null ? s.removeItem(k) : s.setItem(k, v); } catch {} };

let ws = null, token = stored(sessionStorage, 'tidal-token');
let design = (() => { try { return JSON.parse(stored(localStorage, 'tidal-design')); } catch { return null; } })()
  || { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)], shape: 0, parts: [{ type: 'sieve', a: 0 }] };
let draft = null, selPart = null, joined = false, hasSwum = false;
let me = { dna: 0, alive: false, tier: 0, hp: 1, cd: [], respawnIn: 0 };

const screen = () => document.querySelector('.screen.on')?.id;
function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id); if (id === 'editor') resizePreview(); }
function toast(text, ms = 1800) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms); }
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
const send = (o) => ws?.readyState === 1 && ws.send(JSON.stringify(o));

// ---------- connection ----------
function connect() {
  ws = new WebSocket(`ws://${location.host}`);
  ws.onopen = () => { $('#conn').classList.remove('on'); send({ t: 'join', token, design }); };
  ws.onclose = () => { $('#conn').textContent = 'Reconnecting…'; $('#conn').classList.add('on'); resetInput(); setTimeout(connect, 1000); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'welcome') {
      token = m.token; save(sessionStorage, 'tidal-token', token); design = m.design; me.dna = m.dna;
      if (!joined) { joined = true; hasSwum = m.alive; if (m.alive) show('pad'); else openEditor(); }
    } else if (m.t === 'designResult') {
      if (m.ok) { me.dna = m.dna; design = m.design; save(localStorage, 'tidal-design', JSON.stringify(design)); hasSwum = true; show(me.alive || true ? 'pad' : 'dead'); toast('Evolved!'); }
      else { $('#edMsg').textContent = m.error; buzz(80); }
    } else if (m.t === 'me') onMe(m);
    else if (m.t === 'died') {
      buzz([200, 80, 200]); $('#mutate').classList.remove('on');
      $('#deadTitle').textContent = m.by ? `Swallowed by ${m.by}!` : 'Your cell burst!';
      $('#deadInfo').textContent = `You reached ${m.mass} mass and scored ${m.score}. Parts from bigger stages come off, and you get half their DNA back.`;
      if (screen() !== 'editor') show('dead');
    } else if (m.t === 'tierUp') {
      buzz([60, 40, 60, 40, 120]);
      toast(`You grew into a ${TIERS[m.tier].name}! New part slot and parts unlocked. Tap EVOLVE.`, 3200);
    } else if (m.t === 'extinct') {
      buzz([300, 100, 300]); $('#mutate').classList.remove('on');
      $('#deadTitle').textContent = 'Your species is extinct!';
      $('#deadInfo').textContent = `${m.by ? `${m.by} finished off your last cell. ` : ''}${m.left} species still fighting. Watch the big screen, the next round starts soon.`;
      if (screen() !== 'editor') show('dead');
    } else if (m.t === 'promoted') {
      buzz([80, 40, 80]); toast(`Your leader fell, but a brood member took over! ${m.left ? `${m.left} brood left.` : 'No brood left: hatch more!'}`, 3500);
    } else if (m.t === 'roundStart') {
      buzz([50, 50, 50, 50, 200]); $('#mutate').classList.remove('on'); toast(`Round ${m.round}! Last species standing wins. No respawns, so hatch a brood as extra lives.`, 4500); if (screen() !== 'editor') show('pad');
    } else if (m.t === 'roundOver') {
      buzz(m.you ? [100, 50, 100, 50, 400] : 200); toast(m.you ? '🏆 Your species won the round!' : m.winner ? `${m.winner}'s species won the round.` : 'Nobody survived this round.', 5000);
    } else if (m.t === 'mutate') {
      buzz([40, 30, 40]); showMutations(m.options);
    } else if (m.t === 'toast') {
      buzz([100, 50, 100]); toast(m.text, 3500);
    } else if (m.t === 'error') {
      if (m.rejoin) { token = null; save(sessionStorage, 'tidal-token', null); joined = false; send({ t: 'join', design }); }
      else toast(m.error);
    }
  };
}
connect();

let lastHp = 1;
function onMe(m) {
  const wasAlive = me.alive; me = m;
  $('#hMass').textContent = `${m.mass} mass`;
  $('#hTier').textContent = TIERS[m.tier].name + (m.tier < TIERS.length - 1 ? ` · next at ${TIERS[m.tier + 1].minMass}` : ' · top of the pond');
  $('#hRank').textContent = m.alive ? `#${m.rank}` : '#-';
  $('#hDna').textContent = m.dna;
  $('#hpfill').style.width = `${m.hp * 100}%`; $('#hpfill').classList.toggle('low', m.hp < 0.4);
  if (m.alive && m.hp < lastHp - 0.04) buzz(35);
  lastHp = m.hp;
  $('#evolveBtn').classList.toggle('ready', m.dna >= 6);
  renderAbilities(m.cd);
  renderBrood(m);
  if (!m.offer) $('#mutate').classList.remove('on');
  $('#mutReady').hidden = !(m.alive && m.offer && !$('#mutate').classList.contains('on'));
  if (m.muts.length) $('#hTier').textContent += ` · ${m.muts.map((k) => MUTATIONS[k].name).join(', ')}`;
  const war = m.mode === 'round' || m.mode === 'over';
  $('#roundInfo').textContent = war ? (m.inRound ? `⚔ ${m.speciesLeft} species left${m.wins ? ` · ${m.wins} 🏆` : ''}` : 'Waiting for the next round') : m.mode === 'countdown' ? `⚔ Species war in ${m.countdown}…` : `Free swim${m.wins ? ` · ${m.wins} 🏆` : ''}`;
  $('#roundInfo').classList.toggle('tide', !!m.inTide);
  if (m.inTide) $('#roundInfo').textContent = '☣ In the toxic tide! Swim to the middle!';
  if (m.inTide) buzz(20);
  if (!m.alive) {
    const blocked = war && (!m.inRound || m.extinct);
    $('#respawn').hidden = blocked;
    if (blocked && !m.extinct) { $('#deadTitle').textContent = 'Round in progress'; $('#deadInfo').textContent = 'You will join when the next round starts. Watch the big screen!'; }
    $('#respawn').disabled = m.respawnIn > 0;
    $('#respawn').textContent = m.respawnIn > 0 ? `Respawn in ${Math.ceil(m.respawnIn / 1000)}` : 'Respawn';
    if (screen() === 'pad') show('dead');
  } else if (!wasAlive && screen() === 'dead') show('pad');
  if (screen() === 'editor') { updateEditorInfo(); if (!$('#upgPanel').hidden) buildUpgrades(); if (draft && m.tier !== draft._tier) buildPalette(); }
}

// ---------- abilities ----------
let abilKey = '';
function renderAbilities(cd) {
  const key = cd.map((c) => c[0]).join();
  if (key !== abilKey) {
    abilKey = key; const box = $('#abil'); box.replaceChildren();
    cd.forEach(([a], i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'round ability'; b.style.background = PART_COLORS[a];
      b.textContent = PARTS[a].name; const v = document.createElement('div'); v.className = 'cdv'; b.append(v);
      const fire = (e) => { e.preventDefault(); send({ t: 'ab', a }); buzz(20); };
      b.addEventListener('touchstart', fire, { passive: false }); b.addEventListener('mousedown', fire);
      box.append(b);
    });
  }
  cd.forEach(([, v], i) => { const el = $('#abil').children[i]; if (el) el.querySelector('.cdv').style.height = `${v * 100}%`; });
}

// ---------- brood ----------
function renderBrood(m) {
  const row = $('#broodRow');
  row.classList.toggle('locked', !m.alive || m.broodCap === 0);
  const h = $('#hatch');
  if (m.broodCap === 0) { h.textContent = `🐣 Brood unlocks at ${TIERS[1].name}`; h.disabled = true; }
  else { h.textContent = `🐣 Hatch · ${m.broodCost} DNA  (${m.brood}/${m.broodCap})`; h.disabled = m.brood >= m.broodCap || m.dna < m.broodCost; }
  for (const b of $('#modes').children) b.classList.toggle('sel', b.dataset.mode === m.broodMode);
}
$('#hatch').onclick = () => { send({ t: 'hatch' }); buzz(25); };
for (const b of $('#modes').children) b.onclick = () => { send({ t: 'mode', mode: b.dataset.mode }); for (const x of $('#modes').children) x.classList.toggle('sel', x === b); buzz(10); };

// ---------- mutations ----------
function showMutations(options) {
  const box = $('#mutOptions'); box.replaceChildren();
  for (const k of options) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mut';
    const n = document.createElement('b'); n.textContent = MUTATIONS[k].name;
    const d = document.createElement('small'); d.textContent = MUTATIONS[k].desc;
    b.append(n, d);
    b.onclick = () => { send({ t: 'mutate', key: k }); $('#mutate').classList.remove('on'); toast(`${MUTATIONS[k].name}!`); buzz(40); };
    box.append(b);
  }
  resetInput(); $('#toast').classList.remove('on'); $('#mutate').classList.add('on');
}
$('#mutLater').onclick = () => $('#mutate').classList.remove('on');
$('#mutReady').onclick = () => me.offer && showMutations(me.offer);

// ---------- joystick + boost ----------
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, keys = new Set();
let boost = false;
const zone = $('#stickZone'), base = $('#stickBase'), knob = $('#stickKnob'), R = 60;
function stickStart(id, cx, cy) {
  const rect = zone.getBoundingClientRect();
  Object.assign(stick, { id, ox: cx, oy: cy });
  base.style.display = 'block'; base.style.left = `${cx - rect.left}px`; base.style.top = `${cy - rect.top}px`;
  $('#stickHint').style.display = 'none'; stickMove(cx, cy);
}
function stickMove(cx, cy) {
  let dx = cx - stick.ox, dy = cy - stick.oy; const d = Math.hypot(dx, dy);
  if (d > R) { dx = dx / d * R; dy = dy / d * R; }
  stick.x = dx / R; stick.y = dy / R;
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}
function stickEnd() { stick.id = null; stick.x = stick.y = 0; knob.style.transform = 'translate(-50%,-50%)'; base.style.display = 'none'; }
function resetInput() { stickEnd(); boost = false; keys.clear(); $('#boost').classList.remove('on'); }
zone.addEventListener('pointerdown', (e) => { if (stick.id === null) { zone.setPointerCapture(e.pointerId); stickStart(e.pointerId, e.clientX, e.clientY); } });
zone.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) stickMove(e.clientX, e.clientY); });
for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, (e) => { if (e.pointerId === stick.id) stickEnd(); });
const bb = $('#boost');
bb.addEventListener('pointerdown', (e) => { bb.setPointerCapture(e.pointerId); boost = true; bb.classList.add('on'); buzz(15); });
for (const ev of ['pointerup', 'pointercancel']) bb.addEventListener(ev, () => { boost = false; bb.classList.remove('on'); });
addEventListener('keydown', (e) => {
  if (screen() !== 'pad') return;
  keys.add(e.code);
  const n = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
  if (n !== undefined && me.cd[n]) send({ t: 'ab', a: me.cd[n][0] });
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', resetInput);
document.addEventListener('visibilitychange', () => document.hidden && resetInput());

setInterval(() => {
  if (screen() !== 'pad') return;
  let { x, y } = stick;
  const kx = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft'));
  const ky = (keys.has('KeyS') || keys.has('ArrowDown')) - (keys.has('KeyW') || keys.has('ArrowUp'));
  if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; }
  send({ t: 'in', x: +x.toFixed(2), y: +y.toFixed(2), b: boost || keys.has('Space') ? 1 : 0 });
}, 33);

// ---------- dead screen ----------
$('#respawn').onclick = () => { send({ t: 'spawn' }); show('pad'); };
$('#deadEdit').onclick = () => openEditor();
$('#evolveBtn').onclick = () => openEditor();
$('#leave').onclick = () => { send({ t: 'leave' }); token = null; save(sessionStorage, 'tidal-token', null); joined = false; hasSwum = false; toast('You left the pond. Come back any time.'); send({ t: 'join', design }); };

// ---------- editor ----------
const cost = (parts) => parts.reduce((s, p) => s + PARTS[p.type].cost, 0);
const tierNow = () => (me.alive ? me.tier : 0);
const BODY_N = 8;
const PRESETS = {
  Round: [1, 1, 1, 1, 1, 1, 1, 1],
  Long: [1.3, 0.85, 0.8, 0.85, 1.3, 0.85, 0.8, 0.85],
  Wide: [0.8, 1, 1.3, 1, 0.8, 1, 1.3, 1],
  Arrow: [1.4, 0.9, 0.8, 0.9, 1.05, 1.15, 1.05, 0.9],
  Bean: [1.05, 1.15, 1.1, 0.8, 1.05, 1.15, 1.1, 0.8],
  Star: [1.3, 0.8, 1.3, 0.8, 1.3, 0.8, 1.3, 0.8],
};
const COLORS2 = ['#102e36', '#ffffff', '#f5e681', '#ff6b6b', '#7a5cff', '#2f6b3a', '#ff9f43', '#1b1030'];
let tab = 'look';

function hsl2hex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}
function hexHue(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}

function openEditor() {
  resetInput(); send({ t: 'in', x: 0, y: 0, b: 0 });
  draft = JSON.parse(JSON.stringify(design));
  draft.body ||= [...PRESETS.Round]; draft.color2 ||= COLORS2[0]; draft.pattern ??= 0; draft.eyes ??= 2; draft.eyeSize ??= 1;
  // when you respawn you start small, so plan with starting parts only
  if (!me.alive) draft.parts = draft.parts.filter((p) => PARTS[p.type].tier === 0).slice(0, TIERS[0].slots);
  $('#name').value = draft.name || '';
  $('#edCancel').style.display = hasSwum ? '' : 'none';
  selPart = null; buildLook(); buildDiet(); buildPalette();
  show('editor'); setTab(me.alive ? 'parts' : 'look'); updateEditorInfo();
  if (me.alive) $('#edMsg').textContent = 'Careful: your cell keeps drifting in the pond while you edit!';
}
$('#edCancel').onclick = () => show(me.alive ? 'pad' : 'dead');
$('#edGo').onclick = () => {
  draft.name = $('#name').value.trim() || 'Little cell';
  if (!draft.parts.some((p) => PARTS[p.type].kind === 'mouth')) { $('#edMsg').textContent = 'Your microbe needs a mouth to eat! Add one in Parts.'; buzz(80); return; }
  const { _tier, ...d } = draft;
  send({ t: 'design', design: d });
};

function chips(box, items, isSel, onPick, cls = 'chip') {
  box.replaceChildren();
  items.forEach((it, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = cls + (isSel(it, i) ? ' sel' : '');
    if (it.color) { b.style.background = it.color; b.setAttribute('aria-label', it.label || it.color); } else b.textContent = it.label;
    b.onclick = () => { onPick(it, i); buildLook(); buzz(8); };
    box.append(b);
  });
}
function buildLook() {
  const same = (a, b) => a && b && a.every((v, i) => Math.abs(v - b[i]) < 0.01);
  chips($('#presets'), Object.keys(PRESETS).map((k) => ({ label: k })), (it) => same(draft.body, PRESETS[it.label]), (it) => { draft.body = [...PRESETS[it.label]]; });
  chips($('#colors'), COLORS.map((c) => ({ color: c })), (it) => it.color === draft.color, (it) => { draft.color = it.color; }, 'swatch');
  $('#hue').value = hexHue(draft.color);
  chips($('#patterns'), PATTERNS.map((n) => ({ label: n })), (it, i) => i === draft.pattern, (it, i) => { draft.pattern = i; });
  chips($('#colors2'), COLORS2.map((c) => ({ color: c })), (it) => it.color === draft.color2, (it) => { draft.color2 = it.color; }, 'swatch');
  chips($('#eyes'), [1, 2, 3].map((n) => ({ label: '👁'.repeat(n) })), (it, i) => i + 1 === draft.eyes, (it, i) => { draft.eyes = i + 1; });
  chips($('#eyeSize'), ['S', 'M', 'L'].map((n) => ({ label: n })), (it, i) => i === draft.eyeSize, (it, i) => { draft.eyeSize = i; });
}
$('#hue').addEventListener('input', (e) => { draft.color = hsl2hex(+e.target.value, 70, 68); for (const b of $('#colors').children) b.classList.remove('sel'); });

// ---------- diet: swaps your mouths ----------
function dietOf(parts) { const s = parts.some((p) => p.type === 'sieve'), f = parts.some((p) => p.type === 'fang'); return s && f ? 'omni' : f ? 'hunter' : 'grazer'; }
function buildDiet() { const d = dietOf(draft.parts); for (const b of $('#diet').querySelectorAll('button')) b.classList.toggle('sel', b.dataset.diet === d); }
for (const b of $('#diet').querySelectorAll('button')) b.onclick = () => {
  const rest = draft.parts.filter((p) => PARTS[p.type].kind !== 'mouth');
  const mouths = { grazer: [{ type: 'sieve', a: 0 }], hunter: [{ type: 'fang', a: 0 }], omni: [{ type: 'fang', a: 0.35 }, { type: 'sieve', a: -0.35 }] }[b.dataset.diet];
  draft.parts = [...mouths, ...rest];
  const tier = tierNow();
  if (draft.parts.length > TIERS[tier].slots) { draft.parts = draft.parts.slice(0, TIERS[tier].slots); $('#edMsg').textContent = 'Not enough slots, so a part came off to make room.'; }
  else $('#edMsg').textContent = { grazer: 'Grazer: eats green algae.', hunter: 'Hunter: eats meat and swallows smaller cells.', omni: 'Omnivore: eats everything, a bit less from each bite. Uses two slots.' }[b.dataset.diet];
  buildDiet(); updateEditorInfo();
};

// ---------- tabs and upgrades ----------
function setTab(t) {
  tab = t;
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('sel', b.dataset.tab === t);
  $('#lookPanel').hidden = t !== 'look'; $('#partsPanel').hidden = t !== 'parts'; $('#upgPanel').hidden = t !== 'upg';
  $('#previewWrap').hidden = t === 'upg'; $('#edMsg').hidden = t === 'upg';
  $('#edMsg').textContent = t === 'look' ? 'Drag the dots on the body to sculpt its shape.' : t === 'parts' ? 'Pick a part, then tap the body to attach it. Drag a part to move it, tap it to remove it.' : '';
  if (t === 'upg') buildUpgrades(); else requestAnimationFrame(resizePreview);
}
for (const b of document.querySelectorAll('.tab')) b.onclick = () => setTab(b.dataset.tab);
function buildUpgrades() {
  const box = $('#upgList'); box.replaceChildren();
  const levels = me.levels || {}, cap = me.levelCap || 1;
  for (const [k, u] of Object.entries(UPGRADES)) {
    const lv = levels[k] || 0, row = document.createElement('div'); row.className = 'upg';
    const info = document.createElement('div');
    const n = document.createElement('b'); n.textContent = `${u.icon} ${u.name}`;
    const pips = document.createElement('span'); pips.className = 'pips';
    for (let i = 0; i < UPGRADE_MAX; i++) { const d = document.createElement('i'); d.className = i < Math.min(lv, cap) ? 'on' : i < lv ? 'held' : ''; pips.append(d); }
    const d = document.createElement('small'); d.textContent = `Each level: ${u.per}`;
    info.append(n, pips, d);
    const buy = document.createElement('button'); buy.type = 'button'; buy.className = 'primary';
    if (lv >= UPGRADE_MAX) { buy.textContent = 'MAX'; buy.disabled = true; }
    else { const c = upgradeCost(lv); buy.textContent = `+1 · ${c} DNA`; buy.disabled = me.dna < c; buy.onclick = () => { send({ t: 'upgrade', key: k }); buzz(20); }; }
    row.append(info, buy); box.append(row);
  }
}

function buildPalette() {
  const tier = tierNow(); draft._tier = tier;
  const box = $('#palette'); box.replaceChildren();
  for (const [k, p] of Object.entries(PARTS)) {
    const locked = p.tier > tier, el = document.createElement('button');
    el.type = 'button'; el.className = 'part' + (locked ? ' locked' : '') + (selPart === k ? ' sel' : '');
    const head = document.createElement('b'), dot = document.createElement('i'), nm = document.createElement('span'), c = document.createElement('em');
    dot.style.background = PART_COLORS[k]; nm.textContent = p.name + (p.kind === 'active' ? ' ⚡' : ''); c.textContent = p.cost;
    head.append(dot, nm, c);
    const d = document.createElement('small'); d.textContent = locked ? `🔒 Grow to ${TIERS[p.tier].name}` : p.desc;
    el.append(head, d);
    el.onclick = () => {
      if (locked) { $('#edMsg').textContent = `${p.name} unlocks when you grow to ${TIERS[p.tier].name}.`; return; }
      selPart = selPart === k ? null : k; buildPalette();
      $('#edMsg').textContent = selPart ? `Tap your cell where ${p.name} should go. The eyes point forward.` : '';
    };
    box.append(el);
  }
}
function updateEditorInfo() {
  if (!draft) return;
  const tier = tierNow(), delta = cost(draft.parts) - cost(design.parts), price = delta > 0 ? delta : -Math.floor(-delta / 2);
  $('#dnaBox').textContent = `🧬 ${me.dna}`;
  $('#slots').textContent = tab === 'parts' ? `${draft.parts.length} / ${TIERS[tier].slots} part slots · ${TIERS[tier].name}` : '';
  $('#edGo').textContent = price > 0 ? `Evolve · ${price} DNA` : price < 0 ? `Evolve · +${-price} DNA back` : me.alive ? 'Back to the pond' : 'Dive in';
  $('#edGo').disabled = price > me.dna;
}

// ---------- live preview: same drawing as the big screen; front (eyes) points up ----------
const pv = $('#preview'), pctx = pv.getContext('2d');
let pvR = 60, seed = Math.random() * 100, drag = null;
function resizePreview() {
  const r = pv.getBoundingClientRect(), d = devicePixelRatio || 1;
  pv.width = r.width * d; pv.height = r.height * d; pctx.setTransform(d, 0, 0, d, 0, 0);
  pvR = Math.min(r.width, r.height) * 0.3;
}
addEventListener('resize', () => screen() === 'editor' && resizePreview());
function geom() { const r = pv.getBoundingClientRect(); return { cx: r.width / 2, cy: r.height / 2, rect: r }; }
const previewCell = () => ({ color: draft.color, shape: 0, look: { body: draft.body, color2: draft.color2, pattern: draft.pattern, eyes: draft.eyes, eyeSize: draft.eyeSize }, parts: draft.parts.map((p) => [p.type, p.a]), seed });
// part angle a (0 = front) -> point on screen
function rimPoint(a, scale = 1.05) { const { cx, cy } = geom(), c = previewCell(), sa = a - Math.PI / 2, rr = pvR * bodyScale(c, a) * scale; return { x: cx + Math.cos(sa) * rr, y: cy + Math.sin(sa) * rr }; }
function previewLoop(now) {
  if (screen() === 'editor' && draft && tab !== 'upg') {
    const { cx, cy, rect } = geom();
    pctx.clearRect(0, 0, rect.width, rect.height);
    drawCell(pctx, { ...previewCell(), x: cx, y: cy, angle: -Math.PI / 2 }, now / 1000, pvR);
    pctx.lineWidth = 2;
    if (tab === 'look') {
      for (let i = 0; i < BODY_N; i++) {
        const pt = rimPoint((i / BODY_N) * Math.PI * 2, 1);
        pctx.fillStyle = drag && drag.kind === 'body' && drag.i === i ? '#f5e681' : '#ffffffcc'; pctx.strokeStyle = '#102e36';
        pctx.beginPath(); pctx.arc(pt.x, pt.y, 9, 0, 6.28); pctx.fill(); pctx.stroke();
      }
    } else {
      for (const p of draft.parts) {
        const pt = rimPoint(p.a);
        pctx.strokeStyle = selPart ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.4)';
        pctx.beginPath(); pctx.arc(pt.x, pt.y, 15, 0, 6.28); pctx.stroke();
      }
    }
  }
  requestAnimationFrame(previewLoop);
}
requestAnimationFrame(previewLoop);

function local(e) { const { rect } = geom(); return { x: e.clientX - rect.left, y: e.clientY - rect.top }; }
function partAngleAt(x, y) { const { cx, cy } = geom(); const a = Math.atan2(y - cy, x - cx) + Math.PI / 2; return Math.atan2(Math.sin(a), Math.cos(a)); }
pv.addEventListener('pointerdown', (e) => {
  const { x, y } = local(e);
  if (tab === 'look') {
    for (let i = 0; i < BODY_N; i++) { const pt = rimPoint((i / BODY_N) * Math.PI * 2, 1); if (Math.hypot(pt.x - x, pt.y - y) < 24) { drag = { kind: 'body', i }; pv.setPointerCapture(e.pointerId); return; } }
    return;
  }
  for (let i = draft.parts.length - 1; i >= 0; i--) {
    const pt = rimPoint(draft.parts[i].a);
    if (Math.hypot(pt.x - x, pt.y - y) < 22) { drag = { kind: 'part', i, x, y, moved: false }; pv.setPointerCapture(e.pointerId); return; }
  }
  if (!selPart) { $('#edMsg').textContent = 'Pick a part from the list first.'; return; }
  const tier = tierNow();
  if (draft.parts.length >= TIERS[tier].slots) { $('#edMsg').textContent = `No free slots. Grow bigger for more (${TIERS[tier].slots} now).`; buzz(60); return; }
  draft.parts.push({ type: selPart, a: +partAngleAt(x, y).toFixed(2) });
  $('#edMsg').textContent = `Attached ${PARTS[selPart].name}. Drag it to move it.`; buzz(15); buildDiet(); updateEditorInfo();
});
pv.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const { x, y } = local(e), { cx, cy } = geom();
  if (drag.kind === 'body') {
    draft.body[drag.i] = +Math.max(0.7, Math.min(1.4, Math.hypot(x - cx, y - cy) / pvR)).toFixed(2);
  } else {
    if (Math.hypot(x - drag.x, y - drag.y) > 6) drag.moved = true;
    if (drag.moved) draft.parts[drag.i].a = +partAngleAt(x, y).toFixed(2);
  }
});
const endDrag = () => {
  if (drag && drag.kind === 'part' && !drag.moved) {
    const p = draft.parts.splice(drag.i, 1)[0]; $('#edMsg').textContent = `Removed ${PARTS[p.type].name}.`; buildDiet(); updateEditorInfo();
  } else if (drag && drag.kind === 'body') buildLook();
  drag = null;
};
pv.addEventListener('pointerup', endDrag); pv.addEventListener('pointercancel', () => { drag = null; });
