import { createWorld } from './render.js';
const setState = createWorld(document.querySelector('#world'));
const connection = document.querySelector('#connection');
const events = new EventSource('/events');
events.onopen = () => { connection.textContent = 'Pond is live'; connection.classList.remove('offline'); };
events.onerror = () => { connection.textContent = 'Reconnecting…'; connection.classList.add('offline'); };
let lastRoster = 0;
events.onmessage = event => {
  const state = JSON.parse(event.data); setState(state);
  if (performance.now() - lastRoster < 250) return; lastRoster = performance.now();
  document.querySelector('#count').textContent = `${state.players.length} / 8`;
  const list = document.querySelector('#players'); list.replaceChildren();
  if (!state.players.length) { const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'The water’s ready. Be the first to dive in.'; list.append(empty); }
  for (const p of [...state.players].sort((a, b) => b.score - a.score)) {
    const row = document.createElement('div'); row.className = 'player-row';
    const dot = document.createElement('i'); dot.style.background = p.color; dot.style.color = p.color;
    const text = document.createElement('div'), name = document.createElement('strong'), detail = document.createElement('small'), score = document.createElement('em');
    name.textContent = p.name; detail.textContent = `Level ${p.level} · ${p.diet}`; score.textContent = p.score; text.append(name, detail); row.append(dot, text, score); list.append(row);
  }
};
let joinUrl = `${location.origin}/play`;
fetch('/api/info').then(r => r.json()).then(info => {
  const list = document.querySelector('#joinUrls'); list.replaceChildren();
  const urls = ['localhost', '127.0.0.1'].includes(location.hostname) ? info.joinUrls : [`${location.origin}/play`];
  if (!urls.length) { list.textContent = 'Connect this PC to Wi-Fi to show its phone address.'; return; }
  joinUrl = urls[0];
  for (const url of urls) { const link = document.createElement('a'); link.href = url; link.textContent = url.replace('http://', ''); list.append(link); }
}).catch(() => { document.querySelector('#joinUrls').textContent = 'Could not find the address. Check the server window.'; });
document.querySelector('#copy').onclick = async event => {
  try { await navigator.clipboard.writeText(joinUrl); event.target.textContent = 'Copied'; }
  catch { event.target.textContent = 'Select the address to copy'; }
  setTimeout(() => { event.target.textContent = 'Copy join address'; }, 2500);
};
document.querySelector('#fullscreen').onclick = async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { connection.textContent = 'Use your browser’s full screen option'; }
};
