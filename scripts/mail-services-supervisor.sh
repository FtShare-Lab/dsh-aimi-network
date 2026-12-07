#!/usr/bin/env bash
set -Eeuo pipefail

: "${STALWART_BIN:?STALWART_BIN is required}"
: "${STALWART_ROOT:?STALWART_ROOT is required}"
: "${AMI2_ROOT:?AMI2_ROOT is required}"
: "${MAIL_RUNTIME_DIR:?MAIL_RUNTIME_DIR is required}"

mkdir -p "$MAIL_RUNTIME_DIR"
exec 9>"$MAIL_RUNTIME_DIR/mail-services-supervisor.lock"
flock -n 9 || exit 0
set -a
. "$MAIL_RUNTIME_DIR/mail-public.env"
set +a

if [[ -z "${AMI_STALWART_ADMIN_USER:-}" || -z "${AMI_STALWART_ADMIN_PASSWORD:-}" ]]; then
  echo 'mail-public.env must define the Stalwart administrator credentials' >&2
  exit 1
fi

child_pids=()
stop_children() {
  trap - TERM INT EXIT
  for pid in "${child_pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait || true
}
trap stop_children TERM INT EXIT

stalwart_pid() {
  pgrep -f -- "$STALWART_BIN --config $STALWART_ROOT/config.json" | head -n 1 || true
}

start_stalwart() {
  "$STALWART_BIN" --config "$STALWART_ROOT/config.json" \
    >>"$STALWART_ROOT/server.log" 2>&1 &
  local launcher_pid=$!
  for _ in {1..10}; do
    local running_pid
    running_pid="$(stalwart_pid)"
    if [[ -n "$running_pid" ]]; then
      child_pids[0]="$running_pid"
      return 0
    fi
    if ! kill -0 "$launcher_pid" 2>/dev/null; then break; fi
    sleep 1
  done
  child_pids[0]="$launcher_pid"
}

start_proxy() {
  node "$AMI2_ROOT/scripts/mail-public-proxy.mjs" \
    >>"$MAIL_RUNTIME_DIR/mail-public.log" 2>&1 &
  child_pids[1]=$!
}

wait_for_admin() {
  for _ in {1..30}; do
    if curl -fsS -u "$AMI_STALWART_ADMIN_USER:$AMI_STALWART_ADMIN_PASSWORD" \
      http://127.0.0.1:8100/jmap/session >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo 'Stalwart administrator authentication failed; proxy will not start' >&2
  return 1
}

start_stalwart
wait_for_admin
start_proxy

while :; do
  if ! kill -0 "${child_pids[0]}" 2>/dev/null && [[ -z "$(stalwart_pid)" ]]; then
    wait "${child_pids[0]}" 2>/dev/null || true
    start_stalwart
  fi
  if ! kill -0 "${child_pids[1]}" 2>/dev/null; then
    wait "${child_pids[1]}" 2>/dev/null || true
    start_proxy
  fi
  sleep 2
done
