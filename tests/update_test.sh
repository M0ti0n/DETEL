#!/bin/bash
# update.sh on an installed DETEL (sudo, a throwaway server). $1: a folder with detel/ of a made-up version 9.9.9 that also changes the database
# (900-test.sql). $2: a folder with this version's package.
set -euo pipefail
cd "$(dirname "$0")/.."; NEXT=$1; OUT=$2; U="bash /opt/detel/update.sh"
ok() { echo "ok  $*"; }; ver() { curl -fs http://localhost:8097/api/health | grep -oE '[0-9]+\.[0-9]+\.[0-9]+'; }
q() { runuser -u postgres -- psql -tAc "$1" detel; }; last() { q "SELECT max(name) FROM migration"; }; is() { [ "$1" = "$2" ] || { echo "expected '$2', got '$1'"; exit 1; }; }
cd /tmp; tar czf /tmp/next.tar.gz -C "$NEXT" detel; FIRST=$(ver); BASE=$(last); q "INSERT INTO app_user (name, role, stamp) VALUES ('before the update', 'viewer', 'x')"; P=$(q "SELECT count(*) FROM app_user"); E=$(q "SELECT count(*) FROM event")

# a version that changes the database and then does not answer
rm -rf /tmp/bad && cp -r "$NEXT" /tmp/bad && cd /tmp/bad/detel/program && mv Detel.Api real
printf '#!/bin/bash\nsed "s/:8097/:18097/" "$DETEL_CONFIG" > /tmp/c.json\nDETEL_CONFIG=/tmp/c.json exec "$(dirname "$0")/real"\n' > Detel.Api && chmod 755 Detel.Api && cd /tmp && tar czf /tmp/bad.tar.gz -C /tmp/bad detel
if DETEL_WAIT=15 DETEL_URL=file:///tmp/bad.tar.gz $U > /tmp/out 2>&1; then echo "must fail"; exit 1; fi; tail -5 /tmp/out; grep -q "DETEL $FIRST spet teče" /tmp/out; is "$(ver)" "$FIRST"; is "$(last)" "$BASE"; is "$(q "SELECT count(*) FROM app_user")" "$P"; ok "a version that does not start: the one before is put back, with its database"
echo "not a package" > /tmp/no.tar.gz; if DETEL_URL=file:///tmp/no.tar.gz $U > /tmp/out 2>&1; then exit 1; fi; is "$(ver)" "$FIRST"; ok "a broken download changes nothing"
DETEL_URL=file:///tmp/next.tar.gz $U; is "$(ver)" 9.9.9; is "$(last)" 900-test.sql; is "$(q "SELECT count(*) FROM app_user")" "$P"; is "$(q "SELECT count(*) FROM event")" "$E"; ok "updates; the database is changed, the data stays"
ls -la /var/backups/detel; echo; echo "updates work"
