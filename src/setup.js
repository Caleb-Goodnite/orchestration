#!/usr/bin/env node
// Interactive launcher. Asks for each setting, remembers answers in
// ~/.claude-orchestra.json, then starts the chosen piece with those settings.

import { createInterface } from 'node:readline/promises';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces, hostname, homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAVE = join(homedir(), '.claude-orchestra.json');
const rl = createInterface({ input: process.stdin, output: process.stdout });

let saved = {};
try { saved = JSON.parse(readFileSync(SAVE, 'utf8')); } catch {}

function lanIp() {
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) return n.address;
  }
  return '127.0.0.1';
}

async function ask(key, label, fallback, help) {
  const def = key ? (saved[key] ?? fallback ?? '') : '';
  if (help) console.log(`  ${help}`);
  const a = (await rl.question(`${label}${def ? ` [${def}]` : ''}: `)).trim();
  const v = a || def;
  if (key) saved[key] = v;
  console.log('');
  return v;
}

function persist() {
  try { writeFileSync(SAVE, JSON.stringify(saved, null, 2)); } catch {}
}

function run(cmd, args, env, cwd = ROOT) {
  rl.close();
  persist();
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => child.kill('SIGINT'));
}

async function askToken() {
  return ask('token', 'Shared password (token)', 'dev-token',
    'Every machine must use the SAME one. Pick any word and reuse it everywhere.');
}

async function askServer() {
  return ask('server', 'Coordinator address', `http://${lanIp()}:7777`,
    'The URL printed by the coordinator. Use this machine\'s IP if it runs here.');
}

console.log('\nClaude Orchestra setup\n');
console.log('  1) Start the coordinator   (run on ONE machine)');
console.log('  2) Start a worker          (run on each machine with a logged-in `claude`)');
console.log('  3) Start the web dashboard (needs the coordinator running)');
console.log('  4) Send a job');
console.log('  5) Show workers');
console.log('  q) Quit\n');

const choice = (await rl.question('Pick one: ')).trim().toLowerCase();
console.log('');

if (choice === '1') {
  const token = await askToken();
  const port = await ask('port', 'Port', '7777');
  console.log(`Workers should use http://${lanIp()}:${port}\n`);
  run('node', ['src/server.js'], { ORCH_TOKEN: token, ORCH_PORT: port });
} else if (choice === '2') {
  if (spawnSync('claude', ['--version'], { stdio: 'ignore' }).status !== 0) {
    console.log('Warning: the `claude` command was not found on this machine. Install it and log in first.\n');
  }
  const server = await askServer();
  const token = await askToken();
  const name = await ask('name', 'Name for this worker', hostname());
  const project = await ask('project', 'Project folder Claude should work in', process.cwd());
  const tags = await ask('tags', 'Tags (comma separated, optional)', '');
  const noThink = await ask('no_think', 'Disable Claude thinking? (y/N)', 'n');
  const env = {
    ORCH_SERVER: server, ORCH_TOKEN: token, ORCH_WORKER_NAME: name,
    ORCH_PROJECT: project, ORCH_WORKER_TAGS: tags,
  };
  if (noThink.toLowerCase() === 'y') env.ORCH_CLAUDE_DISABLE_THINKING = '1';
  run('node', ['src/worker.js'], env);
} else if (choice === '3') {
  const server = await askServer();
  const token = await askToken();
  run('npm', ['run', 'dev'], { ORCH_SERVER: server, ORCH_TOKEN: token }, join(ROOT, 'web'));
} else if (choice === '4') {
  const server = await askServer();
  const token = await askToken();
  const prompt = await ask('', 'What should Claude do?', '');
  const tag = await ask('', 'Only workers with this tag (optional)', '');
  const args = ['src/cli.js', 'submit', prompt, ...(tag ? ['--tag', tag] : [])];
  run('node', args, { ORCH_SERVER: server, ORCH_TOKEN: token });
} else if (choice === '5') {
  const server = await askServer();
  const token = await askToken();
  run('node', ['src/cli.js', 'workers'], { ORCH_SERVER: server, ORCH_TOKEN: token });
} else {
  rl.close();
  persist();
}
