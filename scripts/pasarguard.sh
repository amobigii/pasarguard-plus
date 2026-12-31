#!/usr/bin/env bash
# PasarGuard installer and management menu. Run `pasarguard help` for subcommands.
set -uo pipefail
pwd >/dev/null 2>&1 || cd / # the folder we were started in may be deleted

APP_DIR=${PG_APP_DIR:-/opt/pasarguard}
DATA_DIR=${PG_DATA_DIR:-/var/lib/pasarguard}
BIN=${PG_BIN:-/usr/local/bin/pasarguard}
SRC_DIR=$APP_DIR/src
ENV_FILE=$APP_DIR/.env
COMPOSE_FILE=$APP_DIR/compose.yml
CRON_FILE=${PG_CRON_FILE:-/etc/cron.d/pasarguard-backup}
CONTAINER=pasarguard
UNIT_DIR=${PG_UNIT_DIR:-/etc/systemd/system}
IMAGE=pasarguard-panel:local
BUN_IMAGE=oven/bun:1.3.14
REPO_URL=${PG_REPO_URL:-https://github.com/amobigii/pasarguard-plus}
REGISTRY_IMAGE=${PG_REGISTRY_IMAGE:-ghcr.io/amobigii/pasarguard-plus}
VERSION=${PG_VERSION:-latest}

if [ -t 1 ]; then
  R=$'\e[31m' G=$'\e[32m' Y=$'\e[33m' B=$'\e[36m' M=$'\e[35m' D=$'\e[2m' W=$'\e[1m' N=$'\e[0m'
else R='' G='' Y='' B='' M='' D='' W='' N=''; fi
info() { echo " ${G}✔${N} $*"; }
warn() { echo " ${Y}!${N} $*" >&2; }
err() { echo " ${R}✘${N} $*" >&2; }
die() { err "$*"; exit 1; }

# ---------------------------------------------------------------- look
LOG_FILE=${PG_LOG_FILE:-/var/log/pasarguard.log}
STEP_NOW=0 STEP_ALL=0
line() { echo "${D}────────────────────────────────────────────${N}"; }
banner() {
  echo
  echo "${B}  ╔═╗╔═╗  ${N}${W}PasarGuard Plus${N}"
  echo "${B}  ╠═╝║ ╦  ${N}${D}${1:-panel manager}${N}"
  echo "${M}  ╩  ╚═╝${N}"
  line
}
steps() { STEP_NOW=0 STEP_ALL=$1; }

# step "label" command...  ->  spinner while it works, details go to the log
step() {
  local label=$1 pid i=0 start=$SECONDS frames=(⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏) count='' out code=0
  shift
  STEP_NOW=$((STEP_NOW + 1))
  [ "$STEP_ALL" -eq 0 ] || count="${D}[$STEP_NOW/$STEP_ALL]${N} "
  out=$(mktemp)
  ("$@") >"$out" 2>&1 </dev/null &
  pid=$!
  if [ -t 1 ]; then
    trap 'pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null; printf "\e[?25h\n"; exit 130' INT TERM
    printf '\e[?25l'
    while kill -0 "$pid" 2>/dev/null; do
      printf '\r\e[K %s%s%s %s%s %s%ss%s' "$B" "${frames[i++ % 10]}" "$N" "$count" "$label" "$D" $((SECONDS - start)) "$N"
      sleep 0.1
    done
    printf '\r\e[K\e[?25h'
    trap - INT TERM
  fi
  wait "$pid" || code=$?
  { echo "=== $(date -u '+%F %T') $label (exit $code)"; cat "$out"; } 2>/dev/null >>"$LOG_FILE"
  if [ "$code" = 0 ]; then
    echo " ${G}✔${N} $count$label ${D}$((SECONDS - start))s${N}"
  else
    echo " ${R}✘${N} $count$label"
    tail -n 15 "$out" | sed 's/^/     /' >&2
    echo "     ${D}full log: $LOG_FILE${N}" >&2
  fi
  rm -f "$out"
  return "$code"
}

# ask VAR "question" default
ask() {
  local reply=''
  if [ "${PG_NONINTERACTIVE:-0}" != 1 ]; then read -r -p "$2 [${3}]: " reply || true; fi
  printf -v "$1" '%s' "${reply:-$3}"
}
confirm() { local a; ask a "$1 (y/n)" "${2:-n}"; [[ $a =~ ^[Yy] ]]; }
need_root() { [ "${PG_SKIP_ROOT:-0}" = 1 ] || [ "$(id -u)" = 0 ] || die "Run as root (sudo)."; }
installed() { [ -f "$COMPOSE_FILE" ] && [ -f "$ENV_FILE" ]; }
need_install() { installed || die "PasarGuard is not installed. Run: pasarguard install"; }
dc() { docker compose -f "$COMPOSE_FILE" --project-directory "$APP_DIR" "$@"; }
panel_cli() { docker exec "$CONTAINER" python pasarguard-cli.py "$@"; }

env_get() { sed -n "s|^$1=||p" "$ENV_FILE" 2>/dev/null | tail -1; }
env_set() {
  local tmp; tmp=$(mktemp)
  grep -v "^$1=" "$ENV_FILE" >"$tmp" 2>/dev/null || true
  [ -z "$2" ] || echo "$1=$2" >>"$tmp"
  cat "$tmp" >"$ENV_FILE"; rm -f "$tmp"; chmod 600 "$ENV_FILE"
}

port_busy() { [ -n "$(ss -Hltn "sport = :$1" 2>/dev/null)" ]; }
valid_port() { [[ $1 =~ ^[0-9]+$ ]] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ]; }
random_string() { LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | head -c "$1"; }
public_ip() { curl -4fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}'; }

install_packages() {
  local missing=() c
  for c in curl ss openssl tar unzip git; do command -v "$c" >/dev/null || missing+=("$c"); done
  [ ${#missing[@]} -eq 0 ] && return 0
  missing=("${missing[@]/#ss/iproute2}")
  info "Installing: ${missing[*]}"
  if command -v apt-get >/dev/null; then apt-get install -y -q "${missing[@]}"
  elif command -v dnf >/dev/null; then dnf install -y "${missing[@]/iproute2/iproute}"
  else die "Please install: ${missing[*]}"; fi
}

install_docker() {
  if ! command -v docker >/dev/null; then
    info "Installing Docker"
    curl -fsSL https://get.docker.com | sh || die "Docker installation failed"
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
  docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is required"
}

apt_update() { ! command -v apt-get >/dev/null || apt-get update -q; }

pull_database() {
  local image
  case $1 in
    timescaledb) image=timescale/timescaledb:latest-pg17 ;;
    postgresql) image=postgres:17-alpine ;;
    mariadb) image=mariadb:11.4 ;;
    mysql) image=mysql:8.4 ;;
  esac
  docker pull -q "$image"
}

