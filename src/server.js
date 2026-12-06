#!/usr/bin/env node
// Claude Orchestra coordinator.
//
// Flow for every job:
//   1. A free worker (nothing running, nothing queued) takes it at once.
//   2. If every eligible worker is busy, the coordinator asks each one how
//      long its current job has left, and queues the job on the worker that
//      will be free soonest (counting jobs already queued there).
//   3. When a job finishes, an orchestrator model (the `claude` CLI on this
//      machine) writes a short briefing of what changed, which is broadcast
//      to every other worker so they stay up to date.

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import os from 'node:os';

const PORT = Number(process.env.ORCH_PORT || 7777);
const HOST = process.env.ORCH_HOST || '0.0.0.0';
const TOKEN = process.env.ORCH_TOKEN || 'dev-token';
const CLAUDE_BIN = process.env.ORCH_CLAUDE_BIN || 'claude';
const ORCHESTRATOR = process.env.ORCH_ORCHESTRATOR !== 'off';
const ORCHESTRATOR_MODEL = process.env.ORCH_ORCHESTRATOR_MODEL || 'sonnet';

const __dirname = dirname(fileURLToPath(import.meta.url));

const workers = new Map(); // id -> {id,name,tags,inflight,current,queue,done,failed,durations,lastSeen,sse?}
const jobs = new Map();    // id -> job record
const queue = [];          // job ids not yet placed on any worker
const updateSubs = new Set();
const estimateRounds = new Map(); // requestId -> { answers: Map(workerId -> minutes), done() }

const JOB_TIMEOUT_MS = Number(process.env.ORCH_JOB_TIMEOUT_MS || 10 * 60_000);
const WORKER_STALE_MS = 60_000;
const ESTIMATE_WAIT_MS = 25_000;
const DEFAULT_JOB_MS = 4 * 60_000;
const MODELS = new Set(['opus', 'sonnet', 'haiku']);

function auth(req) {
  const h = req.headers['authorization'] || '';
  return h === `Bearer ${TOKEN}`;
}

function json(res, code, body) {
  const s = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(s),
  });
  res.end(s);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

function ssePush(res, event, data) {
  try {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {}
}

function broadcastUpdate(update) {
  for (const sub of updateSubs) ssePush(sub, 'update', update);
}

const online = (w) => w.sse && Date.now() - w.lastSeen <= WORKER_STALE_MS;
const eligible = (tags) => [...workers.values()].filter(w =>
  online(w) && (!tags?.length || tags.every(t => w.tags.includes(t))));
const isFree = (w) => !w.current && w.queue.length === 0;

// Typical job length on this worker, from its last few finished jobs.
function typicalMs(w) {
  if (!w.durations.length) return DEFAULT_JOB_MS;
  const s = [...w.durations].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function start(w, job) {
  job.status = 'running';
  job.workerId = w.id;
  job.assignedTo = undefined;
  job.startedAt = Date.now();
  w.current = job.id;
  w.inflight = 1;
  ssePush(w.sse, 'job', {
    id: job.id, prompt: job.prompt, cwd: job.cwd, model: job.model, timeoutMs: JOB_TIMEOUT_MS,
  });
}

function tryDispatch() {
  // Workers that just freed up take the next job queued on them.
  for (const w of workers.values()) {
    if (!online(w) || w.current) continue;
    while (w.queue.length) {
      const job = jobs.get(w.queue.shift());
      if (job && job.status === 'queued') { start(w, job); break; }
    }
  }
  // Unplaced jobs: a free worker takes them now; otherwise find the soonest-free one.
  for (let i = 0; i < queue.length; ) {
    const job = jobs.get(queue[i]);
    if (!job || job.status !== 'queued') { queue.splice(i, 1); continue; }
    const candidates = eligible(job.tags);
    const free = candidates.filter(isFree).sort((a, b) => a.done - b.done)[0];
    if (free) { queue.splice(i, 1); start(free, job); continue; }
    if (candidates.length && !job.placing) placeOnSoonest(job, candidates);
    i++;
  }
}

// Ask every busy candidate how long its current job has left, then queue the
// job on whichever worker should be free first.
async function placeOnSoonest(job, candidates) {
  job.placing = true;
  const requestId = randomUUID();
  const asked = candidates.filter(w => w.current);
  const answers = new Map();
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, ESTIMATE_WAIT_MS);
    estimateRounds.set(requestId, {
      answers,
      done: () => { if (answers.size >= asked.length) { clearTimeout(timer); resolve(); } },
    });
    for (const w of asked) {
      const cur = jobs.get(w.current);
      ssePush(w.sse, 'estimate', {
        requestId, prompt: cur?.prompt || '', elapsedMs: Date.now() - (cur?.startedAt || Date.now()),
      });
    }
    if (!asked.length) { clearTimeout(timer); resolve(); }
  });
  estimateRounds.delete(requestId);
  job.placing = false;

  // A worker may have freed up while we waited; tryDispatch handles that case.
  const qi = queue.indexOf(job.id);
  if (qi === -1 || job.status !== 'queued') return;
  const still = candidates.filter(w => online(w));
  if (!still.length) return;
  if (still.some(isFree)) return tryDispatch();

  const scored = still.map((w) => {
    const cur = jobs.get(w.current);
    const elapsed = cur ? Date.now() - cur.startedAt : 0;
    const said = answers.get(w.id);
    const remaining = said != null ? said * 60_000 : Math.max(30_000, typicalMs(w) - elapsed);
    const total = remaining + w.queue.length * typicalMs(w);
    return { w, remaining, total, asked: said != null };
  }).sort((a, b) => a.total - b.total);

  const best = scored[0];
  queue.splice(qi, 1);
  best.w.queue.push(job.id);
  job.assignedTo = best.w.id;
  job.placement = {
    at: Date.now(),
    estimates: scored.map(s => ({
      workerId: s.w.id, name: s.w.name, minutes: Math.round(s.total / 6000) / 10, asked: s.asked,
    })),
  };
  tryDispatch();
}

