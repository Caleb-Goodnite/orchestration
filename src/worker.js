#!/usr/bin/env node
// Claude Orchestra worker.
// Registers with the coordinator, opens an SSE stream to receive jobs,
// shells out to the `claude` CLI for each one, reports back, and keeps a
// local `context/updates.md` fed from the coordinator's broadcast channel
// so the next `claude` invocation sees recent changes from other workers.

import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, appendFileSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import os from 'node:os';

const SERVER = process.env.ORCH_SERVER || 'http://127.0.0.1:7777';
const TOKEN = process.env.ORCH_TOKEN || 'dev-token';
const NAME = process.env.ORCH_WORKER_NAME || os.hostname();
const TAGS = (process.env.ORCH_WORKER_TAGS || '').split(',').map(s => s.trim()).filter(Boolean);
const PROJECT = resolve(process.env.ORCH_PROJECT || process.cwd());
const CLAUDE_BIN = process.env.ORCH_CLAUDE_BIN || 'claude';
const ESTIMATE_MODEL = process.env.ORCH_ESTIMATE_MODEL || 'haiku';
// Optional: let Claude act without asking, e.g. `acceptEdits` so it can change files in the project.
// Off unless the person running this worker sets it.
const PERMISSION_MODE = process.env.ORCH_PERMISSION_MODE || '';
const ID_FILE = join(os.homedir(), '.claude-orchestra-worker-id');

const WORKER_ID = (() => {
  try { return readFileSync(ID_FILE, 'utf8').trim(); }
  catch { const id = randomUUID(); writeFileSync(ID_FILE, id); return id; }
})();

const ctxDir = join(PROJECT, 'context');
const ctxFile = join(ctxDir, 'updates.md');
mkdirSync(ctxDir, { recursive: true });
if (!existsSync(ctxFile)) writeFileSync(ctxFile, '# Code updates from other Claude workers\n\n');

const AUTH = { authorization: `Bearer ${TOKEN}` };

async function post(path, body) {
  const r = await fetch(SERVER + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...AUTH },
    body: JSON.stringify(body || {}),
  });
  if (!r.ok) throw new Error(`${path} -> ${r.status}: ${await r.text()}`);
  return r.json().catch(() => ({}));
}

async function register() {
  await post('/workers/register', { id: WORKER_ID, name: NAME, tags: TAGS });
  console.log(`[worker ${NAME}] registered as ${WORKER_ID.slice(0, 8)}`);
}

setInterval(() => {
  post(`/workers/${WORKER_ID}/heartbeat`).catch(() => {});
}, 20_000);

function appendUpdate(u) {
  const when = new Date(u.at || Date.now()).toISOString();
  const files = (u.files || []).map(f => `  - ${f}`).join('\n');
  const block = `\n## ${when} (worker ${u.workerId || 'external'})\n${u.summary}\n${files}\n`;
  appendFileSync(ctxFile, block);
  try {
    const s = statSync(ctxFile);
    if (s.size > 256 * 1024) {
      const txt = readFileSync(ctxFile, 'utf8');
      writeFileSync(ctxFile, '# Code updates from other Claude workers\n\n' + txt.slice(-128 * 1024));
    }
  } catch {}
}

async function streamUpdates() {
  while (true) {
    try {
      const r = await fetch(SERVER + '/events', { headers: AUTH });
      if (!r.ok || !r.body) throw new Error('events ' + r.status);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop();
        for (const p of parts) {
          const ev = /^event: (.+)$/m.exec(p)?.[1];
          const data = /^data: (.+)$/m.exec(p)?.[1];
          if (ev === 'update' && data) {
            try {
              const u = JSON.parse(data);
              if (u.workerId !== WORKER_ID) appendUpdate(u);
            } catch {}
          }
        }
      }
    } catch (err) {
      console.error(`[worker ${NAME}] events stream dropped: ${err.message}`);
    }
    await new Promise(r => setTimeout(r, 2_000));
  }
}

function runClaude(prompt, cwd, model, permissionMode) {
  return new Promise((resolve) => {
    const args = ['-p', prompt, ...(model ? ['--model', model] : []), ...(permissionMode ? ['--permission-mode', permissionMode] : [])];
    const child = spawn(CLAUDE_BIN, args, {
      cwd: cwd || PROJECT,
      env: process.env,
    });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { err += d.toString(); });
    child.on('error', e => resolve({ ok: false, result: out, error: e.message }));
    child.on('close', code => resolve({
      ok: code === 0,
      result: out,
      error: code === 0 ? '' : (err || `exit ${code}`),
    }));
  });
}