# fetch_source <directory | zip | tar.gz | git url>  ->  unpacked into $APP_DIR/src.new
fetch_source() {
  local from=$1 work root
  work=$(mktemp -d)
  case $from in
    http*://*.zip | http*://*.tar.gz) curl -fsSL -o "$work/a.${from##*.}" "$from" || return 1; from=$work/a.${from##*.} ;;
  esac
  case $from in
    http*://* | git@*) git clone --depth 1 "$from" "$work/repo" || return 1 ;;
    *.zip) unzip -q "$from" -d "$work" || return 1 ;;
    *.tar.gz | *.gz) tar xzf "$from" -C "$work" || return 1 ;;
    *) [ -d "$from" ] || { err "Source not found: $from"; return 1; }; mkdir "$work/repo" && cp -a "$from/." "$work/repo/" ;;
  esac
  # cli/ has a main.py too: the project root is the one that also has the Dockerfile
  root=''
  local candidate
  while IFS= read -r candidate; do
    if [ -f "$candidate/Dockerfile" ]; then root=$candidate; break; fi
  done < <(find "$work" -maxdepth 3 -type f -name main.py -printf '%h\n')
  if [ -z "$root" ]; then err "This is not a PasarGuard panel source"; rm -rf "$work"; return 1; fi
  rm -rf "$SRC_DIR.new"; mkdir -p "$APP_DIR"; mv "$root" "$SRC_DIR.new"; rm -rf "$work"
}

build_image() {
  local dir=$1
  info "Building the dashboard"
  docker run --rm -v "$dir/dashboard:/app" -w /app -e VITE_BASE_API=/ "$BUN_IMAGE" \
    sh -c 'bun install --frozen-lockfile && bun run build && cp build/index.html build/404.html' || return 1
  info "Building the panel image (this takes a few minutes)"
  docker build -t "$IMAGE" "$dir"
}

# database_service <kind> <port> <password>  ->  the compose "db" service
# The database runs on Docker's own network with its default settings and is published on
# 127.0.0.1 only. With host networking a server named "localhost" breaks MariaDB user setup.
database_service() {
  local kind=$1 port=$2 pass=$3 image inner=3306
  case $kind in
    timescaledb) image=timescale/timescaledb:latest-pg17 inner=5432 ;;
    postgresql) image=postgres:17-alpine inner=5432 ;;
    mariadb) image=mariadb:11.4 ;;
    mysql) image=mysql:8.4 ;;
  esac
  cat <<YAML
  db:
    image: $image
    container_name: $CONTAINER-db
    restart: unless-stopped
    ports:
      - "127.0.0.1:$port:$inner"
YAML
  case $kind in
    timescaledb | postgresql)
      cat <<YAML
    command: ["postgres", "-c", "shared_buffers=64MB", "-c", "max_connections=60", "-c", "work_mem=4MB"]
    environment:
      POSTGRES_USER: pasarguard
      POSTGRES_DB: pasarguard
      POSTGRES_PASSWORD: "$pass"
    volumes:
      - $DATA_DIR/$kind:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "pasarguard"]
YAML
      ;;
    mariadb | mysql)
      local extra='' daemon=mariadbd check='"healthcheck.sh", "--connect", "--innodb_initialized"'
      if [ "$kind" = mysql ]; then
        extra=', "--skip-log-bin"'
        daemon=mysqld check="\"mysqladmin\", \"ping\", \"-h\", \"127.0.0.1\", \"-upasarguard\", \"-p$pass\""
      fi
      cat <<YAML
    command: ["$daemon", "--character-set-server=utf8mb4", "--performance-schema=OFF", "--innodb-buffer-pool-size=64M", "--max-connections=80"$extra]
    environment:
      MYSQL_DATABASE: pasarguard
      MYSQL_USER: pasarguard
      MYSQL_PASSWORD: "$pass"
      MYSQL_ROOT_PASSWORD: "$pass"
    volumes:
      - $DATA_DIR/$kind:/var/lib/mysql
    healthcheck:
      test: ["CMD", $check]
YAML
      ;;
  esac
  cat <<YAML
      interval: 5s
      retries: 60
YAML
}

arch_name() {
  case $(uname -m) in
    x86_64) echo amd64 ;;
    aarch64 | arm64) echo arm64 ;;
    *) return 1 ;;
  esac
}

# Get the image built by GitHub: the registry first, then the release file.
pull_image() {
  local arch file url path
  arch=$(arch_name) || return 1
  info "Downloading the panel image"
  if docker pull "$REGISTRY_IMAGE:$VERSION"; then
    docker tag "$REGISTRY_IMAGE:$VERSION" "$IMAGE"; return
  fi
  warn "The registry is not reachable, trying the release file"
  path=latest/download
  [ "$VERSION" = latest ] || path=download/$VERSION
  url=$REPO_URL/releases/$path/panel-$arch.tar.gz
  file=$(mktemp)
  if curl -fL --retry 3 -o "$file" "$url" && docker load -i "$file"; then
    rm -f "$file"; docker tag "$REGISTRY_IMAGE:$arch" "$IMAGE"; return
  fi
  rm -f "$file"; return 1
}

# get_image <source dir> <where the source came from>
get_image() {
  # your own folder or zip may differ from the released image, so those are always built
  if [ "${PG_BUILD:-0}" != 1 ] && [ "$2" = "$REPO_URL" ]; then
    pull_image && return 0
    warn "No ready image found, building on this server instead"
  fi
  build_image "$1"
}

