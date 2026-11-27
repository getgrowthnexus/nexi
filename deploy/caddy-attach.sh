#!/usr/bin/env bash
# Puts Nexi behind a Caddy that another app already runs on this VPS (that Caddy owns ports 80/443).
# It joins that Caddy to Nexi's network and adds one site block (between "# BEGIN nexi" and
# "# END nexi"). Caddy checks every new config before switching, so a bad change never takes the
# other app's sites down.
#
# Two copies matter, and they can differ: the Caddyfile on the host (read when that Caddy restarts)
# and the config Caddy is running now. The other app's deploy can replace the host file with a new
# one; a container with a single-file bind mount then keeps seeing the old file until it restarts.
# So this script:
#   1. keeps the Nexi block in the host file (for the next restart), and
#   2. if the running config lacks Nexi, loads "what Caddy runs now + the Nexi block" through Caddy
#      itself, without restarting it and without touching any other site.
# Safe to run again; cron runs it every 5 minutes and it only acts when something is missing.
#   deploy/caddy-attach.sh <domain> [--quiet]
# Exit: 0 attached (or already attached) · 1 failed (running config unchanged) · 2 no other Caddy found
set -euo pipefail
DOMAIN=${1:?usage: caddy-attach.sh <domain> [--quiet]}
QUIET=${2:-}
NET=nexi_default
say() { if [ "$QUIET" != "--quiet" ]; then echo "$@"; fi; }

block() {
  cat <<EOF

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
}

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

# 2) Host file: used the next time that Caddy restarts.
if ! grep -qF "# BEGIN nexi" "$FILE"; then
  block >> "$FILE"
  say "Added the Nexi block to $FILE."
fi

# 3) Running config.
if docker exec "$C" wget -qO- http://127.0.0.1:2019/config/ | grep -qF "\"$DOMAIN\""; then
  say "Caddy '$C' already serves $DOMAIN."
  exit 0
fi
LIVE=$(docker exec "$C" cat /etc/caddy/Caddyfile)   # what this container reads, possibly an older copy
if ! grep -qF "# BEGIN nexi" <<<"$LIVE"; then LIVE="$LIVE$(block)"; fi
printf '%s\n' "$LIVE" | docker exec -i "$C" sh -c 'cat > /tmp/nexi-attach.Caddyfile'
if docker exec "$C" caddy reload --config /tmp/nexi-attach.Caddyfile --adapter caddyfile; then
  echo "Caddy '$C' now serves $DOMAIN (other sites unchanged). HTTPS certificate is issued automatically."
else
  echo "Caddy rejected the change; it keeps running its previous config."
  exit 1
fi