// Orchestrator: turn a finished job into a briefing for the other workers.
function runOrchestrator(job, files) {
  const others = [...workers.values()].filter(w => w.id !== job.workerId && online(w)).length;
  const prompt =
    `You are the orchestrator for a team of Claude Code agents working on one shared project. ` +
    `One agent just finished a task. Write a briefing for the other agents so they stay in sync. ` +
    `Say what changed and anything they must watch out for (renamed files, changed interfaces, ` +
    `new conventions, things left unfinished). Be concrete and brief: at most 6 short bullet points, ` +
    `no preamble.\n\n<task>\n${job.prompt}\n</task>\n\n` +
    `<files_changed>\n${files.join('\n') || '(unknown)'}\n</files_changed>\n\n` +
    `<agent_report>\n${(job.result || '').slice(-12_000)}\n</agent_report>`;
  return new Promise((resolve) => {
    // Run outside the project so the orchestrator only reads what it is given.
    const child = spawn(CLAUDE_BIN, ['-p', prompt, '--model', ORCHESTRATOR_MODEL], { cwd: os.tmpdir(), env: process.env });
    let out = '';
    const kill = setTimeout(() => child.kill(), 120_000);
    child.stdout.on('data', d => { out += d; });
    child.on('error', () => { clearTimeout(kill); resolve(null); });
    child.on('close', code => { clearTimeout(kill); resolve(code === 0 && out.trim() ? { text: out.trim(), others } : null); });
  });
}

async function finish(job, update) {
  const files = update?.files || [];
  let summary = update?.summary || '';
  if (job.status === 'done' && ORCHESTRATOR) {
    job.briefing = { status: 'writing' };
    const brief = await runOrchestrator(job, files);
    if (brief) {
      summary = brief.text;
      job.briefing = { status: 'sent', text: brief.text, to: brief.others, model: ORCHESTRATOR_MODEL };
    } else {
      job.briefing = { status: 'fallback', text: summary };
    }
  }
  if (summary) broadcastUpdate({
    jobId: job.id, workerId: job.workerId, summary, files, at: Date.now(),
    by: job.briefing?.status === 'sent' ? 'orchestrator' : 'worker',
  });
}

function requeue(jobId) {
  const job = jobs.get(jobId);
  if (!job || job.status === 'done' || job.status === 'failed') return;
  job.status = 'queued';
  job.workerId = undefined;
  job.assignedTo = undefined;
  job.placement = undefined;
  if (!queue.includes(job.id)) queue.push(job.id);
}

setInterval(() => {
  const now = Date.now();
  for (const w of workers.values()) {
    if (now - w.lastSeen > WORKER_STALE_MS && w.sse) {
      try { w.sse.end(); } catch {}
      w.sse = null;
    }
    // A worker that dropped off, or a job that ran past the timeout: hand its work back.
    const cur = w.current && jobs.get(w.current);
    if (cur && (!w.sse || now - cur.startedAt > JOB_TIMEOUT_MS)) {
      requeue(cur.id);
      w.current = null;
      w.inflight = 0;
    }
    if (!w.sse && w.queue.length) {
      for (const id of w.queue.splice(0)) requeue(id);
    }
  }
  tryDispatch();
}, 5_000);

const routes = [];
const route = (method, pattern, fn) =>
  routes.push({ method, pattern: new RegExp('^' + pattern + '$'), fn });

route('GET', '/health', (req, res) =>
  json(res, 200, {
    ok: true, workers: workers.size, jobs: jobs.size,
    queued: [...jobs.values()].filter(j => j.status === 'queued').length,
    orchestrator: ORCHESTRATOR ? ORCHESTRATOR_MODEL : null,
  }));

route('GET', '/workers', (req, res) =>
  json(res, 200, [...workers.values()].map(({ sse, durations, ...w }) => ({
    ...w, online: !!sse, lastSeen: w.lastSeen,
  }))));