write_compose() { # kind port password
  {
    cat <<YAML
services:
  panel:
    image: $IMAGE
    container_name: $CONTAINER
    restart: unless-stopped
    env_file: .env
    network_mode: host
    volumes:
      - $DATA_DIR:/var/lib/pasarguard
YAML
    if [ "$1" != sqlite ]; then
      printf '    depends_on:\n      db:\n        condition: service_healthy\n'
      database_service "$@"
    fi
  } >"$COMPOSE_FILE"
  chmod 600 "$COMPOSE_FILE"
}

database_url() { # kind port password
  case $1 in
    sqlite) echo "sqlite+aiosqlite:////var/lib/pasarguard/db.sqlite3" ;;
    timescaledb | postgresql) echo "postgresql+asyncpg://pasarguard:$3@127.0.0.1:$2/pasarguard" ;;
    mariadb | mysql) echo "mysql+asyncmy://pasarguard:$3@127.0.0.1:$2/pasarguard?charset=utf8mb4" ;;
  esac
}

choose_database() { # sets DB_KIND
  local choice
  echo "
Which database?
  1) TimescaleDB
  2) SQLite
  3) MySQL
  4) MariaDB (default)
  5) PostgreSQL"
  ask choice "Choose" "${PG_DB:-4}"
  case $choice in
    1 | timescaledb) DB_KIND=timescaledb ;;
    2 | sqlite) DB_KIND=sqlite ;;
    3 | mysql) DB_KIND=mysql ;;
    4 | mariadb) DB_KIND=mariadb ;;
    5 | postgresql) DB_KIND=postgresql ;;
    *) err "Unknown choice: $choice"; return 1 ;;
  esac
}

wait_panel() {
  local port; port=$(env_get UVICORN_PORT)
  echo " ${D}… waiting for the panel${N}"
  for _ in $(seq "${PG_WAIT:-240}"); do
    port_busy "$port" && return 0
    sleep 1
  done
  err "The panel did not start. Last log lines:"; docker logs --tail 30 "$CONTAINER" >&2; return 1
}

apply() { dc up -d --force-recreate panel && wait_panel; }

panel_url() {
  local scheme=http host port
  port=$(env_get UVICORN_PORT)
  if [ -n "$(env_get UVICORN_SSL_CERTFILE)" ]; then scheme=https; host=$(env_get PG_PUBLIC_HOST); else host=127.0.0.1; fi
  [[ $host == *:* ]] && host="[$host]"
  echo "$scheme://${host:-$(public_ip)}:$port$(env_get DASHBOARD_PATH)"
}

token() {
  need_install
  local out; out=$(panel_cli generate-temp-key) || die "Could not create a token. Is the panel running? (pasarguard status)"
  echo
  echo "${B}================ one-time token ================${N}"
  echo "$out"
  echo "${B}================================================${N}"
  echo "Open $(panel_url)"
  echo "On the login page choose owner setup and paste the token to create, reset or delete the owner."
}

# ---------------------------------------------------------------- SSL
use_cert() { # cert key host type
  env_set UVICORN_SSL_CERTFILE "$1"; env_set UVICORN_SSL_KEYFILE "$2"
  env_set PG_PUBLIC_HOST "$3"; env_set UVICORN_SSL_CA_TYPE "$4"
}

acme() { "${HOME:-/root}/.acme.sh/acme.sh" "$@"; }

issue_letsencrypt() { # domain-or-ip is_ip
  local name=$1 dir=$DATA_DIR/certs/$1 extra=()
  port_busy 80 && { err "Port 80 must be free for Let's Encrypt"; return 1; }
  command -v socat >/dev/null || apt-get install -y -q socat >/dev/null 2>&1 || dnf install -y socat >/dev/null 2>&1
  if [ ! -x "${HOME:-/root}/.acme.sh/acme.sh" ]; then
    curl -fsSL https://get.acme.sh | sh || return 1
  fi
  # IP certificates are only issued with the 6 day profile, so renew them early
  [ "$2" = 1 ] && extra=(--certificate-profile shortlived --days 3)
  [[ $name == *:* ]] && extra+=(--listen-v6)
  mkdir -p "$dir"
  acme --issue --server letsencrypt --standalone -d "$name" "${extra[@]}" || return 1
  acme --install-cert -d "$name" --fullchain-file "$dir/fullchain.pem" --key-file "$dir/key.pem" \
    --reloadcmd "docker restart $CONTAINER >/dev/null 2>&1 || true" || return 1
  use_cert "$dir/fullchain.pem" "$dir/key.pem" "$name" public
}

self_signed() {
  local ip dir=$DATA_DIR/certs/self-signed san
  ip=$(public_ip); san=IP:$ip
  mkdir -p "$dir"
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=$ip" -addext "subjectAltName=$san" \
    -keyout "$dir/key.pem" -out "$dir/fullchain.pem" 2>/dev/null || return 1
  use_cert "$dir/fullchain.pem" "$dir/key.pem" "$ip" private
}

custom_cert() {
  local cert key host dir=$DATA_DIR/certs/custom
  ask host "Domain of the certificate" ""; ask cert "Full chain file" ""; ask key "Private key file" ""
  [ -n "$host" ] && [ -f "$cert" ] && [ -f "$key" ] || { err "Domain, certificate and key are required"; return 1; }
  mkdir -p "$dir" && cp "$cert" "$dir/fullchain.pem" && cp "$key" "$dir/key.pem" && chmod 600 "$dir/key.pem"
  use_cert "$dir/fullchain.pem" "$dir/key.pem" "$host" public
  warn "Copied files are not renewed automatically; run this again after renewing."
}

ssl_choose() {
  local choice name
  echo "SSL certificate:
  1) Let's Encrypt for a domain (recommended)
  2) Let's Encrypt for the server IP
  3) My own certificate files
  4) Self-signed (browser warning; subscription apps may refuse it)
  5) None: panel only on 127.0.0.1, reached through an SSH tunnel"
  ask choice "Choose" "${PG_SSL:-4}"
  case $choice in
    1) ask name "Domain (its DNS must point here)" "${PG_DOMAIN:-}"; [ -n "$name" ] && issue_letsencrypt "$name" 0 ;;
    2) ask name "Public IP" "$(public_ip)"; issue_letsencrypt "$name" 1 ;;
    3) custom_cert ;;
    4) self_signed ;;
    5) use_cert "" "" "" "" ;;
    *) return 1 ;;
  esac
}

