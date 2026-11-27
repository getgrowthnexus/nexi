#!/usr/bin/env bash
# Puts Nexi behind a Caddy that another app already runs on this VPS (that Caddy owns ports 80/443).
# It only joins that Caddy to Nexi's network and appends one site block. Caddy checks the new config
# before switching; if the reload fails the file is restored, so the other app's sites keep working.
# Safe to run again (cron runs it every 5 minutes): it repairs only what is missing, e.g. after the
# other app re-creates its Caddy container or rewrites its Caddyfile.
#   deploy/caddy-attach.sh <domain> [--quiet]
# Exit: 0 attached (or already attached) · 1 failed (nothing changed) · 2 no other Caddy found
set -euo pipefail
DOMAIN=${1:?usage: caddy-attach.sh <domain> [--quiet]}
QUIET=${2:-}
NET=nexi_default
say() { if [ "$QUIET" != "--quiet" ]; then echo "$@"; fi; }

C=$(docker ps --format '{{.Names}} {{.Image}} {{.Label "com.docker.compose.project"}}' \
  | awk '$2 ~ /(^|\/)caddy(:|$)/ && $3 != "nexi" {print $1; exit}')
[ -n "$C" ] || { echo "No other Caddy container found. On an empty VPS start Nexi with --profile own-proxy."; exit 2; }

FILE=""
while IFS='|' read -r src dst; do
  case "$dst" in
    /etc/caddy/Caddyfile) FILE=$src ;;
    /etc/caddy) [ -z "$FILE" ] && FILE=$src/Caddyfile ;;
  esac
done < <(docker inspect "$C" --format '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}')
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "Caddy '$C' has no Caddyfile mounted from the host; add the Nexi site by hand."; exit 1; }

# 1) Caddy must reach Nexi's containers by name (nexi-web, nexi-orchestrator).
if ! docker network inspect "$NET" --format '{{range .Containers}}{{.Name}} {{end}}' | grep -qw "$C"; then
  docker network connect "$NET" "$C"
  say "Joined Caddy '$C' to network $NET."
fi

# 2) The site block.
if grep -qF "# BEGIN nexi" "$FILE"; then
  say "Nexi is already in $FILE (Caddy: $C)."
  exit 0
fi

cp -p "$FILE" "$FILE.bak-nexi"
cat >> "$FILE" <<EOF

# BEGIN nexi (added by /opt/nexi/deploy/caddy-attach.sh; remove this block to detach Nexi)
$DOMAIN {
	encode zstd gzip
	# The PC bridge connects here over a secure WebSocket.
	handle /bridge* {
		reverse_proxy nexi-orchestrator:4000
	}
	handle {
		reverse_proxy nexi-web:3000
	}
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		X-Frame-Options "DENY"
		Referrer-Policy "strict-origin-when-cross-origin"
		Permissions-Policy "camera=(), geolocation=(), microphone=(self)"
		-Server
	}
}
# END nexi
EOF

if docker exec "$C" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
  echo "Added $DOMAIN to Caddy '$C' ($FILE). HTTPS certificate is issued automatically."
else
  cp -p "$FILE.bak-nexi" "$FILE"
  echo "Caddy rejected the change; restored $FILE. Nothing else changed."
  exit 1
fi
