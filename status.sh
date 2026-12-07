#!/bin/sh
# Quick health check from any laptop on the Wi-Fi.
#
# usage: ./status.sh <server-ip> <password>          who's connected, what's queued
#        ./status.sh <server-ip> <password> --ping   also send a tiny job to check a worker answers

cd "$(dirname "$0")"
SERVER="http://${1:?usage: ./status.sh <server-ip> <password> [--ping]}:7777"
PASSWORD="${2:?usage: ./status.sh <server-ip> <password> [--ping]}"

node --input-type=module - "$SERVER" "$PASSWORD" "$3" <<'EOF'
const [server, password, flag] = process.argv.slice(2);
const auth = { authorization: `Bearer ${password}`, 'content-type': 'application/json' };
const get = async (p) => (await fetch(server + p, { headers: auth })).json();
const fail = (msg) => { console.log(`FAIL  ${msg}`); process.exit(1); };

let health;
try { health = await get('/health'); } catch { fail(`can't reach ${server}`); }
console.log(`ok    server is up, orchestrator: ${health.orchestrator || 'off'}`);

const workers = await get('/workers');
const online = workers.filter((w) => w.online);
console.log(`${online.length ? 'ok  ' : 'FAIL'}  ${online.length} of ${workers.length} workers online`);
for (const w of workers) {
  const state = !w.online ? 'offline' : w.current ? 'working' : 'idle';
  console.log(`        ${w.name.padEnd(16)} ${state.padEnd(8)} ${w.queue.length} queued, ${w.done} done, ${w.failed} failed`);
}
const jobs = await get('/jobs');
const count = (s) => jobs.filter((j) => j.status === s).length;
console.log(`        jobs: ${count('running')} running, ${count('queued')} queued, ${count('done')} done, ${count('failed')} failed`);

if (flag !== '--ping') process.exit(0);
if (!online.length) fail('no workers online to answer');

const res = await fetch(server + '/jobs', {
  method: 'POST', headers: auth,
  body: JSON.stringify({ prompt: 'Reply with the single word: pong. Do not use any tools.', model: 'haiku' }),
});
if (res.status === 401) fail('wrong password');
const { id } = await res.json();
console.log(`        sent a ping job ${id.slice(0, 8)}, waiting up to 3 minutes...`);
const until = Date.now() + 180_000;
while (Date.now() < until) {
  const j = await get(`/jobs/${id}`);
  if (j.status === 'done' || j.status === 'failed') {
    const name = workers.find((w) => w.id === j.workerId)?.name || j.workerId;
    if (j.status === 'failed') fail(`job failed on ${name}: ${j.error}`);
    console.log(`ok    ${name} answered in ${Math.round((j.finishedAt - j.startedAt) / 1000)}s: ${j.result.trim().slice(0, 60)}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
fail('ping job did not finish within 3 minutes');
EOF
