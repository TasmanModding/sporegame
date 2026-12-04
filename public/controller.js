import { COLORS, cell } from './render.js';
const $ = s => document.querySelector(s);
let color = COLORS[0], token = null, id = null, current = null, editing = false, online = false, sending = false;
let vector = { x: 0, y: 0 }, dashHeld = false, joystickPointer = null;
const keys = new Set();
function stored(storage, key) { try { return storage.getItem(key); } catch { return null; } }
function save(storage, key, value) { try { value === null ? storage.removeItem(key) : storage.setItem(key, value); } catch {} }
token = stored(sessionStorage, 'tidal-token');
try { const d = JSON.parse(stored(localStorage, 'tidal-design')); if (d) { $('#name').value = d.name; $('#shape').value = d.shape; $('#diet').value = d.diet; color = COLORS.includes(d.color) ? d.color : color; } } catch {}
const draft = () => ({ name: $('#name').value, color, shape: $('#shape').value, diet: $('#diet').value });
function message(text) { $('#message').textContent = text; }
function showCreator() { $('#creator').hidden = false; $('#controls').hidden = true; resetInput(); }
function showControls() { $('#creator').hidden = true; $('#controls').hidden = false; editing = false; }
async function api(path, value = {}) {
  const response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...value }), signal: AbortSignal.timeout(4000) });
  const result = await response.json();
  if (!response.ok) { if (response.status === 401) { token = null; id = null; save(sessionStorage, 'tidal-token', null); showCreator(); $('#join').textContent = 'Dive into the pond'; } throw new Error(result.error || 'Could not connect.'); }
  return result;
}
function selectColor() { for (const button of $('#colors').children) button.setAttribute('aria-pressed', String(button.dataset.color === color)); }
COLORS.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.dataset.color = c; b.setAttribute('aria-label', ['Mint', 'Amber', 'Lilac', 'Coral', 'Sky', 'Lemon'][i]); b.onclick = () => { color = c; selectColor(); }; $('#colors').append(b); }); selectColor();
const ctx = $('#preview').getContext('2d');
function preview(time) { if (!$('#creator').hidden) { ctx.clearRect(0, 0, 400, 220); cell(ctx, { ...draft(), x: 205, y: 108, radius: 48, angle: -.15, speed: current?.speed || 0, armor: current?.armor || 0, mouth: current?.mouth || 0 }, time / 1000); $('#dietHint').textContent = { omnivore: 'Eat plants, nutrients & smaller organisms', herbivore: 'Eat green plants. Avoid wild organisms.', carnivore: 'Eat pink nutrients & smaller organisms' }[$('#diet').value]; } requestAnimationFrame(preview); } requestAnimationFrame(preview);
$('#createForm').onsubmit = async event => {
  event.preventDefault(); $('#join').disabled = true; message('');
  try {
    if (editing && token) await api('design', { design: draft() });
    else { const result = await api('join', { design: draft() }); token = result.token; id = result.id; save(sessionStorage, 'tidal-token', token); }
    save(localStorage, 'tidal-design', JSON.stringify(draft())); showControls();
  } catch (error) { message(error.message); } finally { $('#join').disabled = false; }
};
$('#edit').onclick = () => { editing = true; $('#join').textContent = 'Back to the pond'; showCreator(); };
$('#leave').onclick = async () => { try { await api('leave'); token = null; id = null; current = null; save(sessionStorage, 'tidal-token', null); $('#join').textContent = 'Dive into the pond'; showCreator(); message('You left the pond. Come back any time.'); } catch (error) { message(error.message); } };
for (const button of document.querySelectorAll('[data-part]')) button.onclick = async () => { try { await api('upgrade', { part: button.dataset.part }); message(`${button.querySelector('span').firstChild.textContent} evolved!`); } catch (error) { message(error.message); } };
const events = new EventSource('/events');
events.onopen = () => { online = true; $('#connection').textContent = 'Connected'; $('#connection').classList.remove('offline'); };
events.onerror = () => { online = false; resetInput(); $('#connection').textContent = 'Reconnecting…'; $('#connection').classList.add('offline'); };
events.onmessage = event => {
  const state = JSON.parse(event.data); const p = state.players.find(p => p.id === id); if (!p) return; current = p;
  $('#cellName').textContent = p.name; $('#cellName').style.color = p.color; $('#dna').textContent = p.dna; $('#level').textContent = p.level; $('#score').textContent = p.score;
  $('#health').value = p.health; $('#healthText').textContent = `${Math.ceil(p.health)}%`;
  $('#dashHint').textContent = p.dashCooldown > 0 ? `${p.dashCooldown.toFixed(1)}s` : 'READY';
  for (const button of document.querySelectorAll('[data-part]')) { const level = p[button.dataset.part]; button.disabled = level >= 3 || p.dna < (level + 1) * 5; button.querySelector('em').textContent = level >= 3 ? 'MAX' : `${(level + 1) * 5} DNA`; button.title = `Level ${level} of 3`; }
};
if (token) api('join', { design: draft() }).then(result => { token = result.token; id = result.id; save(sessionStorage, 'tidal-token', token); showControls(); }).catch(error => { token = null; save(sessionStorage, 'tidal-token', null); message(error.message); });
function resetInput() { vector = { x: 0, y: 0 }; dashHeld = false; keys.clear(); joystickPointer = null; $('#knob').style.transform = ''; }
function move(event) {
  const rect = $('#joystick').getBoundingClientRect(), radius = rect.width * .34;
  let x = (event.clientX - rect.left - rect.width / 2) / radius, y = (event.clientY - rect.top - rect.height / 2) / radius;
  const magnitude = Math.max(1, Math.hypot(x, y)); x /= magnitude; y /= magnitude; vector = { x, y };
  $('#knob').style.transform = `translate(${x * radius}px, ${y * radius}px)`;
}
$('#joystick').onpointerdown = event => { if (joystickPointer !== null) return; joystickPointer = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); move(event); };
$('#joystick').onpointermove = event => { if (event.pointerId === joystickPointer) move(event); };
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('#joystick').addEventListener(type, event => { if (event.pointerId === joystickPointer) { joystickPointer = null; vector = { x: 0, y: 0 }; $('#knob').style.transform = ''; } });
$('#dash').onpointerdown = event => { dashHeld = true; event.currentTarget.setPointerCapture(event.pointerId); };
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('#dash').addEventListener(type, () => { dashHeld = false; });
window.addEventListener('keydown', event => { if ($('#controls').hidden) return; const key = event.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright', ' '].includes(key)) { event.preventDefault(); keys.add(key); } });
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', resetInput); document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
setInterval(async () => {
  if (!token || !online || sending) return;
  sending = true;
  let x = vector.x, y = vector.y;
  if (keys.size) { x = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft')); y = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup')); }
  if ($('#controls').hidden || document.hidden) { x = 0; y = 0; }
  try { await api('input', { x, y, dash: !$('#controls').hidden && !document.hidden && (dashHeld || keys.has(' ')) }); }
  catch (error) { message(error.name === 'TimeoutError' ? 'Connection interrupted. Reconnecting…' : error.message); } finally { sending = false; }
}, 65);
