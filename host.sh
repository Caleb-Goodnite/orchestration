#!/bin/sh
# Run on the server laptop. Starts the coordinator and the dashboard, then
# prints the command everyone else runs to join.
#
# usage: ./host.sh <password>
#
# Ctrl-C stops both.

set -e
cd "$(dirname "$0")"
ROOT=$(pwd)

PASSWORD="$1"
if [ -z "$PASSWORD" ]; then
  echo "usage: ./host.sh <password>"
  echo "Pick any password. Everyone types the same one."
  exit 1
fi

command -v node >/dev/null 2>&1 || { echo "Node is not installed. Get Node 18 or newer from https://nodejs.org"; exit 1; }
if ! command -v claude >/dev/null 2>&1; then
  echo "Note: the 'claude' CLI is not on this laptop, so the orchestrator can't write briefings."
  echo "      Workers' own one-line summaries are sent instead. Install Claude Code here to get briefings."
fi

if [ ! -d web/node_modules ]; then
  echo "Installing dashboard packages (first run only)..."
  (cd web && npm install --no-audit --no-fund)
fi

IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || echo "<this-laptop's-ip>")
mkdir -p "$ROOT/logs"

# Jobs that run past 30 minutes are handed to another worker, so allow plenty of time.
ORCH_TOKEN="$PASSWORD" ORCH_JOB_TIMEOUT_MS=1800000 node src/server.js > "$ROOT/logs/server.log" 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null' EXIT INT TERM
sleep 1
if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "The server didn't start. Last lines of logs/server.log:"
  tail -5 "$ROOT/logs/server.log"
  exit 1
fi

cat <<EOF

  Orchestra is running.

  Dashboard (open on any device on this Wi-Fi):   http://$IP:3000
  Server log:                         logs/server.log

  Everyone else runs this from their copy of the folder:

    ./join.sh $IP $PASSWORD <their-name> <path-to-the-project>

  Check who's connected:   ./status.sh $IP $PASSWORD

EOF

cd web
ORCH_SERVER=http://127.0.0.1:7777 ORCH_TOKEN="$PASSWORD" npx next dev -H 0.0.0.0 -p 3000
