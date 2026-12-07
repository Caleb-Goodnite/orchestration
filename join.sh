#!/bin/sh
# Run on each person's laptop. Connects this laptop's Claude account to the
# server as a worker. Jobs run inside the project folder you give it.
#
# usage: ./join.sh <server-ip> <password> <your-name> <project-folder>
#
# Ctrl-C to leave.

set -e
cd "$(dirname "$0")"
ROOT=$(pwd)

SERVER_IP="$1"; PASSWORD="$2"; NAME="$3"; PROJECT="$4"
if [ -z "$SERVER_IP" ] || [ -z "$PASSWORD" ] || [ -z "$NAME" ] || [ -z "$PROJECT" ]; then
  echo "usage: ./join.sh <server-ip> <password> <your-name> <project-folder>"
  echo "The server laptop prints the first part of this when it starts."
  echo "<project-folder> is your copy of the project everyone is working on."
  exit 1
fi

command -v node >/dev/null 2>&1 || { echo "Node is not installed. Get Node 18 or newer from https://nodejs.org"; exit 1; }
command -v claude >/dev/null 2>&1 || { echo "The 'claude' CLI is not installed. Install Claude Code and log in, then run this again."; exit 1; }

PROJECT=$(cd "$PROJECT" 2>/dev/null && pwd) || { echo "Can't find the project folder: $4"; exit 1; }

if ! curl -s -m 5 "http://$SERVER_IP:7777/health" >/dev/null; then
  echo "Can't reach the server at $SERVER_IP:7777."
  echo "Check you're on the same Wi-Fi as the server laptop and that ./host.sh is running there."
  exit 1
fi

echo "Claude normally asks before changing files, but there's no one to ask here."
printf "Let Claude edit files inside %s without asking? [y/N] " "$PROJECT"
read -r ANSWER
case "$ANSWER" in
  y|Y|yes|YES) export ORCH_PERMISSION_MODE=acceptEdits; echo "Edits allowed in that folder." ;;
  *) echo "Edits not allowed: jobs can read the project and answer, but won't change files." ;;
esac
echo

exec "$ROOT/client.sh" "http://$SERVER_IP:7777" "$PASSWORD" "$NAME" "$PROJECT"
