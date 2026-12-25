#!/bin/bash
# DETEL server on Linux (Ubuntu / Debian) with PostgreSQL. It can be the same server as GNEZDO, KOS or SOVA: DETEL gets its own
# database, its own folder (/opt/detel) and its own port, and touches nothing of theirs.
#
# Run:  sudo bash install.sh
# Another port:  sudo DETEL_PORT=8098 bash install.sh
# Safe to run again: the database and the settings are kept (the database password is renewed).
set -euo pipefail

PORT=${DETEL_PORT:-8097}
URL=${DETEL_URL:-https://github.com/M0ti0n/DETEL/releases/latest/download/detel-server-linux.tar.gz}
APP=/opt/detel
CFG=$APP/config.json

if [ "$(id -u)" -ne 0 ]; then echo "Zaženi s sudo:  sudo bash $0"; exit 1; fi
cd /tmp
step() { echo; echo "=== $* ==="; }
if ! systemctl is-active --quiet detel 2>/dev/null && ss -ltn "sport = :$PORT" | grep -q LISTEN; then
  echo "Vrata $PORT uporablja drug program. Izberi druga:  sudo DETEL_PORT=8098 bash $0"; exit 1
fi

step "1/6 Paketi"
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_SUSPEND=1   # installing a package must not restart other programs on this server (GNEZDO, its database)
apt-get update -q
apt-get install -y -q postgresql curl openssl python3
systemctl enable --now postgresql
for i in $(seq 1 30); do pg_isready -q && break; sleep 1; done
pg_isready

step "2/6 Prenos"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fL --retry 3 -o "$TMP/detel.tar.gz" "$URL"
tar tzf "$TMP/detel.tar.gz" detel/program/Detel.Api >/dev/null

step "3/6 Baza podatkov za DETEL"
PW=$(openssl rand -hex 24)
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'detel') THEN CREATE ROLE detel LOGIN; END IF;
END \$\$;
ALTER ROLE detel LOGIN PASSWORD '$PW';
SQL
if sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'detel'" | grep -q 1; then
  echo "baza detel že obstaja: ostane"
else
  sudo -u postgres createdb -O detel -E UTF8 -T template0 detel
  echo "baza detel je narejena"
fi

step "4/6 Program in nastavitve"
id detel >/dev/null 2>&1 || useradd --system --home-dir $APP --shell /usr/sbin/nologin detel
systemctl stop detel 2>/dev/null || true
rm -rf $APP/program $APP/risbe
tar xzf "$TMP/detel.tar.gz" -C /opt
[ -f "$CFG" ] || cp $APP/config.example.json "$CFG"
DETEL_PW="$PW" DETEL_PORT="$PORT" DETEL_TZ="$(timedatectl show -p Timezone --value 2>/dev/null || echo UTC)" python3 - "$CFG" <<'PY'
import json, os, sys
p = sys.argv[1]
c = json.load(open(p, encoding="utf-8"))
c["ConnectionStrings"]["Detel"] = "Host=localhost;Port=5432;Database=detel;Username=detel;Password=" + os.environ["DETEL_PW"]
c["Urls"] = "http://0.0.0.0:" + os.environ["DETEL_PORT"]
c.setdefault("Detel", {})["TimeZone"] = os.environ["DETEL_TZ"]
json.dump(c, open(p, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
PY
mkdir -p $APP/data
chown -R root:root $APP; chown -R detel:detel $APP/data "$CFG"
chmod 700 $APP/data; chmod 600 "$CFG"
unset PW
bash $APP/risbe/setup.sh

step "5/6 Storitev, požarni zid, nočna kopija"
cp $APP/detel.service /etc/systemd/system/detel.service
systemctl daemon-reload
systemctl enable detel
systemctl restart detel
if command -v ufw >/dev/null && ufw status | grep "Status: active" >/dev/null; then ufw allow "$PORT/tcp" >/dev/null; echo "požarni zid: vrata $PORT so odprta"; fi
install -d -o postgres -g postgres -m 700 /var/backups/detel
cat > /usr/local/bin/detel-backup <<'BACKUP'
#!/bin/bash
# DETEL nightly backup: the database and the settings, kept 30 days in /var/backups/detel.
# Its messages:  journalctl -t detel-backup
set -uo pipefail
DIR=/var/backups/detel; DAY=$(date +%F)
log() { logger -t detel-backup "$*"; echo "$*"; }
cd /tmp
if runuser -u postgres -- pg_dump -Fc detel > "$DIR/detel-$DAY.dump.part" && mv "$DIR/detel-$DAY.dump.part" "$DIR/detel-$DAY.dump"; then
  log "baza shranjena: $DIR/detel-$DAY.dump"
else
  rm -f "$DIR/detel-$DAY.dump.part"; log "NAPAKA: varnostna kopija baze ni uspela"; exit 1
fi
tar czf "$DIR/detel-files-$DAY.tar.gz" -C /opt/detel --exclude=data/cache --exclude=data/backups config.json data && log "nastavitve shranjene"
find "$DIR" -maxdepth 1 -name 'detel-*' -mtime +30 -delete
BACKUP
chmod 755 /usr/local/bin/detel-backup
echo '30 2 * * * root /usr/local/bin/detel-backup >/dev/null 2>&1' > /etc/cron.d/detel-backup
echo "varnostna kopija vsako noč ob 2:30 v /var/backups/detel"

step "6/6 Preverjanje"
for i in $(seq 1 60); do curl -fs "http://localhost:$PORT/api/health" && break; sleep 1; done; echo
if curl -fs "http://localhost:$PORT/api/health" >/dev/null; then
  echo; echo "DETEL TEČE:  http://$(hostname -I | awk '{print $1}'):$PORT"
  echo "Prijavi se kot Admin (brez gesla) in takoj nastavi geslo: ime zgoraj desno -> Nastavi geslo"
else
  echo "DETEL NE ODGOVARJA. Zadnja sporočila:"; journalctl -u detel -n 60 --no-pager; exit 1
fi
