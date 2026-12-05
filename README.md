# Claude Orchestra (V1)

LAN orchestration for 4-5 Claude Code accounts. One **coordinator** keeps a
job queue and a registry of **workers**; each worker runs on a machine that
has a logged-in `claude` CLI and a local copy of the shared project. Jobs are
dispatched to the least-loaded online worker, so usage spreads across
accounts. When a worker finishes, a short summary (plus any file paths it
mentioned) is broadcast to every other worker and appended to that worker's
`context/updates.md`, which gets stitched into the prompt on the next job so
workers stay in sync on recent changes.

No external deps. Requires Node 18+ (uses global `fetch`) and the `claude`
CLI on each worker machine, logged into that machine's Claude account.

## Start the coordinator (one machine on the LAN)

```sh
./server.sh pick-a-shared-secret
# -> listening on http://0.0.0.0:7777
```

`server.sh` takes `[token] [port]`, both optional (defaults: `dev-token`,
`7777`). It prints the LAN address workers should use. The long form:

```sh
ORCH_TOKEN=pick-a-shared-secret node src/server.js
```

Open `http://<coordinator-host>:7777/` for the built-in dashboard,
or run the Next.js UI (see below).

## Next.js UI (optional)

A fuller dashboard lives in `web/`. It proxies to the coordinator, so the
shared token stays server-side. It follows `antislop.md`: flat paper-and-ink
surfaces, square corners, no glass, no glow, and color used only for job
status and the dispatch action.

```sh
cd web
npm install
ORCH_SERVER=http://<coordinator-host>:7777 \
ORCH_TOKEN=pick-a-shared-secret \
npm run dev
# -> http://localhost:3000
```

For production: `npm run build && npm start`.

## Start a worker (on each Claude account's machine)

```sh
./client.sh http://<coordinator-host>:7777 pick-a-shared-secret account-1 /path/to/the/shared/project
```

`client.sh` takes `[coordinator] [token] [name] [project]`, all optional —
defaults are `http://127.0.0.1:7777`, `dev-token`, the machine's hostname,
and the current folder. It refuses to start if `claude` is not installed.
The long form:

```sh
ORCH_SERVER=http://<coordinator-host>:7777 \
ORCH_TOKEN=pick-a-shared-secret \
ORCH_WORKER_NAME=davids-mac \
ORCH_PROJECT=/path/to/the/shared/project \
node src/worker.js
```

The worker will:
1. Register, heartbeat every 20s, hold an SSE stream for incoming jobs.
2. Run each job as `claude -p "<prompt>"` from `ORCH_PROJECT`. Set
   `ORCH_CLAUDE_DISABLE_THINKING=1` when the selected model or gateway rejects
   Claude Code's `thinking` request parameter.
3. Report the result back with a one-line summary + any file paths mentioned.
4. Subscribe to the global update stream; append other workers' summaries to
   `<project>/context/updates.md`. The next job's prompt includes the tail of
   that file so the worker is aware of recent changes.

## Submit work

```sh
ORCH_SERVER=http://<coordinator-host>:7777 ORCH_TOKEN=pick-a-shared-secret \
  node src/cli.js submit "Refactor src/api/users.ts to use the new DB client"

node src/cli.js workers    # see who's online
node src/cli.js list       # last 100 jobs
node src/cli.js get <id>   # full result
node src/cli.js broadcast "Just merged the auth rewrite on main"
```

Or use the dashboard form.

### Routing

Tag a job (`--tag frontend`) and only workers whose tags include `frontend`
are eligible. Among eligible online workers, the one with the fewest
in-flight jobs wins; ties broken by fewest-done (keeps the spread fair).

## Env vars

| var | default | notes |
|---|---|---|
| `ORCH_PORT` | 7777 | coordinator |
| `ORCH_HOST` | 0.0.0.0 | coordinator bind |
| `ORCH_TOKEN` | `dev-token` | **change this** - shared bearer token |
| `ORCH_JOB_TIMEOUT_MS` | 600000 | job re-queued if worker goes silent |
| `ORCH_SERVER` | `http://127.0.0.1:7777` | worker + cli |
| `ORCH_WORKER_NAME` | hostname | worker display name |
| `ORCH_WORKER_TAGS` | `` | comma-separated routing tags |
| `ORCH_PROJECT` | cwd | project root the worker runs `claude` in |
| `ORCH_CLAUDE_BIN` | `claude` | override path to the Claude CLI |
| `ORCH_CLAUDE_DISABLE_THINKING` | `` | set to `1` to omit Claude Code's `thinking` request parameter |

## Not in V1

- No git sync. `context/updates.md` carries human-readable summaries, not
  diffs. Workers should be in a repo and pull on their own cadence.
- No per-account rate-limit awareness - dispersion is by in-flight count,
  which is a decent proxy but not real quota tracking.
- No TLS. Run inside a trusted LAN or tunnel.
- Jobs stored in memory on the coordinator; restart loses the queue.

## Setup

You need Node 18 or newer on every machine, and the `claude` CLI installed
and logged in on each worker machine (one Claude account per machine). All
machines must be able to reach the coordinator over the LAN. Pick one shared
secret and use it everywhere; the examples below call it `pick-a-shared-secret`.

1. Coordinator, on one machine:

```sh
git clone https://github.com/Caleb-Goodnite/orchestration.git
cd orchestration
./server.sh pick-a-shared-secret
```

`server.sh` prints the LAN address workers should use, so you don't have to
look it up.

2. Workers, once per Claude account, each on its own machine. Point
the project argument at a local checkout of the repo the jobs should edit:

```sh
./client.sh http://<coordinator-lan-ip>:7777 pick-a-shared-secret account-1 /path/to/the/shared/project
```

Repeat with a different name for each account. Add
`ORCH_WORKER_TAGS=frontend` (comma-separated) to limit which jobs a worker
takes.

3. Check it. Open `http://<coordinator-lan-ip>:7777/`, type the shared token
into the token field, and confirm the workers show as online. For the Next.js
dashboard instead:

```sh
cd web
npm install
ORCH_SERVER=http://<coordinator-lan-ip>:7777 \
ORCH_TOKEN=pick-a-shared-secret \
npm run dev
```

Then open `http://localhost:3000`. The token stays on the server there, so
there is no token field.

4. Send work, from the dashboard or the CLI:

```sh
ORCH_SERVER=http://<coordinator-lan-ip>:7777 ORCH_TOKEN=pick-a-shared-secret \
  node src/cli.js submit "Add a README section for the deploy steps"
```

The least-loaded online worker runs it. `node src/cli.js workers` lists who
is connected.