// `git status --porcelain` lines for the project, or null outside a git repo.
function gitStatus(cwd) {
  try {
    return execFileSync('git', ['status', '--porcelain'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n').filter(Boolean);
  } catch { return null; }
}

function summarize(result, prompt, before, cwd) {
  const first = (result.split('\n').find(l => l.trim()) || prompt.slice(0, 80)).trim();
  const after = before && gitStatus(cwd);
  // Files whose git status changed during the job; fall back to paths named in the reply.
  const files = after
    ? after.filter(l => !before.includes(l)).map(l => l.slice(3).split(' -> ').pop())
        .filter(f => !f.startsWith('context/'))
    : (result.match(/(?:^|\s)([A-Za-z0-9_\-./]+\.[A-Za-z0-9]+)(?=[\s:,)]|$)/g) || [])
        .map(s => s.trim()).filter(s => s.length < 160);
  return { summary: first.slice(0, 280), files: [...new Set(files)].slice(0, 30) };
}

let current = null; // { job, cwd, started }

// The coordinator asks how long the current job has left when every worker is
// busy. A quick, cheap Claude call judges it from the task and the work so far.
async function answerEstimate(req) {
  if (!current) return;
  let progress = '';
  try {
    progress = execFileSync('git', ['diff', '--stat'], { cwd: current.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).slice(-3000);
  } catch {}
  const prompt =
    `A Claude Code agent has been working on the task below for ${Math.round(req.elapsedMs / 60000)} minutes. ` +
    `Estimate how many more minutes it needs. Reply with one number only.\n\n` +
    `<task>\n${current.job.prompt.slice(0, 4000)}\n</task>\n\n<changes_so_far>\n${progress || '(none yet)'}\n</changes_so_far>`;
  const { ok, result } = await runClaude(prompt, os.tmpdir(), ESTIMATE_MODEL);
  const minutes = ok ? parseFloat(result.match(/\d+(\.\d+)?/)?.[0]) : NaN;
  if (!Number.isFinite(minutes)) return;
  await post(`/estimates/${req.requestId}`, { workerId: WORKER_ID, minutes }).catch(() => {});
  console.log(`[worker ${NAME}] estimated ${minutes} min left on the current job`);
}

async function handleJob(job) {
  console.log(`[worker ${NAME}] job ${job.id.slice(0, 8)}${job.model ? ` (${job.model})` : ''}: ${job.prompt.slice(0, 60)}`);
  const started = Date.now();
  const cwd = job.cwd || PROJECT;
  current = { job, cwd, started };
  const before = gitStatus(cwd);
  const ctx = existsSync(ctxFile) ? readFileSync(ctxFile, 'utf8').slice(-32 * 1024) : '';
  const prompt =
    `You are one of several Claude workers on a shared project. Recent changes other workers made:\n\n` +
    `<recent_changes>\n${ctx}\n</recent_changes>\n\n` +
    `Your task:\n${job.prompt}\n`;
  const { ok, result, error } = await runClaude(prompt, cwd, job.model, PERMISSION_MODE);
  current = null;
  const update = ok ? summarize(result, job.prompt, before, cwd) : null;
  try {
    await post(`/jobs/${job.id}/result`, { ok, result, error, update });
  } catch (e) {
    console.error(`[worker ${NAME}] failed to report job ${job.id}: ${e.message}`);
  }
  console.log(`[worker ${NAME}] job ${job.id.slice(0, 8)} ${ok ? 'done' : 'FAIL'} in ${Date.now() - started}ms`);
}

async function streamJobs() {
  while (true) {
    try {
      const r = await fetch(`${SERVER}/worker-stream/${WORKER_ID}`, { headers: AUTH });
      if (!r.ok || !r.body) throw new Error('worker-stream ' + r.status);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop();
        for (const p of parts) {
          const ev = /^event: (.+)$/m.exec(p)?.[1];
          const data = /^data: (.+)$/m.exec(p)?.[1];
          if (ev === 'job' && data) {
            try { handleJob(JSON.parse(data)); } catch (e) { console.error(e); }
          }
          if (ev === 'estimate' && data) {
            try { answerEstimate(JSON.parse(data)).catch(() => {}); } catch {}
          }
        }
      }
    } catch (err) {
      console.error(`[worker ${NAME}] job stream dropped: ${err.message}`);
    }
    await new Promise(r => setTimeout(r, 2_000));
    await register().catch(() => {});
  }
}

await register();
streamUpdates();
streamJobs();
