import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('LAN server: static routes, WebSocket play, private tokens, origin check', async () => {
  const port = 31000 + Math.floor(Math.random() * 2000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', (d) => { output += d; }); child.stderr.on('data', (d) => { output += d; });
  const open = (headers) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, headers ? { headers } : undefined), inbox = [];
    ws.onmessage = (e) => inbox.push(JSON.parse(e.data));
    ws.onopen = () => resolve({ ws, inbox, send: (o) => ws.send(JSON.stringify(o)) }); ws.onerror = reject;
  });
  const until = async (fn, ms = 3000) => { for (let t = 0; t < ms; t += 25) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timed out'); };
  try {
    await until(() => output.includes('Main screen:'));
    for (const path of ['/', '/play', '/host.js', '/controller.js', '/render.js', '/parts.js', '/style.css']) assert.equal((await fetch(base + path)).status, 200, path);
    assert.equal((await fetch(base + '/server.mjs')).status, 404);
    assert.equal((await fetch(base + '/../game.mjs')).status, 404);

    const host = await open(); host.send({ t: 'host' });
    const a = await open(), b = await open();
    a.send({ t: 'join', design: { name: 'Alpha' } }); b.send({ t: 'join', design: { name: 'Beta' } });
    const wa = await until(() => a.inbox.find((m) => m.t === 'welcome')), wb = await until(() => b.inbox.find((m) => m.t === 'welcome'));
    assert.notEqual(wa.token, wb.token);
    a.send({ t: 'design', design: { name: 'Alpha', parts: [{ type: 'sieve', a: 0 }] } });
    await until(() => a.inbox.find((m) => m.t === 'designResult' && m.ok));
    await until(() => a.inbox.find((m) => m.t === 'me' && m.alive));
    const snap = await until(() => [...host.inbox].reverse().find((m) => m.t === 's' && m.pl.some((p) => p.name === 'Alpha' && p.alive)));
    assert.equal(JSON.stringify(host.inbox).includes(wa.token), false, 'tokens never reach the big screen');
    assert.ok(snap.c.length > 5);

    // reconnecting with the token returns the same player
    a.ws.close(); const a2 = await open(); a2.send({ t: 'join', token: wa.token });
    assert.equal((await until(() => a2.inbox.find((m) => m.t === 'welcome'))).id, wa.id);

    // bad designs get a readable error
    b.send({ t: 'design', design: { parts: [{ type: 'whip', a: 0 }] } });
    assert.match((await until(() => b.inbox.find((m) => m.t === 'designResult' && !m.ok))).error, /mouth/);

    // other websites cannot connect
    await assert.rejects(open({ Origin: 'https://unrelated.example' }));
    for (const c of [host, a2, b]) c.ws.close();
  } finally { child.kill(); }
});
