# Nexi Runbook: Hostinger VPS deploy

Everything runs in Docker on the VPS: Caddy (HTTPS) → web (dashboard) and orchestrator (agents, queue, PC bridge endpoint) → Postgres 17. The Windows PC runs only the small bridge.

Commands in grey boxes are typed on the **VPS** (over SSH) unless marked **PC**.

## 1. Point your domain at the VPS
In your domain's DNS, add an **A record**: name `nexi` (or what you like), value = the VPS IP address. Wait until `nexi.yourdomain.com` resolves (usually minutes).

## 2. Prepare the VPS (Ubuntu, once)
```bash
ssh root@YOUR_VPS_IP
apt update && apt -y upgrade
curl -fsSL https://get.docker.com | sh
ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 3. Put the code on the VPS
The code lives in the private repo `getgrowthnexus/nexi`. The VPS needs read access, so give it a deploy key (read-only, this repo only):
```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/nexi_deploy -C "nexi-vps"
cat ~/.ssh/nexi_deploy.pub   # paste into GitHub: repo Settings > Deploy keys > Add (leave "write" off)
printf 'Host github-nexi\n  HostName github.com\n  User git\n  IdentityFile ~/.ssh/nexi_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
git clone git@github-nexi:getgrowthnexus/nexi.git /opt/nexi && cd /opt/nexi
```
The `github-nexi` name keeps this key for Nexi only, so other repos on the VPS keep their own GitHub access. (Done on the owner's VPS 2026-11-28: key "nexi-vps (read-only)".)
Updates later: see "Update to a new version" under Everyday operations.
Or copy it from the PC (**PC**, PowerShell, from the Nexi folder): `scp -r . root@YOUR_VPS_IP:/opt/nexi` (skip `node_modules` folders).

## 4. Fill the secrets
```bash
cd /opt/nexi
cp .env.production.example .env.production
nano .env.production
```
Make random values with `openssl rand -hex 32` (one per secret; use hex, because base64 can contain `/`, which breaks the database URL). `NEXI_ENCRYPTION_KEY` is the one exception: use `openssl rand -base64 32`. Choose a `NEXI_SETUP_TOKEN` too (`openssl rand -hex 8`): you type it once on the setup page. For phone alerts, make VAPID keys once with `docker run --rm node:24-slim npx -y web-push generate-vapid-keys`. Keep `.env.production` private; it is never committed.

## 5. Start Nexi
```bash
ln -sf .env.production .env   # so every later docker compose command reads the secrets too
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml ps
```
The first build takes several minutes. `migrate` runs once and exits; `web`, `orchestrator` and `postgres` stay up.

Then put HTTPS in front of it. Pick the case that fits the VPS:
- **Another app already runs a Caddy on ports 80/443** (the owner's VPS: the JUC site's Caddy). Attach Nexi to it, and let cron repair the link if that app re-creates its Caddy:
  ```bash
  chmod +x deploy/caddy-attach.sh
  deploy/caddy-attach.sh nexi.getgrowthnexus.com
  echo '*/5 * * * * root /opt/nexi/deploy/caddy-attach.sh nexi.getgrowthnexus.com --quiet' > /etc/cron.d/nexi-caddy
  ```
  This appends one block (between `# BEGIN nexi` and `# END nexi`) to that app's Caddyfile and, without restarting that Caddy, adds the same block to the config it is running. Never restart that Caddy to "apply" Nexi: its single-file mount can be an older copy than the host file (the JUC deploy replaces the file), and a restart would load the host copy. To detach: delete the block and `/etc/cron.d/nexi-caddy`.
- **Empty VPS** (nothing on 80/443): start with `--profile own-proxy` added to the command above; Nexi's own Caddy (`Caddyfile`) runs.

Caddy gets the HTTPS certificate on first visit.

## 6. Sign in the two Claude accounts (once)
Nexi uses the official Claude Code sign-in; it never sees your password or tokens.
```bash
docker compose -f docker-compose.prod.yml exec -it -e CLAUDE_CONFIG_DIR=/data/claude/general orchestrator claude
```
Type `/login`, open the link it shows on your phone or PC, sign in with your **general** Claude account, paste the code back, then `/exit`. Repeat with `/data/claude/coding` and your **coding** account.

## 7. Create your owner account
Do this right after step 5. Open `https://nexi.yourdomain.com/setup`, enter the **Setup code** (your `NEXI_SETUP_TOKEN`), create the account, scan the QR code with your authenticator app, save the backup codes.