ssl_menu() {
  need_install
  echo "Current certificate: $(env_get UVICORN_SSL_CERTFILE)"
  ssl_choose && apply && info "Panel address: $(panel_url)" || err "SSL was not changed or the panel failed to start"
}

# ---------------------------------------------------------------- install / update
install_self() { install -m 755 "$SRC_DIR/scripts/pasarguard.sh" "$BIN"; }

cmd_install() {
  need_root
  installed && die "Already installed in $APP_DIR. Use: pasarguard update"
  local here source port dbport='' dbpass=''
  here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." 2>/dev/null && pwd)
  [ -f "$here/main.py" ] || here=''
  source=${1:-${PG_SOURCE:-${here:-$REPO_URL}}}

  banner "installer"
  choose_database || die "Installation cancelled"
  echo
  local total=7
  [ "$DB_KIND" != sqlite ] || total=6
  steps "$total"
  step "Updating package lists" apt_update || die "apt update failed"
  step "Installing tools" install_packages || die "Could not install the required tools"
  step "Installing Docker" install_docker || die "Docker is not ready"
  [ "$DB_KIND" = sqlite ] || step "Downloading the database" pull_database "$DB_KIND" || die "Could not download the database"
  step "Downloading the panel source" fetch_source "$source" || die "Could not get the source"

  # port and dashboard path keep their defaults; change them later from the menu
  port=${PG_PORT:-8000}
  while port_busy "$port"; do port=$((port + 1)); done

  if [ -d "$DATA_DIR/$DB_KIND" ] || { [ "$DB_KIND" = sqlite ] && [ -f "$DATA_DIR/db.sqlite3" ]; }; then
    warn "Old $DB_KIND data found in $DATA_DIR"
    [ "$DB_KIND" = sqlite ] || die "Its password is unknown. Move $DATA_DIR/$DB_KIND away and run the installer again."
  fi
  mkdir -p "$APP_DIR" "$DATA_DIR"
  : >"$ENV_FILE"
  env_set UVICORN_HOST 0.0.0.0
  env_set UVICORN_PORT "$port"
  env_set DASHBOARD_PATH "${PG_PATH:-/dashboard/}"
  if [ "$DB_KIND" != sqlite ]; then
    if [[ $DB_KIND == my* || $DB_KIND == maria* ]]; then dbport=3306; else dbport=5432; fi
    while port_busy "$dbport"; do dbport=$((dbport + 1)); done
    dbpass=$(random_string 32)
  fi
  env_set SQLALCHEMY_DATABASE_URL "$(database_url "$DB_KIND" "$dbport" "$dbpass")"
  echo
  ssl_choose || { warn "Certificate failed, using a self-signed one. Change it later: pasarguard ssl"; self_signed; }
  echo

  step "Downloading the panel" get_image "$SRC_DIR.new" "$source" || die "Could not get the panel image"
  rm -rf "$SRC_DIR"; mv "$SRC_DIR.new" "$SRC_DIR"
  write_compose "$DB_KIND" "$dbport" "$dbpass"
  install_self
  if ! step "Setting up and starting" start_new; then
    # this database was created just now, so it holds nothing: clean up to allow a new try
    if ! port_busy "$port"; then
      dc down >/dev/null 2>&1
      [ "$DB_KIND" = sqlite ] || rm -rf "${DATA_DIR:?}/$DB_KIND"
      rm -f "$COMPOSE_FILE" "$ENV_FILE"
    fi
    die "Could not start PasarGuard. Fix the problem above and run the installer again."
  fi
  enable_update_watcher >/dev/null || warn "Updates from the panel are not available (no systemd and no cron)"
  echo
  line
  echo " ${G}${W}PasarGuard is ready${N}"
  echo " Address  ${B}$(panel_url)${N}"
  echo " Manage   ${W}pasarguard${N}"
  line
  if [ -z "$(env_get UVICORN_SSL_CERTFILE)" ]; then
    echo "No SSL: first run on your computer:  ssh -L $port:127.0.0.1:$port root@$(public_ip)"
  fi
  token
  warn "The token works once and expires in 5 minutes. A new one: pasarguard token"
}

start_new() { dc up -d && wait_panel; }

# updates and database moves must never overlap (an update can start from the web at any moment)
lock_panel() {
  exec 9>"$APP_DIR/update.lock"
  flock -n 9 || die "Another update or database change is running"
}

cmd_update() {
  need_root; need_install
  local source=${1:-$REPO_URL}
  # apply-update already holds this lock when it calls us
  [ "${PG_APPLYING:-0}" = 1 ] || lock_panel
  # an update by hand answers whatever the panel was still waiting for
  rm -f "$DATA_DIR/update/request" "$DATA_DIR/update/request-latest"
  [ "${PG_APPLYING:-0}" = 1 ] || rm -f "$DATA_DIR/update/status"
  banner "update"
  steps 4
  step "Downloading the panel source" fetch_source "$source" || die "Could not get the source"
  step "Backing up the database" cmd_backup || confirm "Backup failed. Continue anyway?" || die "Update cancelled"
  docker tag "$IMAGE" "$IMAGE-previous" 2>/dev/null
  step "Downloading the panel" get_image "$SRC_DIR.new" "$source" || die "Could not get the panel image; the running panel was not touched"
  if step "Restarting" apply; then
    rm -rf "$SRC_DIR"; mv "$SRC_DIR.new" "$SRC_DIR"; install_self; info "Updated"
    "$BIN" refresh-watcher || true # with the new script, so its changes take effect
  elif docker logs "$CONTAINER" 2>&1 | grep 'Running upgrade' >/dev/null; then
    # the previous version cannot open an upgraded database, so going back would only make it worse
    rm -rf "$SRC_DIR"; mv "$SRC_DIR.new" "$SRC_DIR"; install_self
    die "The new version upgraded the database but did not come up. It stays installed; check: pasarguard logs"
  else
    err "The new version failed, going back to the previous one"
    docker tag "$IMAGE-previous" "$IMAGE"; apply
    die "Update failed. If the database was migrated, restore the backup taken before the update."
  fi
}

cmd_uninstall() {
  need_root; need_install
  confirm "Remove PasarGuard?" || return 0
  dc down
  docker image rm "$IMAGE" "$IMAGE-previous" >/dev/null 2>&1
  disable_update_watcher
  rm -f "$CRON_FILE" "$BIN"
  if confirm "Also DELETE the database, certificates and backups in $DATA_DIR?"; then rm -rf "$DATA_DIR"; fi
  rm -rf "$APP_DIR"
  info "Removed"
}

