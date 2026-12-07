#!/usr/bin/env bash
set -Eeuo pipefail

: "${MEM0_RUNTIME_DIR:?MEM0_RUNTIME_DIR is required}"
: "${MEM0_VENV:?MEM0_VENV is required}"
: "${MEM0_DATA_DIR:?MEM0_DATA_DIR is required}"
: "${MEM0_API_KEY:?MEM0_API_KEY is required}"
: "${MEM0_ADMIN_API_KEY:?MEM0_ADMIN_API_KEY is required}"

mkdir -p "$MEM0_RUNTIME_DIR" "$MEM0_DATA_DIR"
exec 9>"$MEM0_RUNTIME_DIR/supervisor.lock"
flock -n 9 || exit 0

ROOT=${AMI2_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
HOST=${MEM0_BIND_HOST:-0.0.0.0}
PORT=${MEM0_SERVICE_PORT:-8104}
LOG_FILE=${MEM0_LOG_FILE:-$MEM0_RUNTIME_DIR/mem0.log}
PID_FILE=${MEM0_PID_FILE:-$MEM0_RUNTIME_DIR/mem0.pid}

export MEM0_TELEMETRY=False
export MEM0_DATA_DIR
export MEM0_GROUP_DIRECTORY_URL=${MEM0_GROUP_DIRECTORY_URL:-}
export MEM0_COLLECTION=${MEM0_COLLECTION:-ami2_shared_memory}
export MEM0_API_KEY MEM0_ADMIN_API_KEY
export MEM0_ADMIN_PASSWORD=${MEM0_ADMIN_PASSWORD:-}
export MEM0_ADMIN_EMAIL=${MEM0_ADMIN_EMAIL:-aimi}
export MEM0_JWT_SECRET=${MEM0_JWT_SECRET:-$MEM0_ADMIN_API_KEY}
export MEM0_DASHBOARD_URL=${MEM0_DASHBOARD_URL:-http://127.0.0.1:3000}

child=0
stop() {
  trap - TERM INT EXIT
  if [[ "$child" != 0 ]]; then kill "$child" 2>/dev/null || true; fi
  wait "$child" 2>/dev/null || true
  rm -f "$PID_FILE"
}
trap stop TERM INT EXIT

while :; do
  printf '[%s] starting Mem0 on %s:%s\n' "$(date -Is)" "$HOST" "$PORT" >>"$LOG_FILE"
  "$MEM0_VENV/bin/python" -m uvicorn ami2_mem0_service:app \
    --app-dir "$ROOT/scripts" --host "$HOST" --port "$PORT" \
    >>"$LOG_FILE" 2>&1 &
  child=$!
  echo "$child" >"$PID_FILE"
  wait "$child" || true
  child=0
  rm -f "$PID_FILE"
  printf '[%s] Mem0 exited; restarting in 2 seconds\n' "$(date -Is)" >>"$LOG_FILE"
  sleep 2
done
