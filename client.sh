#!/bin/sh
# Claude Orchestra worker. Connects to the coordinator and runs each job
# with this machine's `claude` CLI. Run one per Claude account/machine.
#
# usage: ./client.sh [coordinator] [token] [name] [project]
#   coordinator  coordinator URL            (default: http://127.0.0.1:7777)
#   token        shared password             (default: dev-token)
#   name         this worker's display name   (default: hostname)
#   project      folder claude should edit   (default: current folder)
#
# All arguments are optional. Env vars ORCH_SERVER / ORCH_TOKEN /
# ORCH_WORKER_NAME / ORCH_PROJECT also work.

set -e
SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)

case "$1" in
  -h|--help)
    sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
esac

SERVER="${1:-${ORCH_SERVER:-http://127.0.0.1:7777}}"
TOKEN="${2:-${ORCH_TOKEN:-dev-token}}"
NAME="${3:-${ORCH_WORKER_NAME:-$(hostname)}}"
PROJECT="${4:-${ORCH_PROJECT:-$(pwd)}}"

command -v claude >/dev/null 2>&1 || {
  echo "error: the 'claude' CLI was not found on this machine." >&2
  echo "       Install it and log in, then rerun. See https://docs.claude.com/en/docs/claude-code" >&2
  exit 1
}

echo "[worker ${NAME}] joining ${SERVER} (project: ${PROJECT})"
cd "$SCRIPT_DIR"
export ORCH_SERVER="$SERVER" ORCH_TOKEN="$TOKEN" ORCH_WORKER_NAME="$NAME" ORCH_PROJECT="$PROJECT"
exec node src/worker.js