# ---------------------------------------------------------------- settings
cmd_port() {
  need_install
  local old new
  old=$(env_get UVICORN_PORT); ask new "New panel port" "${1:-$old}"
  [ "$new" = "$old" ] && return 0
  valid_port "$new" && ! port_busy "$new" || { err "Port $new is invalid or in use"; return 1; }
  env_set UVICORN_PORT "$new"
  if apply; then info "Panel address: $(panel_url)"; else env_set UVICORN_PORT "$old"; apply; return 1; fi
}

cmd_path() {
  need_install
  local new; ask new "Dashboard path (like /name/)" "${1:-/$(random_string 10)/}"
  [[ $new =~ ^/([A-Za-z0-9_-]+/)?$ ]] || { err "The path must look like /name/"; return 1; }
  env_set DASHBOARD_PATH "$new" && apply && info "Panel address: $(panel_url)"
}

cmd_settings() {
  need_install
  echo "Panel address : $(panel_url)"
  echo "Port          : $(env_get UVICORN_PORT)"
  echo "Dashboard path: $(env_get DASHBOARD_PATH)"
  echo "Database      : $(env_get SQLALCHEMY_DATABASE_URL | sed -E 's#://([^:/]+):[^@]*@#://\1:****@#')"
  echo "Certificate   : $(env_get UVICORN_SSL_CERTFILE)"
  echo "Config file   : $ENV_FILE"
}

cmd_edit() { need_install; "${EDITOR:-nano}" "$ENV_FILE" && apply; }

# ---------------------------------------------------------------- service
cmd_status() {
  need_install
  dc ps
  if port_busy "$(env_get UVICORN_PORT)"; then info "Panel is listening"; else warn "Panel is not listening"; fi
}
cmd_autostart() { need_install; docker update --restart "$1" "$CONTAINER" >/dev/null && info "Restart policy: $1"; }

# ---------------------------------------------------------------- backup
cmd_backup() {
  need_install
  local name; name=pasarguard-$(date -u +%Y%m%d-%H%M%S).pgbak
  panel_cli backup "/var/lib/pasarguard/backups/$name" || return 1
  info "Saved $DATA_DIR/backups/$name"
  # keep the newest 7
  find "$DATA_DIR/backups" -name 'pasarguard-*.pgbak' 2>/dev/null | sort -r | tail -n +8 | xargs -r rm -f
  return 0 # pruning old files must not turn a good backup into a failed one
}

cmd_restore() {
  need_install
  local file=${1:-}
  if [ -z "$file" ]; then ls -1 "$DATA_DIR/backups" 2>/dev/null; ask file "Backup file (full path)" ""; fi
  [ -f "$file" ] || file=$DATA_DIR/backups/$file
  [ -f "$file" ] || { err "Backup not found"; return 1; }
  confirm "Replace ALL current data with $file?" || return 0
  mkdir -p "$DATA_DIR/backups" && cp "$file" "$DATA_DIR/backups/.restore.pgbak" || return 1
  if panel_cli restore /var/lib/pasarguard/backups/.restore.pgbak; then
    rm -f "$DATA_DIR/backups/.restore.pgbak"; apply && info "Restored"
  else
    rm -f "$DATA_DIR/backups/.restore.pgbak"; return 1
  fi
}

cmd_auto_backup() {
  need_root; need_install
  local hour; ask hour "Daily backup at which hour (0-23, 'off' to disable)" "3"
  if [ "$hour" = off ]; then rm -f "$CRON_FILE"; info "Disabled"; return; fi
  [[ $hour =~ ^([0-9]|1[0-9]|2[0-3])$ ]] || { err "Invalid hour"; return 1; }
  command -v crontab >/dev/null || warn "cron does not seem to be installed"
  echo "0 $hour * * * root $BIN backup >/var/log/pasarguard-backup.log 2>&1" >"$CRON_FILE"
  info "A backup is made every day at $hour:00 (the last 7 are kept)"
}

# ---------------------------------------------------------------- change database / original panel
db_kind() {
  local url; url=$(env_get SQLALCHEMY_DATABASE_URL)
  case $url in
    sqlite*) echo sqlite ;;
    postgres*) if grep -q 'timescale/' "$COMPOSE_FILE"; then echo timescaledb; else echo postgresql; fi ;;
    *) if grep -q 'image: mysql' "$COMPOSE_FILE"; then echo mysql; else echo mariadb; fi ;;
  esac
}

restore_into_panel() { # file.pgbak
  mkdir -p "$DATA_DIR/backups" && cp "$1" "$DATA_DIR/backups/.restore.pgbak" || return 1
  local result=0
  panel_cli restore /var/lib/pasarguard/backups/.restore.pgbak || result=1
  rm -f "$DATA_DIR/backups/.restore.pgbak"
  return "$result"
}

cmd_change_db() {
  need_root; need_install
  lock_panel
  local old stamp backup port='' pass=''
  old=$(db_kind)
  echo "Current database: $old"
  choose_database || return 1
  [ "$DB_KIND" != "$old" ] || { info "Nothing to change"; return 0; }
  confirm "Move all data to $DB_KIND? The panel stops for a few minutes." || return 0
  stamp=$(date -u +%Y%m%d-%H%M%S)
  backup=$DATA_DIR/backups/before-$DB_KIND-$stamp.pgbak
  panel_cli backup "/var/lib/pasarguard/backups/${backup##*/}" || { err "Backup failed, nothing changed"; return 1; }
  cp -p "$ENV_FILE" "$ENV_FILE.before" && cp -p "$COMPOSE_FILE" "$COMPOSE_FILE.before" || return 1
  dc down
  # data left from an earlier use of this database must not be mixed in
  if [ "$DB_KIND" = sqlite ]; then
    [ ! -f "$DATA_DIR/db.sqlite3" ] || mv "$DATA_DIR/db.sqlite3" "$DATA_DIR/db.sqlite3.old-$stamp"
  else
    [ ! -d "$DATA_DIR/$DB_KIND" ] || mv "$DATA_DIR/$DB_KIND" "$DATA_DIR/$DB_KIND.old-$stamp"
    if [[ $DB_KIND == my* || $DB_KIND == maria* ]]; then port=3306; else port=5432; fi
    while port_busy "$port"; do port=$((port + 1)); done
    pass=$(random_string 32)
  fi
  env_set SQLALCHEMY_DATABASE_URL "$(database_url "$DB_KIND" "$port" "$pass")"
  write_compose "$DB_KIND" "$port" "$pass"
  if dc up -d && wait_panel && restore_into_panel "$backup" && apply; then
    rm -f "$ENV_FILE.before" "$COMPOSE_FILE.before"
    info "Now using $DB_KIND. The old data is still in $DATA_DIR, backup: $backup"
  else
    err "Could not move to $DB_KIND, going back to $old"
    dc down
    mv "$ENV_FILE.before" "$ENV_FILE"; mv "$COMPOSE_FILE.before" "$COMPOSE_FILE"
    dc up -d && wait_panel
    return 1
  fi
}