route('GET', '/jobs', (req, res) =>
  json(res, 200, [...jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100)
    .map(({ placing, ...j }) => j)));

route('GET', '/jobs/([^/]+)', (req, res, m) => {
  const j = jobs.get(m[1]);
  if (!j) return json(res, 404, { error: 'not found' });
  json(res, 200, j);
});

route('POST', '/jobs', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  if (!body || typeof body.prompt !== 'string' || !body.prompt.trim())
    return json(res, 400, { error: 'prompt required' });
  const job = {
    id: randomUUID(),
    prompt: body.prompt,
    cwd: body.cwd || null,
    tags: Array.isArray(body.tags) ? body.tags : [],
    model: MODELS.has(body.model) ? body.model : null,
    status: 'queued',
    createdAt: Date.now(),
  };
  jobs.set(job.id, job);
  queue.push(job.id);
  tryDispatch();
  json(res, 202, { id: job.id, status: job.status });
});

route('POST', '/workers/register', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  const id = body?.id || randomUUID();
  const w = workers.get(id) || { id, inflight: 0, current: null, queue: [], done: 0, failed: 0, durations: [] };
  w.name = body?.name || w.name || id.slice(0, 8);
  w.tags = Array.isArray(body?.tags) ? body.tags : (w.tags || []);
  w.lastSeen = Date.now();
  workers.set(id, w);
  json(res, 200, { id, name: w.name });
});

route('POST', '/workers/([^/]+)/heartbeat', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const w = workers.get(req.params[0]);
  if (!w) return json(res, 404, { error: 'unknown worker' });
  w.lastSeen = Date.now();
  json(res, 200, { ok: true });
});

route('POST', '/estimates/([^/]+)', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  const round = estimateRounds.get(req.params[0]);
  if (round && body?.workerId && Number.isFinite(body.minutes) && body.minutes >= 0) {
    round.answers.set(body.workerId, Math.min(body.minutes, 240));
    round.done();
  }
  json(res, 200, { ok: true });
});

route('POST', '/jobs/([^/]+)/result', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const job = jobs.get(req.params[0]);
  if (!job) return json(res, 404, { error: 'unknown job' });
  const body = await readBody(req);
  job.status = body?.ok ? 'done' : 'failed';
  job.result = body?.result || '';
  job.error = body?.error || '';
  job.files = body?.update?.files || [];
  job.finishedAt = Date.now();
  const w = workers.get(job.workerId);
  if (w) {
    if (w.current === job.id) { w.current = null; w.inflight = 0; }
    if (job.status === 'done') {
      w.done += 1;
      w.durations = [...w.durations, job.finishedAt - job.startedAt].slice(-10);
    } else w.failed += 1;
  }
  tryDispatch();
  json(res, 200, { ok: true });
  finish(job, body?.update).catch(() => {});
});

route('POST', '/updates', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  if (!body || !body.summary) return json(res, 400, { error: 'summary required' });
  broadcastUpdate({
    jobId: null, workerId: body.workerId || null,
    summary: body.summary, files: body.files || [], at: Date.now(), by: 'person',
  });
  json(res, 200, { ok: true });
});

route('GET', '/worker-stream/([^/]+)', (req, res, m) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const w = workers.get(m[1]);
  if (!w) return json(res, 404, { error: 'unknown worker' });
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  res.write(': connected\n\n');
  // A reconnecting worker lost whatever it was running.
  if (w.current) { requeue(w.current); w.current = null; w.inflight = 0; }
  w.sse = res;
  w.lastSeen = Date.now();
  const ka = setInterval(() => { try { res.write(': ka\n\n'); } catch {} }, 20_000);
  req.on('close', () => {
    clearInterval(ka);
    if (w.sse === res) w.sse = null;
  });
  tryDispatch();
});

route('GET', '/events', (req, res) => {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  res.write(': connected\n\n');
  updateSubs.add(res);
  const ka = setInterval(() => { try { res.write(': ka\n\n'); } catch {} }, 20_000);
  req.on('close', () => { clearInterval(ka); updateSubs.delete(res); });
});

route('GET', '/', (req, res) => {
  const html = readFileSync(join(__dirname, '..', 'public', 'index.html'));
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(html);
});

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.pattern);
      if (!m) continue;
      req.params = m.slice(1);
      return await r.fn(req, res, m);
    }
    json(res, 404, { error: 'not found' });
  } catch (err) {
    json(res, 500, { error: String(err && err.message || err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[orchestra] listening on http://${HOST}:${PORT} (token: ${TOKEN === 'dev-token' ? 'dev-token (CHANGE ME)' : 'set'})`);
  console.log(`[orchestra] orchestrator: ${ORCHESTRATOR ? `${CLAUDE_BIN} --model ${ORCHESTRATOR_MODEL}` : 'off'}`);
});
