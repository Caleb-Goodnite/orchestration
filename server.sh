#!/bin/sh
# Claude Orchestra coordinator. Starts the job queue on this machine.
#
# usage: ./server.sh [token] [port]
#   token  shared password, must be the same on every machine (default: dev-token)
#   port   port to listen on                                  (default: 7777)
#
# Both arguments are optional. Env vars ORCH_TOKEN / ORCH_PORT also work.

set -e
cd "$(dirname "$0")"

case "$1" in
  -h|--help)
    sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
esac

TOKEN="${1:-${ORCH_TOKEN:-dev-token}}"
PORT="${2:-${ORCH_PORT:-7777}}"

lan_ip() {
  ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null \
    || hostname -I 2>/dev/null | awk '{print $1}' || true
}
IP=$(lan_ip)

echo "[orchestra] coordinator starting on port ${PORT}"
echo "[orchestra] workers use:   ORCH_SERVER=http://${IP:-127.0.0.1}:${PORT}  ORCH_TOKEN=${TOKEN}"
echo "[orchestra] dashboard:     http://${IP:-127.0.0.1}:${PORT}/"
export ORCH_TOKEN="$TOKEN" ORCH_PORT="$PORT"
exec node src/server.js