# unpack a backup of the original PasarGuard: one zip, .z01 + .zip volumes or .partNN.zip pieces
unpack_original() { # file dir
  local file=$1 dir=$2 base
  if [[ $file =~ \.part[0-9]+\.zip$ ]]; then
    base=${file%.part*}
    cat "$base".part*.zip >"$dir/whole.zip" && unzip -q "$dir/whole.zip" -d "$dir/files"
  elif ls "${file%.zip}".z[0-9][0-9] >/dev/null 2>&1; then
    command -v zip >/dev/null || apt-get install -y -q zip || return 1
    zip -q -s 0 "$file" --out "$dir/whole.zip" && unzip -q "$dir/whole.zip" -d "$dir/files"
  else
    unzip -q "$file" -d "$dir/files"
  fi
}

# a .env line may look like KEY = "value"
original_env() { sed -n "s/^[[:space:]]*$2[[:space:]]*=[[:space:]]*//p" "$1" 2>/dev/null | tail -1 | tr -d "\"'\r"; }

original_kind() { # unpacked dir
  local url; url=$(original_env "$1/.env" SQLALCHEMY_DATABASE_URL)
  case $url in
    sqlite*) echo sqlite ;;
    '') [ -f "$1/db.sqlite3" ] && echo sqlite ;; # the original defaults to SQLite
    postgres*) if grep -q 'timescale' "$1/docker-compose.yml" 2>/dev/null; then echo timescaledb; else echo postgresql; fi ;;
    mysql* | mariadb*) if grep -Eq 'image:[[:space:]]*"?mysql' "$1/docker-compose.yml" 2>/dev/null; then echo mysql; else echo mariadb; fi ;;
    *) return 1 ;;
  esac
}

# load the dump into a throw-away database server and print its URL
load_original() { # kind dir work
  local kind=$1 dir=$2 pass name port client image db sql owner i
  pass=$(random_string 24); name=$CONTAINER-import
  if [ "$kind" = sqlite ]; then
    db=$(original_env "$dir/.env" SQLALCHEMY_DATABASE_URL); db=$dir/${db##*/}
    [ -f "$db" ] || db=$(find "$dir" -maxdepth 1 \( -name '*.sqlite3' -o -name '*.sqlite' -o -name '*.db' \) | head -1)
    [ -n "$db" ] || { err "No SQLite database in the backup"; return 1; }
    cp "$db" "$3/db.sqlite3" && echo "sqlite+aiosqlite:////work/db.sqlite3"
    return
  fi
  docker rm -f "$name" >/dev/null 2>&1
  case $kind in
    mariadb | mysql)
      port=3390; while port_busy "$port"; do port=$((port + 1)); done
      image=mariadb:11.4 client=mariadb
      [ "$kind" = mariadb ] || image=mysql:8.4 client=mysql
      docker run -d --name "$name" -p "127.0.0.1:$port:3306" -e MYSQL_ROOT_PASSWORD="$pass" \
        -e MYSQL_DATABASE=pasarguard "$image" >/dev/null || return 1
      for i in $(seq 90); do
        docker exec -e MYSQL_PWD="$pass" "$name" "$client" -h 127.0.0.1 -u root -e 'select 1' >/dev/null 2>&1 && break
        sleep 2
      done
      docker exec -i -e MYSQL_PWD="$pass" "$name" "$client" -u root pasarguard <"$dir/db_backup.sql" || return 1
      db=$(docker exec -e MYSQL_PWD="$pass" "$name" "$client" -u root -N -e \
        "select table_schema from information_schema.tables where table_name='alembic_version' limit 1")
      [ -n "$db" ] || { err "The dump holds no PasarGuard database"; return 1; }
      echo "mysql+asyncmy://root:$pass@127.0.0.1:$port/$db?charset=utf8mb4" ;;
    *)
      port=5490; while port_busy "$port"; do port=$((port + 1)); done
      image=postgres:17-alpine
      [ "$kind" = postgresql ] || image=timescale/timescaledb:latest-pg17
      docker run -d --name "$name" -p "127.0.0.1:$port:5432" -e POSTGRES_PASSWORD="$pass" "$image" >/dev/null || return 1
      # the first start restarts the server once, so wait for TCP
      for i in $(seq 90); do docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 2; done
      sql=$dir/db_backup.sql
      if [ ! -f "$sql" ]; then
        db=$(original_env "$dir/.env" SQLALCHEMY_DATABASE_URL); db=${db##*/}; db=${db%%\?*}
        sql=$(awk -F'\t' -v db="$db" '$1 == db {print $4}' "$dir/pg_dump/manifest.tsv" 2>/dev/null)
        sql=$dir/pg_dump/${sql:-db-001.sql}
      fi
      [ -f "$sql" ] || { err "No PostgreSQL dump in the backup"; return 1; }
      for owner in $(sed -n 's/.* OWNER TO "\{0,1\}\([A-Za-z0-9_]*\)"\{0,1\};$/\1/p' "$sql" | sort -u); do
        docker exec "$name" psql -q -U postgres -c "CREATE ROLE \"$owner\"" >/dev/null 2>&1
      done
      docker exec "$name" createdb -U postgres pasarguard || return 1
      if [ "$kind" = timescaledb ]; then
        docker exec "$name" psql -q -U postgres -d pasarguard -c 'CREATE EXTENSION IF NOT EXISTS timescaledb' \
          -c 'SELECT timescaledb_pre_restore()' >/dev/null || return 1
      fi
      sed -E '/^(DROP|CREATE) EXTENSION.*timescaledb/d; /^COMMENT ON EXTENSION timescaledb/d' "$sql" |
        docker exec -i "$name" psql -q -v ON_ERROR_STOP=1 -U postgres -d pasarguard >/dev/null || return 1
      if [ "$kind" = timescaledb ]; then
        docker exec "$name" psql -q -U postgres -d pasarguard -c 'SELECT timescaledb_post_restore()' >/dev/null || return 1
      fi
      echo "postgresql+asyncpg://postgres:$pass@127.0.0.1:$port/pasarguard" ;;
  esac
}

