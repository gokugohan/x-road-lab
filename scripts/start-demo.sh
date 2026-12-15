#!/bin/bash
# Starts the demonstration and waits until DNTT can call DNRN through X-Road.
#
#   1. docker compose up -d
#   2. waits for the Central Server and both Security Servers to answer
#   3. if a Security Server has no valid OCSP response for its authentication
#      certificate (usual after a restart), empties its OCSP cache
#      (scripts/clear-ocsp-cache.sh)
#   4. checks the X-Road path with the allowedMethods metaservice, as the
#      portal does, and lists the services DNTT may call
#
# Usage: scripts/start-demo.sh
set -uo pipefail

cd "$(dirname "$0")/.."

PORTAL=http://localhost:8000
CLIENT=TEST/GOV/4321/DNTT
PROVIDER=TEST/GOV/1234/DNRN
SERVICES=(IdentityCard Passport CriminalRecord)
START=$(date +%s)

elapsed() { local s=$(( $(date +%s) - START )); printf '%d:%02d' $((s / 60)) $((s % 60)); }
say() { echo "[$(elapsed)] $*"; }

# Waits until a command succeeds. Args: description, timeout in seconds, command...
wait_for() {
  local what=$1 max=$2; shift 2
  local t0=$(date +%s)
  say "waiting for $what (max $((max / 60)) min)"
  until "$@"; do
    if (( $(date +%s) - t0 > max )); then
      say "ERROR: $what did not come up in $((max / 60)) min. Check: docker compose ps, docker logs <container>"
      return 1
    fi
    sleep 10
  done
  say "$what is up"
}

ui_up() { # the portal proxies /health/<server> to its admin UI on port 4000
  local c
  c=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$PORTAL/health/$1")
  [[ $c == 200 || $c == 401 || $c == 403 ]]
}

probe() { # sets CODE and BODY: allowedMethods through ss-mtc and ss-moj
  local out
  out=$(curl -s -m 30 -w '\n%{http_code}' -H "X-Road-Client: $CLIENT" -H 'Accept: application/json' \
    "$PORTAL/demo/xroad/r1/$PROVIDER/allowedMethods")
  CODE=${out##*$'\n'}
  BODY=${out%$'\n'*}
}

proxy_answers() { probe; [[ $CODE != 000 && $CODE != 502 && $CODE != 503 && $CODE != 504 ]]; }

say "starting containers"
docker compose up -d || exit 1

wait_for "Central Server (cs)" 900 ui_up cs || exit 1
wait_for "Security Server ss-moj" 600 ui_up ss-moj || exit 1
wait_for "Security Server ss-mtc" 600 ui_up ss-mtc || exit 1
wait_for "the X-Road message path through ss-mtc" 600 proxy_answers || exit 1

if [[ $CODE != 200 ]]; then
  if grep -qiE 'no authentication certificate|ssl_authentication' <<<"$BODY"; then
    say "no valid OCSP response for an authentication certificate yet: emptying the OCSP caches"
    scripts/clear-ocsp-cache.sh ss-mtc || exit 1
    scripts/clear-ocsp-cache.sh ss-moj || exit 1
  fi
  for i in $(seq 1 12); do # up to 2 min for the new responses to be used
    probe
    [[ $CODE == 200 ]] && break
    sleep 10
  done
fi

if [[ $CODE != 200 ]]; then
  say "ERROR: the X-Road path is not ready. ss-mtc answered HTTP $CODE:"
  echo "$BODY" | head -c 500; echo
  echo "See the troubleshooting table in docs/configuration-guide.md, and docker logs ss-mtc / docker logs ss-moj."
  exit 1
fi

say "READY: DNTT can call DNRN through X-Road"
for s in "${SERVICES[@]}"; do
  if grep -q "\"service_code\":\"$s\"" <<<"$BODY"; then
    echo "   $s: allowed"
  else
    echo "   $s: no access right yet (on ss-moj: DNRN > Service clients, guide 5.2)"
  fi
done
echo "Portal: $PORTAL"
exit 0
