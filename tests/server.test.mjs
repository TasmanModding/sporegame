import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('HTTP multiplayer integration: static routes, independent inputs, reconnect, streams and validation', async () => {
  const port = 31000 + Math.floor(Math.random() * 2000);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', data => { output += data; }); child.stderr.on('data', data => { output += data; });
  try {
    for (let i = 0; i < 100; i++) { if (output.includes('Main screen:')) break; await new Promise(r => setTimeout(r, 50)); }
    assert.match(output, /Main screen:/);
    for (const path of ['/', '/play', '/host.js', '/controller.js', '/style.css']) assert.equal((await fetch(base + path)).status, 200);
    const post = async (path, value, extra = {}) => fetch(base + '/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(value) });
    const a = await (await post('join', { design: { name: 'Alpha' } })).json();
    const b = await (await post('join', { design: { name: 'Beta', color: '#7ad5ff' } })).json();
    assert.notEqual(a.token, b.token);
    const before = await (await fetch(base + '/api/state')).json();
    await post('input', { token: a.token, x: 1, y: 0 });
    await new Promise(r => setTimeout(r, 150));
    const after = await (await fetch(base + '/api/state')).json();
    assert.ok(after.players.find(p => p.id === a.id).x > before.players.find(p => p.id === a.id).x);
    assert.equal(after.players.find(p => p.id === b.id).x, before.players.find(p => p.id === b.id).x);
    assert.equal(JSON.stringify(after).includes(a.token), false);
    assert.deepEqual(await (await post('join', { token: a.token })).json(), a);
    assert.equal((await post('input', { token: 'invalid', x: 1 })).status, 401);
    assert.equal((await post('join', {}, { Origin: 'https://unrelated.example' })).status, 403);
    assert.equal((await post('join', { design: { name: 'x'.repeat(5000) } })).status, 400);
    assert.equal((await fetch(base + '/server.mjs')).status, 404);
    const abort = new AbortController(); const stream = await fetch(base + '/events', { signal: abort.signal });
    assert.match(stream.headers.get('content-type'), /event-stream/);
    const reader = stream.body.getReader(); const chunk = new TextDecoder().decode((await reader.read()).value);
    assert.match(chunk, /Alpha/); await reader.cancel(); abort.abort();
    await post('leave', { token: b.token });
    assert.equal((await (await fetch(base + '/api/state')).json()).players.length, 1);
    const players = [a, ...await Promise.all(Array.from({ length: 7 }, async (_, i) => (await post('join', { design: { name: `Phone ${i + 2}` } })).json()))];
    assert.equal(new Set(players.map(p => p.id)).size, 8);
    assert.equal((await post('join', { design: { name: 'Ninth phone' } })).status, 400);
    assert.deepEqual(await (await post('join', { token: a.token })).json(), a);
    const fullBefore = await (await fetch(base + '/api/state')).json();
    await Promise.all(players.map(p => post('input', { token: p.token, x: 0, y: 1 })));
    await new Promise(r => setTimeout(r, 150));
    const fullAfter = await (await fetch(base + '/api/state')).json();
    assert.equal(fullAfter.players.length, 8);
    for (const player of fullAfter.players) assert.ok(player.y > fullBefore.players.find(p => p.id === player.id).y);
  } finally { const exited = once(child, 'exit'); child.kill(); await exited; }
});
