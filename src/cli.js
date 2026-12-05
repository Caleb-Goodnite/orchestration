#!/usr/bin/env node
// Submit a job to the orchestra or inspect state.
//   orch submit "prompt text" [--tag foo] [--cwd /path]
//   orch list
//   orch workers
//   orch get <jobId>
//   orch broadcast "summary"

const SERVER = process.env.ORCH_SERVER || 'http://127.0.0.1:7777';
const TOKEN = process.env.ORCH_TOKEN || 'dev-token';
const AUTH = { authorization: `Bearer ${TOKEN}` };

function parseArgs(argv) {
  const out = { _: [], tags: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tag') out.tags.push(argv[++i]);
    else if (a === '--cwd') out.cwd = argv[++i];
    else out._.push(a);
  }
  return out;
}

async function req(path, opts = {}) {
  const r = await fetch(SERVER + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...AUTH, ...(opts.headers || {}) },
  });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!r.ok) { console.error(`${path} -> ${r.status}`); console.error(body); process.exit(1); }
  return body;
}

const [cmd, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

switch (cmd) {
  case 'submit': {
    const prompt = args._.join(' ').trim();
    if (!prompt) { console.error('usage: orch submit "<prompt>"'); process.exit(2); }
    const r = await req('/jobs', { method: 'POST', body: JSON.stringify({ prompt, tags: args.tags, cwd: args.cwd }) });
    console.log(r.id);
    break;
  }
  case 'list': {
    const jobs = await req('/jobs');
    for (const j of jobs) {
      console.log([
        j.id.slice(0, 8), j.status.padEnd(7), (j.workerId || '-').slice(0, 8),
        new Date(j.createdAt).toISOString().slice(11, 19),
        j.prompt.replace(/\s+/g, ' ').slice(0, 60),
      ].join('  '));
    }
    break;
  }
  case 'workers': {
    const ws = await req('/workers');
    for (const w of ws) {
      console.log([
        w.id.slice(0, 8), (w.online ? 'on ' : 'off'), w.name.padEnd(16),
        `in=${w.inflight}`, `done=${w.done}`, `fail=${w.failed}`,
        `tags=${(w.tags || []).join(',')}`,
      ].join('  '));
    }
    break;
  }
  case 'get': {
    if (!args._[0]) { console.error('usage: orch get <jobId>'); process.exit(2); }
    const j = await req('/jobs/' + args._[0]);
    console.log(JSON.stringify(j, null, 2));
    break;
  }
  case 'broadcast': {
    const summary = args._.join(' ').trim();
    if (!summary) { console.error('usage: orch broadcast "<summary>"'); process.exit(2); }
    await req('/updates', { method: 'POST', body: JSON.stringify({ summary }) });
    console.log('ok');
    break;
  }
  default:
    console.log('commands: submit | list | workers | get <id> | broadcast');
    process.exit(cmd ? 2 : 0);
}