import_original() { # file work
  local dir=$2/files kind url root
  unpack_original "$1" "$2" || { err "Could not open the backup"; return 1; }
  root=$(find "$dir" -maxdepth 2 -name .env | head -1)
  [ -n "$root" ] || { err "This is not a PasarGuard backup (no .env inside)"; return 1; }
  dir=${root%/.env}
  kind=$(original_kind "$dir") || { err "Unknown database in the backup"; return 1; }
  info "Reading the $kind backup"
  url=$(load_original "$kind" "$dir" "$2") || return 1
  docker run --rm --network host -v "$2:/work" -v "$dir/.env:/code/.env:ro" -e SQLALCHEMY_DATABASE_URL="$url" \
    --entrypoint sh "$IMAGE" -c 'alembic upgrade head && python pasarguard-cli.py backup /work/import.pgbak' ||
    { err "Could not convert the data. Is the original panel newer than this one?"; return 1; }
  cmd_backup || { err "Could not back up the current data, nothing changed"; return 1; }
  restore_into_panel "$2/import.pgbak" || return 1
  # certificates and similar files, never replacing what is already here
  [ ! -d "$dir/pasarguard_data/certs" ] || { mkdir -p "$DATA_DIR/certs" && cp -an "$dir/pasarguard_data/certs/." "$DATA_DIR/certs/"; }
  apply && info "Imported. Sign in with the admins of the original panel."
}

cmd_import_original() {
  need_root; need_install
  lock_panel
  local file=${1:-} work result=0
  [ -n "$file" ] || ask file "Backup file of the original PasarGuard (.zip, full path)" ""
  [ -f "$file" ] || { err "File not found"; return 1; }
  confirm "Replace ALL current data with this backup?" || return 0
  work=$(mktemp -d) || return 1
  import_original "$(realpath "$file")" "$work" || result=1
  docker rm -f "$CONTAINER-import" >/dev/null 2>&1
  rm -rf "$work"
  return "$result"
}

cmd_export_original() {
  need_root; need_install
  local name; name=original-$(date -u +%Y%m%d-%H%M%S).sqlite3
  panel_cli export-original "/var/lib/pasarguard/backups/$name" || return 1
  info "Saved $DATA_DIR/backups/$name"
  echo "Install the original PasarGuard with SQLite, stop it, put this file in place of its db.sqlite3 and start it."
}

# ---------------------------------------------------------------- update from the panel
# Always on. A timer on the host (cron without systemd) looks for a request every 20 seconds and
# only ever installs the latest release: the request file carries nothing the host would run.
enable_update_watcher() {
  local dir=$DATA_DIR/update cron=${PG_UPDATE_CRON:-/etc/cron.d/pasarguard-update}
  mkdir -p "$dir"
  touch "$dir/enabled" "$dir/alive"
  rm -f "$dir/allow-upload" "$APP_DIR/allow-upload" "$dir/source.zip"
  if command -v systemctl >/dev/null; then
    # the path unit of older versions is replaced by the timer
    systemctl disable --now pasarguard-update.path >/dev/null 2>&1
    rm -f "$UNIT_DIR/pasarguard-update.path"
    cat >"$UNIT_DIR/pasarguard-update.service" <<UNIT
[Unit]
Description=Update PasarGuard

[Service]
Type=oneshot
LogLevelMax=notice
Environment=HOME=/root PG_APP_DIR=$APP_DIR PG_DATA_DIR=$DATA_DIR
ExecStart=$BIN apply-update
UNIT
    cat >"$UNIT_DIR/pasarguard-update.timer" <<UNIT
[Unit]
Description=Check for a PasarGuard update requested in the panel

[Timer]
OnActiveSec=10
OnBootSec=30
OnUnitInactiveSec=20
AccuracySec=5

[Install]
WantedBy=timers.target
UNIT
    if systemctl daemon-reload && systemctl enable pasarguard-update.timer >/dev/null 2>&1 &&
      systemctl restart pasarguard-update.timer >/dev/null 2>&1; then
      rm -f "$cron"
      return 0
    fi
  fi
  [ -d "$(dirname "$cron")" ] || return 1
  printf 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n* * * * * root HOME=/root PG_APP_DIR=%s PG_DATA_DIR=%s %s apply-update >/dev/null 2>&1\n' \
    "$APP_DIR" "$DATA_DIR" "$BIN" >"$cron"
}

disable_update_watcher() {
  systemctl disable --now pasarguard-update.timer pasarguard-update.path >/dev/null 2>&1
  rm -f "$UNIT_DIR"/pasarguard-update.{timer,path,service} "${PG_UPDATE_CRON:-/etc/cron.d/pasarguard-update}"
  systemctl daemon-reload >/dev/null 2>&1
}

cmd_apply_update() {
  need_root; need_install
  local dir=$DATA_DIR/update
  mkdir -p "$dir"
  touch "$dir/alive"
  exec 9>"$APP_DIR/update.lock"
  flock -n 9 || return 0
  if [ ! -f "$dir/request-latest" ]; then
    # nobody holds the lock, so a "running" left here was interrupted (reboot, killed)
    [ "$(cat "$dir/status" 2>/dev/null)" != running ] || echo failed >"$dir/status"
    return 0
  fi
  rm -f "$dir/request-latest"
  echo running >"$dir/status"
  if (PG_APPLYING=1 PG_NONINTERACTIVE=1 cmd_update "$REPO_URL") >"$dir/log" 2>&1; then
    echo success >"$dir/status"
  else
    echo failed >"$dir/status"
  fi
}

