#!/usr/bin/env bash
# Install / manage daily launchd job that refreshes slackdump archives at 01:00 local time.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.task-analysis.slack-archives-refresh"
PLIST_SRC="$REPO_ROOT/tooling/com.task-analysis.slack-archives-refresh.plist"
PLIST_DST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG_DIR="$REPO_ROOT/projects/slack-archives-refresh"
LAUNCHD_DOMAIN="gui/$(id -u)"

usage() {
  cat <<EOF
Usage: $0 <install|uninstall|status|run-now>

  install   Copy launchd plist and load daily refresh job (01:00 local time)
  uninstall Unload and remove launchd job
  status    Show whether the job is loaded
  run-now   Run one refresh immediately (same as npm run slack-archives:refresh)

Do NOT use sudo — this installs a user LaunchAgent in \$HOME/Library/LaunchAgents.

Requires: slackdump on PATH with workspace auth (-load-env / slackdump config).

Logs: $LOG_DIR/refresh-stdout.log and refresh-stderr.log
EOF
}

require_normal_user() {
  if [[ "$(id -u)" -eq 0 ]]; then
    cat <<EOF >&2
Error: do not run this script with sudo.

User LaunchAgents must install under your account (~/Library/LaunchAgents), not root.
Run without sudo:

  ./tooling/install-slack-archives-schedule.sh install

If you already ran with sudo, remove the root copy first:

  sudo rm -f /var/root/Library/LaunchAgents/$LABEL.plist
  sudo launchctl bootout gui/0/$LABEL 2>/dev/null || true
EOF
    exit 1
  fi
}

ensure_log_dir() {
  mkdir -p "$LOG_DIR"
}

render_plist() {
  local node_bin npm_bin
  node_bin="$(command -v node)"
  npm_bin="$(command -v npm)"
  if [[ -z "$node_bin" || -z "$npm_bin" ]]; then
    echo "Error: node and npm must be on PATH (check nvm/fnm/homebrew shell init)." >&2
    exit 1
  fi
  sed \
    -e "s|__REPO_ROOT__|$REPO_ROOT|g" \
    -e "s|__NODE_BIN__|$node_bin|g" \
    -e "s|__NPM_BIN__|$npm_bin|g" \
    -e "s|__LOG_DIR__|$LOG_DIR|g" \
    "$PLIST_SRC"
}

cmd_install() {
  require_normal_user
  ensure_log_dir
  mkdir -p "$HOME/Library/LaunchAgents"
  render_plist >"$PLIST_DST"
  launchctl bootout "$LAUNCHD_DOMAIN/$LABEL" 2>/dev/null || true
  if ! launchctl bootstrap "$LAUNCHD_DOMAIN" "$PLIST_DST"; then
    echo "Error: launchctl bootstrap failed for $LAUNCHD_DOMAIN." >&2
    echo "Try: $0 uninstall && $0 install" >&2
    echo "Do not use sudo." >&2
    exit 1
  fi
  echo "Installed $LABEL (daily at 01:00 local time)."
  echo "Plist: $PLIST_DST"
  echo "Run '$0 status' or 'tail -f $LOG_DIR/refresh-stdout.log' to verify."
}

cmd_uninstall() {
  require_normal_user
  launchctl bootout "$LAUNCHD_DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST_DST"
  echo "Removed $LABEL."
}

cmd_status() {
  require_normal_user
  if launchctl print "$LAUNCHD_DOMAIN/$LABEL" >/dev/null 2>&1; then
    echo "Loaded: $LABEL"
    launchctl print "$LAUNCHD_DOMAIN/$LABEL" | grep -E 'state =|last exit code|path =|program ='
  else
    echo "Not loaded: $LABEL"
    exit 1
  fi
}

cmd_run_now() {
  cd "$REPO_ROOT"
  npm run slack-archives:refresh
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
