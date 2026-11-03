# Production Deployment

This tutorial takes a fresh **Ubuntu 24.04 LTS x86_64 VPS** from first SSH login to an application deployment. User management, SSH, Docker installation, PostgreSQL, local database/media backups, and app operations are documented here. **Only Caddy** is managed in the sibling [`vps-infra`](../vps-infra/README.md) repository; there is no shared PostgreSQL or host-wide backup service.

Commands marked **Local**, **VPS root**, or **VPS deploy** run on that machine/account. Replace example IPs and domains. Shell variables do not carry across SSH sessions. Work through the checkpoints rather than pasting the whole tutorial at once.

**Existing installations:** do not recreate users, reinstall Docker, overwrite `.env`, or change the Compose project name. Review the prerequisites, then follow [Extract Caddy from an existing installation](#extract-caddy-from-an-existing-installation).

## Server requirements

- Fresh Ubuntu 24.04 LTS on x86_64 (Docker installation is covered below)
- Provider console/rescue access and an SSH public key on your local computer
- Free ports `80`, `443`, and VPS loopback port `5432`
- At least 2 GB RAM and 40 GB disk for the initial low-volume deployment

Do not add the deployment user to the `docker` group just to avoid `sudo`; Docker access is effectively root access.

## 1. Create the deployment user

Use a named, non-root account for daily administration. `deploy` below is a trusted administrator with sudo, not a restricted application user. The app container runs with a numeric non-root UID/GID configured separately.

**Local:** inspect your public key, or create a key if you do not already have one:

```sh
ls ~/.ssh/*.pub
# Only if you need a new key; do not overwrite an existing private key:
ssh-keygen -t ed25519 -C 'vps-admin'
```

Use a passphrase for your personal key. Keep the private key on your computer, never on the VPS. Record the server's SSH host fingerprint through the provider console and compare it at first connection. Do not bypass host-key verification.

```sh
ssh root@203.0.113.10
```

**VPS root:** create the administrator and set its sudo password:

```sh
adduser deploy
usermod -aG sudo deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
nano /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

Paste your **public** key as one complete line in `authorized_keys`. Do not copy unknown/provider keys from root's account automatically.

**Local, another terminal:**

```sh
ssh deploy@203.0.113.10
sudo -v
id
```

Keep the original root session open until the new key login and sudo both work. Keep provider rescue access available too.

**Checkpoint:** you can log in as `deploy` using your own key and run sudo.

### Managing access later

- Give each administrator their own Linux account/key; do not share private keys. Add a user to `sudo` only when full host administration is intended.
- To rotate a key, add/test the new public key in a fresh session before removing the old line from that user's `authorized_keys`.
- To remove access, remove the user's authorized keys and sudo membership (`sudo deluser USERNAME sudo`), review password/other login methods, and terminate existing sessions if necessary. Removing a key does not close an already-open connection. Locking a password alone does not disable key login.
- Before deleting any account, check file ownership, scheduled jobs, and running processes. Do not delete the account whose UID/GID owns application media without planning ownership changes.
- Store provider recovery details, database credentials, and recovery copies outside the VPS in a password manager.

## 2. Update Ubuntu and secure SSH

**VPS deploy:**

```sh
sudo apt update
sudo apt full-upgrade
sudo apt install -y ca-certificates curl openssl rsync dnsutils ufw unattended-upgrades
sudo timedatectl set-timezone UTC
timedatectl status
sudo dpkg-reconfigure -plow unattended-upgrades
```

Check synchronized time. Review security-update and reboot policies; do not schedule surprise production reboots. If `/var/run/reboot-required` exists, reboot at an appropriate time and verify key login/sudo again.

Only after the deploy login works, disable remote root/password login:

```sh
sudo tee /etc/ssh/sshd_config.d/00-local-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
EOF
sudo /usr/sbin/sshd -t
sudo /usr/sbin/sshd -T | grep -E 'permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication'
```

Expected values are `no`, `no`, `no`, and `yes`, respectively. Provider settings or `Match` blocks can change effective settings; investigate mismatches before reloading. Do not overwrite an existing hardening policy blindly.

```sh
sudo systemctl reload ssh
```

**Local:** test another fresh `ssh deploy@203.0.113.10` session and sudo before closing your working sessions. If it fails, fix the configuration from the still-open session or provider console.

## 3. Configure the firewall

**VPS deploy:** these commands assume standard SSH port 22. Allow your actual SSH port **before enabling UFW** if it differs.

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo ufw status verbose
```

Mirror these rules in the provider firewall, including IPv6 if enabled. UDP 443 is for Caddy HTTP/3. Do not expose ports 5432 or 8080. Publish a DNS `AAAA` record only if IPv6 reaches the VPS correctly.

**Important Docker limitation:** published container ports can bypass normal UFW input rules. This setup publishes only Caddy publicly, binds PostgreSQL to `127.0.0.1`, and publishes no app port. Check actual bindings with `sudo ss -lntup` and verify from another machine that PostgreSQL is not publicly reachable. Do not disable Docker's firewall management as a workaround.

**Checkpoint:** a new deploy SSH session works, firewalls allow only intended traffic, and recovery-console access is available.

## 4. Install Docker Engine and Compose

**VPS deploy, fresh host only:** use [Docker's official Ubuntu apt repository](https://docs.docker.com/engine/install/ubuntu/), not a downloaded script piped into a root shell. If Docker/containerd or another container runtime is already installed, follow the official conflict-resolution instructions first; do not remove packages from a live host blindly.

```sh
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
sudo docker run --rm hello-world
```

Use `docker compose` (the plugin), not the older `docker-compose` command. Keep using sudo rather than adding users to the Docker group. Anyone able to modify a Compose file that you execute as root is effectively trusted with root access; keep deployment files writable only by trusted administrators.

The production Compose files already use Docker's rotating `local` log driver. Bound the host's system journal too:

```sh
sudo mkdir -p /etc/systemd/journald.conf.d
sudo tee /etc/systemd/journald.conf.d/retention.conf >/dev/null <<'EOF'
[Journal]
SystemMaxUse=300M
MaxRetentionSec=14day
EOF
sudo systemctl restart systemd-journald
```

**Checkpoint:** Docker starts at boot, `hello-world` succeeds, and Compose is installed. No application data or public database ports have been created yet.

## Build a release locally

```sh
make release
```

The release target starts the development database, runs every check, builds a Linux x86_64 image, saves it, compresses it, and creates a checksum. Inspect `dist/` for the generated archive and `.sha256` file.

## Install the app

Set the server variables locally:

```sh
export SERVER=2.144.23.168
export SERVER_USER=deploy
```

**Existing installations:** skip first-time setup and go directly to [Extract Caddy from an existing installation](#extract-caddy-from-an-existing-installation) before uploading or replacing any files.

For a fresh installation, upload the app deployment files:

```sh
scp -r deploy "$SERVER_USER@$SERVER:/tmp/insta-helper"
ssh "$SERVER_USER@$SERVER"
sudo mkdir -p /opt/insta-helper
sudo cp -a /tmp/insta-helper/. /opt/insta-helper/
sudo chown -R "$USER:$(id -gn)" /opt/insta-helper
cd /opt/insta-helper
cp .env.example .env
chmod 600 .env
mkdir -p data/receipts data/product-images backups/database backups/receipts backups/product-images
chmod 700 data data/receipts data/product-images backups backups/database backups/receipts backups/product-images
```

Generate a database password and inspect the numeric app IDs:

```sh
openssl rand -hex 32
id -u
id -g
```

Edit `/opt/insta-helper/.env`. For production HTTPS:

```dotenv
APP_ORIGIN=https://example.com
COOKIE_SECURE=true
POSTGRES_PASSWORD=generated-hex-value
POSTGRES_BIND=127.0.0.1:5432
APP_UID=1000
APP_GID=1000
```

Keep `.env` mode `0600` and never commit or upload it elsewhere. Do not overwrite an existing `.env` or change an existing database password. Use the IDs of the media directory owner. Optional SMS settings remain in `.env.example`. `SITE_ADDRESS` is no longer an app setting; the domain is configured in Caddy's `sites/Caddyfile`. `APP_ORIGIN` must match that domain exactly, without a trailing slash.

## Start shared Caddy

The sibling repository owns only Caddy. Install it separately and create the shared network once:

These startup commands are for a fresh installation. For an existing installation, follow the extraction section below instead; the old proxy must release ports 80/443 first.

```sh
sudo docker network create edge
sudo mkdir -p /opt/infra/caddy
```

Locally, copy the sibling repository's Caddy directory:

```sh
rsync -av ../vps-infra/caddy/ "$SERVER_USER@$SERVER:/tmp/shared-caddy/"
```

On the VPS, install it without overwriting any existing production configuration, replace the placeholder hostname in `sites/Caddyfile`, then start it:

```sh
sudo cp -a /tmp/shared-caddy/. /opt/infra/caddy/
cd /opt/infra/caddy
sudo docker compose config --quiet
sudo docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo docker compose up -d
```

The app joins the external `edge` network with the stable alias `insta-helper-app`. Its `db` service stays only on the app's private `backend` network. The app does not publish port `8080`; Caddy proxies to `insta-helper-app:8080`.

### Extract Caddy from an existing installation

**Do this before replacing the existing app Compose file.** Keep `/opt/insta-helper`, its Compose project name, `.env`, media, backups, and `postgres-data` volume unchanged. Do not apply this procedure if the earlier shared-database layout was actually deployed; that would need a separate database migration.

First take a backup and record the current project and database volume:

```sh
cd /opt/insta-helper
sudo ./backup before-caddy-move
sudo docker inspect "$(sudo docker compose ps -q db)" --format '{{index .Config.Labels "com.docker.compose.project"}} {{json .Mounts}}'
sudo docker network create edge
```

If `edge` already exists, inspect it and continue; do not delete it. Keep any original `COMPOSE_PROJECT_NAME`/`-p` override in every app command. Without one, the original `/opt/insta-helper` directory supplies the project name. Changing it creates a different, empty PostgreSQL volume.

Install and validate the separate Caddy files and real domain first, but do not start shared Caddy while old Caddy owns ports 80/443. Then, **using the old app Compose file**, stop and remove only its Caddy container:

```sh
cd /opt/insta-helper
sudo docker compose stop caddy
sudo docker compose rm -f caddy
```

Now upload the new app `deploy/` files into the same directory, preserving `.env`. Validate the configuration and recreate only the app so it joins `edge`, then start shared Caddy:

```sh
cd /opt/insta-helper
sudo docker compose config --quiet
sudo docker compose up -d --force-recreate --no-deps --wait app
cd /opt/infra/caddy
sudo docker compose up -d
curl --fail https://example.com/api/health
```

The database container is not recreated by this conversion. The old Caddy named volumes are intentionally left untouched; shared Caddy uses new volumes and obtains certificates again. A brief HTTPS outage is expected. Verify DNS, certificates, admin login, and public customer links before cleanup. Do not run `docker compose down -v` or broad `--remove-orphans` commands. To roll back proxy extraction, stop shared Caddy, restore the old app Compose/Caddyfile, and start only its app and Caddy with the original project name—no database restore is needed.

## First deployment

Upload both release files:

```sh
TAG=$(git describe --always --dirty)
rsync -avP "dist/insta-helper-$TAG.tar.gz" "dist/insta-helper-$TAG.tar.gz.sha256" "$SERVER_USER@$SERVER:/tmp/"
```

On the VPS:

```sh
TAG=REPLACE_WITH_RELEASE_TAG
cd /opt/insta-helper
sudo ./deploy-image "/tmp/insta-helper-$TAG.tar.gz" "$TAG"
curl --fail https://example.com/api/health
sudo docker compose ps
```

The first application start creates the schema through Goose. Caddy must already be running and its route must target the app alias.

## Deploy an update

```sh
TAG=REPLACE_WITH_RELEASE_TAG
cd /opt/insta-helper
sudo ./deploy-image "/tmp/insta-helper-$TAG.tar.gz" "$TAG"
```

The deployment command verifies the archive checksum, creates a local pre-deploy backup when replacing an existing image, loads the image, starts the app-owned database, and recreates only the app. It never recreates Caddy.

## Roll back the application image

```sh
cd /opt/insta-helper
sudo docker tag insta-helper:previous insta-helper:current
sudo docker compose up -d --force-recreate --no-deps --wait app
```

This is safe only when newly applied migrations are backward-compatible with the previous image. Never remove or rename a column in the same release that stops using it.

## Create or reset the admin

```sh
cd /opt/insta-helper
read -r -p 'Admin login: ' SEED_ADMIN_LOGIN
read -r -p 'Admin name: ' SEED_ADMIN_NAME
read -r -s -p 'Admin password: ' SEED_ADMIN_PASSWORD
printf '\n'
export SEED_ADMIN_LOGIN SEED_ADMIN_NAME SEED_ADMIN_PASSWORD
sudo --preserve-env=SEED_ADMIN_LOGIN,SEED_ADMIN_NAME,SEED_ADMIN_PASSWORD \
  docker compose run --rm \
  -e SEED_ADMIN_LOGIN -e SEED_ADMIN_NAME -e SEED_ADMIN_PASSWORD app seed
unset SEED_ADMIN_LOGIN SEED_ADMIN_NAME SEED_ADMIN_PASSWORD
```

## Nightly backups

Install the app-owned systemd units once:

```sh
sudo install -m 0644 /opt/insta-helper/insta-helper-backup.service /etc/systemd/system/
sudo install -m 0644 /opt/insta-helper/insta-helper-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now insta-helper-backup.timer
systemctl list-timers insta-helper-backup.timer
```

The backup briefly stops the app, atomically copies receipts and product images, creates a PostgreSQL dump and checksum, removes database dumps older than 14 days, and restarts the app even when the backup command fails.

Run one manually:

```sh
sudo /opt/insta-helper/backup manual
```

These backups remain on the VPS. Download them regularly with `scp`/`rsync` for protection from complete VPS loss. No object storage, Restic, or separate backup host is required.

On your local computer, select an actual dump filename and copy it with both media directories:

```sh
DUMP=REPLACE_WITH_TIMESTAMP-nightly.dump
mkdir -p backups/database backups/receipts backups/product-images
scp "$SERVER_USER@$SERVER:/opt/insta-helper/backups/database/$DUMP" "$SERVER_USER@$SERVER:/opt/insta-helper/backups/database/$DUMP.sha256" backups/database/
rsync -av "$SERVER_USER@$SERVER:/opt/insta-helper/backups/receipts/" backups/receipts/
rsync -av "$SERVER_USER@$SERVER:/opt/insta-helper/backups/product-images/" backups/product-images/
cd backups/database
sha256sum -c "$DUMP.sha256"
```

## Restore

This replaces the production database and uploaded media. Take a fresh backup first if the current state may still be useful. Replace `SELECTED` with the actual dump name. Stop on any failed command and keep the app stopped until restoration is complete. A restore is unverified until you have exercised it successfully.

```sh
cd /opt/insta-helper/backups/database
sha256sum -c SELECTED.dump.sha256
cd /opt/insta-helper
sudo docker compose stop -t 15 app
sudo docker compose exec -T db dropdb -U insta_helper --force insta_helper
sudo docker compose exec -T db createdb -U insta_helper -O insta_helper insta_helper
sudo docker compose exec -T db pg_restore \
  -U insta_helper -d insta_helper --no-owner --no-privileges --exit-on-error --single-transaction \
  < backups/database/SELECTED.dump
mv data/receipts "data/receipts.before-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir data/receipts
cp -a backups/receipts/. data/receipts/
mv data/product-images "data/product-images.before-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir data/product-images
cp -a backups/product-images/. data/product-images/
chown -R "$(id -u):$(id -g)" data/receipts data/product-images
chmod 700 data/receipts data/product-images
sudo docker compose start app
curl --fail https://example.com/api/health
```

## Operations

```sh
cd /opt/insta-helper
sudo docker compose ps
sudo docker compose logs --since=10m --tail=200 app db
sudo docker compose exec -T app wget -qO- http://127.0.0.1:8080/api/health
df -h
```

PostgreSQL is published only on `127.0.0.1:5432`; use `ssh -N -L 5434:127.0.0.1:5432 "$SERVER_USER@$SERVER"` for DBeaver, then connect to local port 5434, database/user `insta_helper`. Do not run `docker compose down -v`, broad volume pruning, or delete `data/` and `backups/` without verified copies.

Weekly, inspect `systemctl list-timers insta-helper-backup.timer`, `sudo journalctl -u insta-helper-backup.service --since '8 days ago'`, newest dump checksums, disk usage, and app/database health. There are no automated backup alerts. Backups and deployments briefly pause the app; Caddy may return `502`. Local-only backups do not protect against losing the VPS.

For Caddy operations, use `/opt/infra/caddy` and the sibling repository's Compose project. Keep its named volumes so certificates survive updates.

### Best practices: understand what you are checking

| Check | Why it matters |
| --- | --- |
| `sudo docker compose ps` | Shows running/unhealthy containers. A health failure alone does not restart a still-running process. |
| `curl --fail https://example.com/api/health` | Checks public TLS/proxy/app/database health, not receipt integrity or SMS delivery. |
| `sudo journalctl -u insta-helper-backup.service --since '8 days ago'` | Missing/failed backups require action; an enabled timer is not proof of success. |
| `df -h` and `df -ih` | A full disk or exhausted inodes can stop uploads, backups, and PostgreSQL. Investigate before capacity runs out. |
| `sudo docker stats --no-stream` and `free -h` | Help spot resource pressure before out-of-memory kills or repeated restarts. |
| `systemctl --failed` | Finds failed host jobs not visible in Docker's container list. |

- **Secrets and personal data:** keep `.env` mode `0600`; avoid printing full `docker compose config` into logs because it expands credentials. Redact customer tokens/receipts before sharing logs. Do not enable raw URL access logs in Caddy: public order URLs contain bearer tokens.
- **Changes:** deploy identifiable release tags, keep `current` and `previous`, and make one operational change at a time. Validate configuration with `config --quiet` before applying it. Do not run deployments, backups, manual writes, or restores concurrently; the original backup lock prevents overlapping backups, not every administrative operation.
- **Environment changes:** `docker compose restart` does not apply a changed `.env`. Recreate only the app with `sudo docker compose up -d --force-recreate --no-deps --wait app`. Domain changes also need a matching Caddy route/DNS and `APP_ORIGIN`; keep production cookies secure.
- **Updates:** apply OS/Docker updates in a planned window and verify the app afterward. Before a PostgreSQL patch update, run `sudo ./backup before-postgres-update`, then `sudo docker compose pull db` and `sudo docker compose up -d --wait db`. Never change PostgreSQL major versions against the existing volume; rehearse dump/restore separately. Caddy updates belong in its own project.
- **Recovery:** download a database dump **and both media directories**, verify the checksum, and rehearse restoration on disposable data. A successful backup is not proof of recovery. Nightly backups can lose roughly a day of writes; there is no automatic failover or point-in-time recovery here.
- **Reboots:** after initial setup, test a planned reboot and verify Docker, app/database health, Caddy HTTPS, and the nightly timer. Do not retire an old server until the replacement and recovery path are verified.
- **Cleanup:** inspect `sudo docker system df` and image tags first. Keep known-good release images; never use volume pruning or `down -v` as routine cleanup. Persistent PostgreSQL volumes are data, not disposable build cache.

### Before accepting real customer traffic

- [ ] Deploy key login/sudo and provider recovery access work; root/password SSH login is disabled.
- [ ] OS updates, synchronized time, Docker startup, firewall, and log retention are checked.
- [ ] Only Caddy is public; PostgreSQL remains loopback-only and the app has no host port.
- [ ] Real DNS/HTTPS work; `APP_ORIGIN` matches the canonical hostname and `COOKIE_SECURE=true`.
- [ ] Admin login, a controlled order write, customer links, and receipt/image access work.
- [ ] A manual backup succeeded, the nightly timer is enabled, and an off-VPS download is verified.
- [ ] A disposable restore drill and planned reboot have been tested, or their unverified risk is explicitly accepted.

Further reading: [Docker Ubuntu installation](https://docs.docker.com/engine/install/ubuntu/), [Docker daemon security](https://docs.docker.com/engine/security/), [Docker and UFW](https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw), and [Ubuntu OpenSSH](https://documentation.ubuntu.com/server/how-to/security/openssh-server/).