# ---------------------------------------------------------------- server tools
cmd_firewall() {
  need_root
  command -v ufw >/dev/null || { confirm "Install ufw?" || return 0; apt-get install -y ufw || return 1; }
  local choice port ssh_port
  echo "1) Status  2) Open port  3) Close port  4) Enable  5) Disable"
  ask choice "Choose" 1
  case $choice in
    1) ufw status numbered ;;
    2) ask port "Port (443 or 443/udp)" ""; [ -n "$port" ] && ufw allow "$port" ;;
    3) ask port "Port" ""; [ -n "$port" ] && ufw delete allow "$port" ;;
    4) # never lock out the current SSH session
      ssh_port=$(echo "${SSH_CONNECTION:-}" | awk '{print $4}')
      ufw allow "${ssh_port:-22}/tcp"; ufw allow 80/tcp
      installed && ufw allow "$(env_get UVICORN_PORT)/tcp"
      warn "Allowed SSH (${ssh_port:-22}), 80 and the panel port. Open inbound ports of local nodes too."
      ufw --force enable ;;
    5) ufw disable ;;
  esac
}

# BBR with fq keeps throughput up on lossy long distance links; larger buffers and fast open help too
network_tuning() {
  modprobe tcp_bbr 2>/dev/null
  cat >"${PG_SYSCTL_FILE:-/etc/sysctl.d/99-pasarguard-net.conf}" <<'SYSCTL'
net.core.default_qdisc=fq
net.ipv4.tcp_congestion_control=bbr
net.core.rmem_max=16777216
net.core.wmem_max=16777216
net.ipv4.tcp_rmem=4096 87380 16777216
net.ipv4.tcp_wmem=4096 65536 16777216
net.core.somaxconn=8192
net.core.netdev_max_backlog=16384
net.ipv4.tcp_fastopen=3
net.ipv4.tcp_mtu_probing=1
net.ipv4.tcp_slow_start_after_idle=0
SYSCTL
  # apply what this kernel supports; a missing setting must not stop an installation
  sysctl -e -q -p "${PG_SYSCTL_FILE:-/etc/sysctl.d/99-pasarguard-net.conf}" 2>/dev/null || true
}

cmd_bbr() {
  need_root
  network_tuning
  info "Network tuning applied: $(sysctl -n net.ipv4.tcp_congestion_control 2>/dev/null)"
}

usage() {
  cat <<TXT
pasarguard                 menu
pasarguard install [src]   install        pasarguard update <src>    update
pasarguard uninstall       remove         pasarguard token          one-time owner token
pasarguard start|stop|restart|status|logs|enable|disable
pasarguard settings|port|path|edit|ssl
pasarguard backup|restore [file]|autobackup
pasarguard firewall|bbr
pasarguard change-db       move all data to another database
pasarguard import-original [backup.zip]   bring data from the original PasarGuard
pasarguard export-original                 take data back to it (SQLite)
<src> = folder, .zip, .tar.gz or git URL of the panel source
TXT
}

run() {
  local cmd=$1; shift
  case $cmd in
    install) cmd_install "$@" ;;
    update) cmd_update "$@" ;;
    uninstall) cmd_uninstall ;;
    token) token ;;
    start) need_install; dc up -d && wait_panel ;;
    stop) need_install; dc stop ;;
    restart) need_install; apply ;;
    status) cmd_status ;;
    logs) need_install; docker logs -f --tail 200 "$CONTAINER" ;;
    enable) cmd_autostart unless-stopped ;;
    disable) cmd_autostart no ;;
    settings) cmd_settings ;;
    port) cmd_port "$@" ;;
    path) cmd_path "$@" ;;
    edit) cmd_edit ;;
    ssl) ssl_menu ;;
    backup) cmd_backup ;;
    restore) cmd_restore "$@" ;;
    autobackup) cmd_auto_backup ;;
    firewall) cmd_firewall ;;
    bbr) cmd_bbr ;;
    change-db) cmd_change_db ;;
    import-original) cmd_import_original "$@" ;;
    export-original) cmd_export_original ;;
    apply-update) cmd_apply_update ;;
    refresh-watcher) need_root; need_install; enable_update_watcher ;;
    help | -h | --help) usage ;;
    *) usage; return 1 ;;
  esac
}

menu_header() {
  local state="${D}not installed${N}"
  if installed; then
    if port_busy "$(env_get UVICORN_PORT)"; then state="${G}● running${N}  ${D}$(panel_url)${N}"; else state="${R}● stopped${N}"; fi
  fi
  [ -t 1 ] && printf '\e[H\e[2J'
  banner
  echo " $state"
}

menu() {
  local choice i n
  # group title, then "action:label" pairs
  local items=(
    "#Panel" install:Install update:Update uninstall:Uninstall status:Status start:Start stop:Stop restart:Restart logs:Logs
    "#Access" token:"Owner token" settings:Settings port:Port path:"Dashboard path" ssl:"SSL certificate" edit:"Edit config"
    "#Data" backup:Backup restore:Restore autobackup:"Daily backup" change-db:"Change database"
    import-original:"Import original" export-original:"Export original"
    "#Server" firewall:Firewall bbr:BBR enable:"Autostart on" disable:"Autostart off"
  )
  while true; do
    local actions=() column=0
    menu_header
    n=0
    for i in "${items[@]}"; do
      if [[ $i == \#* ]]; then
        [ "$column" = 0 ] || echo
        column=0
        echo; echo " ${M}▍${N}${W}${i#\#}${N}"
        continue
      fi
      actions+=("${i%%:*}")
      n=$((n + 1))
      printf '  %s%2d%s  %-18s' "$B" "$n" "$N" "${i#*:}"
      column=$((1 - column))
      [ "$column" = 1 ] || echo
    done
    [ "$column" = 0 ] || echo
    echo; echo "  ${D} 0  Exit${N}"
    line
    read -r -p " ${B}❯${N} " choice || break
    [ "$choice" = 0 ] && break
    if [[ $choice =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le ${#actions[@]} ]; then
      (run "${actions[$((choice - 1))]}") # a failed action must not close the menu
    else
      err "Invalid choice"
    fi
    read -r -p " ${D}Press Enter to continue${N}" _ || break
  done
}

if [ $# -eq 0 ]; then menu; else run "$@"; fi
