#!/usr/bin/env bash
# Install / manage hourly launchd job that mirrors local SQLite → Supabase Postgres.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.task-analysis.supabase-mirror"
PLIST_SRC="$REPO_ROOT/tooling/com.task-analysis.supabase-mirror.plist"
PLIST_DST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$REPO_ROOT/projects/supabase-mirror"

usage() {
  cat <<EOF
Usage: $0 <install|uninstall|status|run-now>

  install   Copy launchd plist and load hourly mirror job (every 3600s)
  uninstall Unload and remove launchd job
  status    Show whether the job is loaded
  run-now   Run one mirror sync immediately (same as npm run db:mirror:sync)

Logs: $LOG_DIR/mirror-stdout.log and mirror-stderr.log
EOF
}

ensure_log_dir() {
  mkdir -p "$LOG_DIR"
}

render_plist() {
  local node_bin npm_bin
  node_bin="$(command -v node)"
  npm_bin="$(command -v npm)"
  sed \
    -e "s|__REPO_ROOT__|$REPO_ROOT|g" \
    -e "s|__NODE_BIN__|$node_bin|g" \
    -e "s|__NPM_BIN__|$npm_bin|g" \
    -e "s|__LOG_DIR__|$LOG_DIR|g" \
    "$PLIST_SRC"
}

cmd_install() {
  ensure_log_dir
  render_plist >"$PLIST_DST"
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST_DST"
  launchctl enable "gui/$(id -u)/$LABEL" 2>/dev/null || true
  echo "Installed $LABEL (hourly mirror sync)."
  echo "Plist: $PLIST_DST"
  echo "Run '$0 status' or 'tail -f $LOG_DIR/mirror-stdout.log' to verify."
}

cmd_uninstall() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST_DST"
  echo "Removed $LABEL."
}

cmd_status() {
  if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then
    echo "Loaded: $LABEL"
    launchctl print "gui/$(id -u)/$LABEL" | grep -E 'state =|last exit code|path =|program ='
  else
    echo "Not loaded: $LABEL"
    exit 1
  fi
}

cmd_run_now() {
  cd "$REPO_ROOT"
  npm run db:mirror:sync
}

main() {
  local cmd="${1:-}"
  case "$cmd" in
    install) cmd_install ;;
    uninstall) cmd_uninstall ;;
    status) cmd_status ;;
    run-now) cmd_run_now ;;
    *) usage; exit 1 ;;
  esac
}

main "$@"
