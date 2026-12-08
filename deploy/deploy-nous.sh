#!/bin/bash
# =============================================================
# CounselA — deploy from your Mac to the shared noushealthcare VPS.
#
#   bash deploy/deploy-nous.sh setup     # first time: folders, .env (backend secrets copied from the old server)
#   bash deploy/deploy-nous.sh backend   # sync backend code, rebuild and restart (runs new migrations)
#   bash deploy/deploy-nous.sh sites     # build website, professional portal, admin portal here; upload them
#   bash deploy/deploy-nous.sh caddy     # (re)install the CounselA block in the shared Caddyfile
#   bash deploy/deploy-nous.sh all       # backend + sites
#
#   Website + portals: https://arpitvarta.noushealthcare.online
#   API (mobile apps): https://arpitvartaapi.noushealthcare.online
#
# The VPS is shared with other apps behind one Caddy (beyondlife-caddy-1). This script never touches
# ports 80/443, the firewall or other apps; it only adds/replaces the block between the CounselA
# markers in /opt/beyondlife/deploy/Caddyfile, validating it first and restoring the backup on failure.
# Server-side .env files are created once and never overwritten.
# =============================================================
set -euo pipefail

VPS="${VPS:-root@187.127.135.184}"
OLD_VPS="${OLD_VPS:-root@187.127.172.145}"   # GrahVarta VPS, where CounselA ran before (setup copies its keys)
APP_DIR=/opt/arpitvarta
SITES_DIR=/opt/sites/arpitvarta
CADDYFILE=/opt/beyondlife/deploy/Caddyfile
CADDY=beyondlife-caddy-1
DOMAIN=arpitvarta.noushealthcare.online
API_DOMAIN=arpitvartaapi.noushealthcare.online

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

setup() {
  say "Creating folders on the server"
  ssh "$VPS" "mkdir -p $APP_DIR/backend $APP_DIR/backups $SITES_DIR/web $SITES_DIR/admin $SITES_DIR/professional-portal"

  if ssh "$VPS" "test -f $APP_DIR/backend/.env"; then
    echo "  backend/.env exists, kept"
  else
    say "Copying backend secrets from the old server, pointed at the new domains"
    # Server to server through this Mac; the values never touch the local disk.
    ssh "$OLD_VPS" "cat /opt/arpitvarta/backend/.env" \
      | sed -e "s#^DB_HOST=.*#DB_HOST=db#" \
            -e "s#^APP_URL=.*#APP_URL=https://$API_DOMAIN#" \
            -e "s#^FRONTEND_URL=.*#FRONTEND_URL=https://$DOMAIN#" \
            -e "s#^CORS_ORIGIN=.*#CORS_ORIGIN=https://$DOMAIN,https://$API_DOMAIN#" \
      | ssh "$VPS" "umask 077 && cat > $APP_DIR/backend/.env"
    echo "  created backend/.env"
  fi

  if ssh "$VPS" "test -f $APP_DIR/.env"; then
    echo "  .env exists, kept"
  else
    # Compose needs the same database name/user/password the backend uses
    ssh "$VPS" "cd $APP_DIR && umask 077 && grep -E '^DB_(NAME|USER|PASSWORD)=' backend/.env > .env && echo '  created .env'"
  fi
}

caddy() {
  say "Installing the CounselA block in the shared Caddyfile"
  scp -q deploy/Caddyfile.nous "$VPS:/tmp/Caddyfile.arpitvarta"
  ssh "$VPS" bash -s <<REMOTE
set -euo pipefail
F=$CADDYFILE
B=\$F.bak-\$(date +%Y%m%d-%H%M%S)-arpitvarta
cp "\$F" "\$B"
python3 - "\$F" /tmp/Caddyfile.arpitvarta <<'PY'
import sys
f, blk = sys.argv[1], open(sys.argv[2]).read().rstrip() + "\n"
s = open(f).read()
start, end = "# >>> arpitvarta (managed by arpitvarta/deploy/deploy-nous.sh)\n", "# <<< arpitvarta\n"
if start in s:
    a = s.index(start); b = s.index(end, a) + len(end)
    s = s[:a] + start + blk + end + s[b:]
else:
    s = s.rstrip() + "\n\n" + start + blk + end
open(f, "w").write(s)
PY
if docker exec $CADDY caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/tmp/caddy-validate.log 2>&1; then
  docker exec $CADDY caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  echo "  Caddy reloaded (backup: \$B)"
else
  cp "\$B" "\$F"; tail -5 /tmp/caddy-validate.log; echo "  Caddyfile invalid, restored backup"; exit 1
fi
REMOTE
}

backend() {
  say "Syncing backend code"
  # Tracked and new (not git-ignored) files only: never node_modules, .env, uploads or builds.
  git ls-files -co --exclude-standard -- backend docker-compose.nous.yml deploy \
    | grep -v '^backend/uploads/' \
    | while IFS= read -r f; do [ -e "$f" ] && printf '%s\n' "$f"; done \
    | rsync -az --files-from=- ./ "$VPS:$APP_DIR/"
  say "Building and starting containers"
  ssh "$VPS" "cd $APP_DIR && docker compose -f docker-compose.nous.yml up -d --build && docker image prune -f >/dev/null && docker compose -f docker-compose.nous.yml ps"
}

build_site() {   # dir out_subdir [VAR=value ...]
  local dir=$1 out=$2; shift 2
  say "Building $dir"
  (cd "$dir" && npm ci --no-audit --no-fund --loglevel=error && env "$@" npm run build)
  # Keep earlier builds' hashed files (P = protect from --delete) so tabs still open on the
  # previous version can load their pages; files older than 14 days are pruned.
  rsync -az --delete --filter='P assets/***' "$dir/dist/" "$VPS:$SITES_DIR/$out/"
  ssh "$VPS" "find '$SITES_DIR/$out/assets' -type f -mtime +14 -delete 2>/dev/null || true"
}

sites() {
  build_site web web VITE_API_URL=https://$API_DOMAIN VITE_SOCKET_URL=https://$API_DOMAIN \
    VITE_PROFESSIONAL_PORTAL_URL=/professional-portal/
  build_site professional-portal professional-portal VITE_API_URL=https://$API_DOMAIN
  build_site admin-portal admin
  ssh "$VPS" "chmod -R a+rX $SITES_DIR"
}

case "${1:-}" in
  setup)   setup ;;
  caddy)   caddy ;;
  backend) backend ;;
  sites)   sites ;;
  all)     backend; sites ;;
  *) sed -n '2,18p' "$0"; exit 1 ;;
esac
say "Done"
