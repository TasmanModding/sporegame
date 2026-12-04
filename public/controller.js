// Phone controller and microbe editor.
import { PARTS, PART_COLORS, TIERS, MUTATIONS, UPGRADES, UPGRADE_MAX, upgradeCost } from './parts.js';
import { drawCell, shapeScale } from './render.js';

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
  if (!m.alive) {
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
function openEditor() {
  resetInput(); send({ t: 'in', x: 0, y: 0, b: 0 });
  draft = JSON.parse(JSON.stringify(design));
  // when you respawn you start small, so plan with starting parts only
  if (!me.alive) draft.parts = draft.parts.filter((p) => PARTS[p.type].tier === 0).slice(0, TIERS[0].slots);
  $('#name').value = draft.name || '';
  $('#edMsg').textContent = me.alive ? 'Careful: your cell keeps drifting in the pond while you edit!' : 'Pick a part below, then tap your cell to attach it. Tap a part on the cell to remove it.';
  $('#edCancel').style.display = hasSwum ? '' : 'none';
  selPart = null; buildColors(); buildShapes(); buildDiet(); buildPalette(); setTab('body'); show('editor'); updateEditorInfo();
}
$('#edCancel').onclick = () => show(me.alive ? 'pad' : 'dead');
$('#edGo').onclick = () => {
  draft.name = $('#name').value.trim() || 'Little cell';
  if (!draft.parts.some((p) => PARTS[p.type].kind === 'mouth')) { $('#edMsg').textContent = 'Your microbe needs a mouth to eat!'; buzz(80); return; }
  const { _tier, ...d } = draft;
  send({ t: 'design', design: d });
};
function buildColors() {
  const box = $('#colors'); box.replaceChildren();
  for (const c of COLORS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch' + (c === draft.color ? ' sel' : ''); b.style.background = c; b.setAttribute('aria-label', `Color ${c}`); b.onclick = () => { draft.color = c; buildColors(); }; box.append(b); }
}
function buildShapes() {
  const box = $('#shapes'); box.replaceChildren();
  SHAPES.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (i === draft.shape ? ' sel' : ''); b.textContent = n; b.onclick = () => { draft.shape = i; buildShapes(); }; box.append(b); });
}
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
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('sel', b.dataset.tab === t);
  for (const id of ['#colors', '#shapes', '#diet', '#previewWrap', '#edMsg', '#palette']) $(id).hidden = t !== 'body';
  $('#upgPanel').hidden = t !== 'upg';
  $('#edGo').parentElement.hidden = false;
  if (t === 'upg') buildUpgrades(); else resizePreview();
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
  $('#slots').textContent = `${draft.parts.length} / ${TIERS[tier].slots} part slots · ${TIERS[tier].name}`;
  $('#edGo').textContent = price > 0 ? `Evolve · ${price} DNA` : price < 0 ? `Evolve · +${-price} DNA back` : me.alive ? 'Back to the pond' : 'Dive in';
  $('#edGo').disabled = price > me.dna;
}

// live preview using the same drawing as the big screen; front (eyes) points up
const pv = $('#preview'), pctx = pv.getContext('2d');
let pvR = 60, seed = Math.random() * 100;
function resizePreview() {
  const r = pv.getBoundingClientRect(), d = devicePixelRatio || 1;
  pv.width = r.width * d; pv.height = r.height * d; pctx.setTransform(d, 0, 0, d, 0, 0);
  pvR = Math.min(r.width, r.height) * 0.27;
}
addEventListener('resize', () => screen() === 'editor' && resizePreview());
function geom() { const r = pv.getBoundingClientRect(); return { cx: r.width / 2, cy: r.height / 2, rect: r }; }
function previewLoop(now) {
  if (screen() === 'editor' && draft) {
    const { cx, cy, rect } = geom();
    pctx.clearRect(0, 0, rect.width, rect.height);
    drawCell(pctx, { x: cx, y: cy, angle: -Math.PI / 2, color: draft.color, shape: draft.shape, parts: draft.parts.map((p) => [p.type, p.a]), seed }, now / 1000, pvR);
    // tap targets for removing parts
    for (const p of draft.parts) {
      const sa = p.a - Math.PI / 2, rr = pvR * shapeScale(draft.shape, p.a) * 1.05;
      pctx.strokeStyle = selPart ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.35)'; pctx.lineWidth = 1.5;
      pctx.beginPath(); pctx.arc(cx + Math.cos(sa) * rr, cy + Math.sin(sa) * rr, 15, 0, 6.28); pctx.stroke();
    }
  }
  requestAnimationFrame(previewLoop);
}
requestAnimationFrame(previewLoop);
pv.addEventListener('click', (e) => {
  const { cx, cy, rect } = geom(), x = e.clientX - rect.left, y = e.clientY - rect.top;
  let a = Math.atan2(y - cy, x - cx) + Math.PI / 2; a = Math.atan2(Math.sin(a), Math.cos(a));
  for (let i = 0; i < draft.parts.length; i++) {
    const p = draft.parts[i], sa = p.a - Math.PI / 2, rr = pvR * shapeScale(draft.shape, p.a) * 1.05;
    if (Math.hypot(cx + Math.cos(sa) * rr - x, cy + Math.sin(sa) * rr - y) < 20) {
      draft.parts.splice(i, 1); $('#edMsg').textContent = `Removed ${PARTS[p.type].name}.`; buildDiet(); updateEditorInfo(); return;
    }
  }
  if (!selPart) { $('#edMsg').textContent = 'Pick a part from the list first.'; return; }
  const tier = tierNow();
  if (draft.parts.length >= TIERS[tier].slots) { $('#edMsg').textContent = `No free slots. Grow bigger for more (${TIERS[tier].slots} now).`; buzz(60); return; }
  draft.parts.push({ type: selPart, a: +a.toFixed(2) });
  $('#edMsg').textContent = `Attached ${PARTS[selPart].name}.`; buzz(15); buildDiet(); updateEditorInfo();
});
