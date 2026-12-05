#!/usr/bin/env node
// Claude Orchestra coordinator.
// Keeps a registry of workers (one per Claude account on the LAN),
// a FIFO job queue, and dispatches each job to the least-loaded worker.
// Pushes code-change updates to all workers over SSE.

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PORT = Number(process.env.ORCH_PORT || 7777);
const HOST = process.env.ORCH_HOST || '0.0.0.0';
const TOKEN = process.env.ORCH_TOKEN || 'dev-token';

const __dirname = dirname(fileURLToPath(import.meta.url));

const workers = new Map(); // id -> {id,name,tags,inflight,done,failed,lastSeen,sse?}
const jobs = new Map();    // id -> job record
const queue = [];          // job ids waiting for a worker
const updateSubs = new Set();

const JOB_TIMEOUT_MS = Number(process.env.ORCH_JOB_TIMEOUT_MS || 10 * 60_000);
const WORKER_STALE_MS = 60_000;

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

function pickWorker(tags) {
  const candidates = [...workers.values()].filter(w => {
    if (Date.now() - w.lastSeen > WORKER_STALE_MS) return false;
    if (!w.sse) return false;
    if (!tags || !tags.length) return true;
    return tags.every(t => w.tags.includes(t));
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.inflight - b.inflight || a.done - b.done);
  return candidates[0];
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

function tryDispatch() {
  for (let i = 0; i < queue.length; ) {
    const job = jobs.get(queue[i]);
    if (!job || job.status !== 'queued') { queue.splice(i, 1); continue; }
    const w = pickWorker(job.tags);
    if (!w) return;
    queue.splice(i, 1);
    job.status = 'running';
    job.workerId = w.id;
    job.startedAt = Date.now();
    w.inflight += 1;
    ssePush(w.sse, 'job', {
      id: job.id, prompt: job.prompt, cwd: job.cwd, timeoutMs: JOB_TIMEOUT_MS,
    });
  }
}

setInterval(() => {
  const now = Date.now();
  for (const w of workers.values()) {
    if (now - w.lastSeen > WORKER_STALE_MS && w.sse) {
      try { w.sse.end(); } catch {}
      w.sse = null;
    }
  }
  for (const job of jobs.values()) {
    if (job.status === 'running') {
      const w = workers.get(job.workerId);
      const stale = !w || !w.sse || (now - job.startedAt > JOB_TIMEOUT_MS);
      if (stale) {
        if (w) w.inflight = Math.max(0, w.inflight - 1);
        job.status = 'queued';
        job.workerId = undefined;
        queue.push(job.id);
      }
    }
  }
  tryDispatch();
}, 5_000);

const routes = [];
const route = (method, pattern, fn) =>
  routes.push({ method, pattern: new RegExp('^' + pattern + '$'), fn });

route('GET', '/health', (req, res) =>
  json(res, 200, { ok: true, workers: workers.size, jobs: jobs.size, queued: queue.length }));

route('GET', '/workers', (req, res) =>
  json(res, 200, [...workers.values()].map(({ sse, ...w }) => ({
    ...w, online: !!sse, lastSeen: w.lastSeen,
  }))));

route('GET', '/jobs', (req, res) =>
  json(res, 200, [...jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100)));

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
  const w = workers.get(id) || { id, inflight: 0, done: 0, failed: 0 };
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

route('POST', '/jobs/([^/]+)/result', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const job = jobs.get(req.params[0]);
  if (!job) return json(res, 404, { error: 'unknown job' });
  const body = await readBody(req);
  job.status = body?.ok ? 'done' : 'failed';
  job.result = body?.result || '';
  job.error = body?.error || '';
  job.finishedAt = Date.now();
  const w = workers.get(job.workerId);
  if (w) {
    w.inflight = Math.max(0, w.inflight - 1);
    if (job.status === 'done') w.done += 1; else w.failed += 1;
  }
  if (body?.update) broadcastUpdate({
    jobId: job.id,
    workerId: job.workerId,
    summary: body.update.summary || '',
    files: body.update.files || [],
    at: job.finishedAt,
  });
  tryDispatch();
  json(res, 200, { ok: true });
});

route('POST', '/updates', async (req, res) => {
  if (!auth(req)) return json(res, 401, { error: 'unauthorized' });
  const body = await readBody(req);
  if (!body || !body.summary) return json(res, 400, { error: 'summary required' });
  broadcastUpdate({
    jobId: null, workerId: body.workerId || null,
    summary: body.summary, files: body.files || [], at: Date.now(),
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
});