## 8. Connect the PC bridge (**PC**)
1. In `apps\bridge`, copy `.env.example` to `.env` and fill it:
   - `NEXI_VPS_URL=wss://nexi.yourdomain.com/bridge`
   - `NEXI_BRIDGE_TOKEN=` the same value as on the VPS
   - `WA_MCP_COMMAND=C:/Program Files/nodejs/node.exe`
   - `WA_MCP_ARGS=["C:/Users/infog/whatsapp-mcp/dist/mcp/index.js"]` (forward slashes)
2. In the Nexi folder: `pnpm install`
3. In `apps\bridge`: `.\install-service.ps1` (starts at login, restarts on crash; log in `apps\bridge\bridge.log`).
4. For automatic simple replies, your WhatsApp connector must allow sending from Claude: in `C:\Users\infog\whatsapp-mcp` set `approvals.allowFromClaude` to `true` in its `config.json`. If it stays `false`, every reply becomes an approval card instead.

The dashboard's sidebar shows **Your PC: Online** when the bridge is connected.

**Coding on the PC (Phase 2).** The bridge also runs Alice and Iqra with the PC's own Claude login (`claude` signed in on this PC; no API key anywhere). Clones go to `%USERPROFILE%\NexiWork`, backups of non-git folders to `%USERPROFILE%\NexiBackups` (override with `NEXI_WORK_DIR` / `NEXI_BACKUP_DIR` in `apps\bridge\.env`). GitHub, Vercel and Netlify tokens are added in Settings > Connected accounts; the bridge gets them per task and never writes them to disk.

**Restarting the bridge** (after pulling new code): stopping the scheduled task does not stop the node process it started. Do all three:
```powershell
Stop-ScheduledTask -TaskName "Nexi Bridge"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*apps\bridge\src\index.ts*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-ScheduledTask -TaskName "Nexi Bridge"
```

## 9. Finish in Settings
- **Your own WhatsApp chat id** for urgent alerts (it must be a chat allowed in the connector).
- **Phone alerts**: open the dashboard on your phone, add it to the Home Screen (iPhone needs this), tap **Turn on phone alerts**.
- **Voices**: pick each agent's voice; the monthly limit is 7,000 characters.
- **Client portal (optional)**: on Hostinger, give the portal `MCP_SERVICE_TOKEN` (a random string of 48+ characters, e.g. `openssl rand -base64 48`) and `MCP_SERVICE_USER_ID` (your admin user id), then redeploy the portal. Put the same token in `/opt/nexi/.env.production` as `PORTAL_MCP_TOKEN`, with `PORTAL_MCP_URL=https://getgrowthnexus.com/api/mcp`, and run `docker compose up -d`. The orchestrator reads the portal every 10 minutes (read-only); the Portal page shows the last read or why it failed.

## 10. Check it works
- `https://nexi.yourdomain.com` loads with a valid lock icon.
- Sidebar shows **Your PC: Online**.
- Send a test WhatsApp message from a second phone: a simple one gets an automatic reply; one asking a price shows an approval card and a phone alert.

## Everyday operations
**Update to a new version**
```bash
cd /opt/nexi && git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
**Logs**: `docker compose -f docker-compose.prod.yml logs -f orchestrator` (or `web`, `caddy`).
**Restart**: `docker compose -f docker-compose.prod.yml restart orchestrator`.

**Self-healing**: Docker never restarts an "unhealthy" container by itself, so cron does it for Nexi's own two containers (nothing else on the VPS is touched):
```bash
chmod +x /opt/nexi/deploy/heal.sh
echo '*/2 * * * * root /opt/nexi/deploy/heal.sh' > /etc/cron.d/nexi-heal
```
Restarts are logged to syslog with the tag `nexi-heal` (`journalctl -t nexi-heal`).

**Nightly database backup** (keeps 14 days):
```bash
mkdir -p /opt/nexi-backups
crontab -e
# add this line:
15 3 * * * cd /opt/nexi && docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U nexi nexi | gzip > /opt/nexi-backups/nexi-$(date +\%F).sql.gz && find /opt/nexi-backups -name '*.sql.gz' -mtime +14 -delete
```

## Troubleshooting
| What you see | What to do |
|---|---|
| "not logged in" in orchestrator logs | Repeat step 6 for that account. |
| "Your PC: Offline" | Check `apps\bridge\bridge.log` on the PC; token and URL must match the VPS. |
| Account "paused until …" | The Claude plan limit was reached; Nexi resumes by itself after the reset time. |
| "This month's voice limit is reached" | Raise the limit in Settings → Voices (costs ElevenLabs credits). |
| No HTTPS certificate | DNS must point at the VPS and ports 80/443 must be open; see the Caddy logs (`docker logs juc-caddy-1` on a shared Caddy). |
