#!/bin/sh
# M10: Docker marks a stuck orchestrator "unhealthy" but never restarts it. Cron runs this every
# 2 minutes and restarts only Nexi's own containers when they report unhealthy.
# Install: echo '*/2 * * * * root /opt/nexi/deploy/heal.sh' > /etc/cron.d/nexi-heal
set -u
for c in nexi-orchestrator-1 nexi-web-1; do
  state=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$c" 2>/dev/null) || continue
  if [ "$state" = "unhealthy" ]; then
    logger -t nexi-heal "$c was unhealthy, restarting"
    docker restart "$c" >/dev/null
  fi
done
