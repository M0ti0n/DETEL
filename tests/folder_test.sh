#!/bin/bash
# folder.sh with a real SMB server (sudo, a throwaway server: installs Samba, changes /etc/fstab).
set -euo pipefail
cd "$(dirname "$0")/.."; run() { bash "INSTALLATION GUIDE/folder.sh" "$@"; }
ok() { echo "ok  $*"; }; J=$(mktemp); api() { curl -sS --max-time 40 -b $J -c $J -H 'Content-Type: application/json' -X "$1" "http://localhost:8097/api$2" ${3:+-d "$3"}; }
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1; apt-get install -y -q samba cifs-utils >/dev/null
/opt/detel/risbe-env/bin/python tests/sample.py /srv/smb; mkdir -p /srv/smb/prazna; chmod -R a+rX /srv/smb
useradd -M reader 2>/dev/null || true; printf 'skrivno geslo#1\nskrivno geslo#1\n' | smbpasswd -s -a reader >/dev/null
printf '[global]\nmap to guest = never\n[narocila]\npath = /srv/smb/narocila\nvalid users = reader\nread only = no\n[NC programi]\npath = /srv/smb\nvalid users = reader\nread only = no\n' > /etc/samba/smb.conf; systemctl restart smbd
api POST /auth/signin '{"name":"Admin","password":""}' >/dev/null
# GitHub's machines have a disk of their own on /mnt that is not always there; an ordinary server does not
sed -i -E 's#^([^\#]\S*\s+/mnt\s)#\#\1#' /etc/fstab; systemctl daemon-reload; cp /etc/fstab /tmp/fstab
export DETEL_SMB_USER=reader DETEL_SMB_PASSWORD='skrivno geslo#1'
bad() { if DETEL_SHARE="$2" run "$1" > /tmp/out 2>&1; then cat /tmp/out; echo "must fail"; exit 1; fi; grep -E "$3" /tmp/out || { cat /tmp/out; exit 1; }; cmp /etc/fstab /tmp/fstab; }
DETEL_SMB_PASSWORD=narobe bad laser '\\127.0.0.1\NC programi\laser' "zavrnil uporabnika"; bad laser '\\127.0.0.1\ni-te-mape' "te mape tam ni"; bad laser 'P:\laser' "ni pot do mape"; bad "../x" '\\127.0.0.1\narocila' "Ime naj bo"; bad risbe '\\127.0.0.1\NC programi\laser' "map naročil .* tu ni"
ok "wrong password, no such folder, a drive letter, a bad name, the wrong folder: says which, changes nothing"

DETEL_SHARE='\\127.0.0.1\NC programi\laser' run laser | tee /tmp/out; grep -q "\.cnc 3" /tmp/out; grep -q "/mnt/detel/laser" /tmp/out; [ "$(stat -c %a /etc/detel-mapa-laser)" = 600 ]; DETEL_SHARE='\\127.0.0.1\NC programi\prazna' run plazma > /tmp/out; grep -q DELUJE /tmp/out; DETEL_SHARE='\\127.0.0.1\narocila' run risbe > /tmp/out; grep -q DELUJE /tmp/out
M=$(api GET /machines | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['id'])"); api PUT "/machines/$M" '{"dir":"/mnt/detel/laser","jobDir":""}' | tee /tmp/out; grep -q '"programs":3' /tmp/out; ok "the programs of a machine, an empty folder and the drawings are connected"
sheets() { api GET /state | python3 -c "import json,sys;print(sum(x['m']==$M and not x['gone'] for x in json.load(sys.stdin)['sheets']))"; }; has() { for i in $(seq 40); do [ "$(sheets)" = "$1" ] && return; sleep 1; done; echo "expected $1 programs, got $(sheets)"; exit 1; }
has 3; cp /srv/smb/laser/22_1.CNC /srv/smb/laser/30_1.CNC; S=$SECONDS; has 4; echo "after $((SECONDS - S)) s"; rm /srv/smb/laser/30_1.CNC; has 3; cp /srv/smb/laser/22_1.CNC /srv/smb/laser/30_1.CNC; has 4; ok "a new program over there shows by itself, and one taken away goes"
api GET "/turn?machine=$M&file=22_1.CNC&deg=90" | grep -q G980; api POST /turn "{\"machine\":$M,\"file\":\"22_1.CNC\",\"deg\":90}" | grep -q turnWrite; [ ! -e /srv/smb/laser/22_1_R90.CNC ]
for d in detel/laser narocila; do if touch /mnt/$d/x 2>/dev/null; then exit 1; fi; done; runuser -u nobody -- ls /mnt/narocila >/dev/null; ok "nobody on this server can write there, KOS and SOVA can read the drawings too"
chown reader /srv/smb/prazna; chmod 755 /srv/smb/prazna /srv/smb/laser; cp /etc/fstab /tmp/fstab
export DETEL_WRITE=1; bad laser '\\127.0.0.1\NC programi\laser' "ne sme spreminjati"; [ -z "$(ls -A /srv/smb/laser | grep detel-preizkus)" ]
DETEL_SHARE='\\127.0.0.1\NC programi\prazna' run laser2 > /tmp/out; grep -q "sme shranjevati" /tmp/out; runuser -u detel -- touch /mnt/detel/laser2/x_R90.CNC; [ -f /srv/smb/prazna/x_R90.CNC ]; if runuser -u nobody -- touch /mnt/detel/laser2/y 2>/dev/null; then exit 1; fi; unset DETEL_WRITE
ok "only when it was allowed can DETEL save turned programs, and nobody else; a user of that server who may not is recognized"
unset DETEL_SHARE; echo | run risbe > /tmp/out; grep -q "že povezana (samo za branje):  //127.0.0.1/narocila" /tmp/out; [ "$(grep -c /mnt/narocila /etc/fstab)" = 1 ]; ok "a connection that is there already is used"

systemctl stop smbd; S=$SECONDS; for i in $(seq 90); do api GET /state > /tmp/state; grep -q folderAway /tmp/state && break; sleep 1; done; grep -q folderAway /tmp/state; echo "noticed after $((SECONDS - S)) s"; [ "$(sheets)" = 4 ]; curl -fs http://localhost:8097/api/health >/dev/null; ok "that server is off: DETEL says so, keeps the list and goes on"
systemctl start smbd; for i in $(seq 60); do api GET /state > /tmp/state; grep -q folderAway /tmp/state || break; sleep 2; done; if grep -q folderAway /tmp/state; then exit 1; fi; ok "and when it is back, so are the programs"
echo; echo "other servers work"
