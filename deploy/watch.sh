#!/usr/bin/env bash
# Tells you when the server, the reminder worker, the disk or the backup needs attention.
# Run on the server, from cron:
#   */5 * * * * ALERT_PING_URL=https://hc-ping.com/<id> /home/ubuntu/medicare-ai/watch.sh >/dev/null
#
# A server that is down cannot say so. So this calls ALERT_PING_URL when all is well and
# ALERT_PING_URL/fail, with the reasons, when it is not; the service behind that address alerts you
# in both cases: on a failure, and when the calls stop. Made for healthchecks.io, hosted or your own.
# Only the fixed sentences below and numbers are sent: no names, addresses or log lines.
#
# Optional: WATCH_URL=https://app.example.com   the site answers from here, certificate not about to end
#           BACKUP_DIR=/var/backups/medicare    the newest finished backup is recent
set -uo pipefail

: "${ALERT_PING_URL:?set ALERT_PING_URL: without it nobody is told}"
worker_minutes=${WATCH_WORKER_MINUTES:-10}
disk_percent=${WATCH_DISK_PERCENT:-80}
backup_hours=${WATCH_BACKUP_HOURS:-26}
cert_days=${WATCH_CERT_DAYS:-14}
retry_seconds=${WATCH_RETRY_SECONDS:-60}

container() { sudo docker ps -q --filter "label=com.docker.compose.service=$1" | head -1; }

check() { # one line for each problem
  local service cid state age used newest host
  for service in backend frontend; do
    cid=$(container "$service")
    state=$([ -n "$cid" ] && sudo docker inspect --format '{{.State.Health.Status}}' "$cid" 2>/dev/null)
    [ "$state" = healthy ] || echo "The $service is not healthy."
  done

  # The time of the last round that succeeded: old when the worker stopped and when it keeps failing.
  cid=$(container postgres)
  age=$([ -n "$cid" ] && sudo docker exec "$cid" psql -U medicare -d medicare -At -c \
    "SELECT floor(extract(epoch FROM now() - last_tick_at) / 60)::int FROM worker_heartbeats WHERE name = 'reminders'" 2>/dev/null)
  if ! [[ $age =~ ^-?[0-9]+$ ]]; then
    echo "Cannot tell whether reminders are being sent."
  elif [ "$age" -ge "$worker_minutes" ]; then
    echo "No reminder round has succeeded for $age minutes."
  fi

  used=$(df --output=pcent / | tail -1 | tr -dc 0-9)
  [ "${used:-100}" -lt "$disk_percent" ] || echo "The disk is ${used:-?}% full."

  if [ -n "${BACKUP_DIR:-}" ]; then
    newest=$(find "$BACKUP_DIR" -mindepth 2 -maxdepth 2 -path '*/20*Z/SHA256SUMS' -mmin "-$((backup_hours * 60))" 2>/dev/null | head -1)
    [ -n "$newest" ] || echo "No backup has finished in the last $backup_hours hours."
  fi

  if [ -n "${WATCH_URL:-}" ]; then
    if ! curl -fsS -m 20 -o /dev/null "$WATCH_URL" 2>/dev/null; then
      echo "The website does not answer."
    elif [[ $WATCH_URL == https://* ]]; then
      host=${WATCH_URL#https://}
      host=${host%%/*}
      [[ $host == *:* ]] || host=$host:443
      timeout 20 openssl s_client -connect "$host" -servername "${host%:*}" </dev/null 2>/dev/null |
        openssl x509 -noout -checkend "$((cert_days * 86400))" >/dev/null 2>&1 ||
        echo "The certificate of the website ends within $cert_days days."
    fi
  fi
}

# Looked at three times before anybody is woken: a deployment restarts the services.
for try in 1 2 3; do
  problems=$(check)
  [ -z "$problems" ] && break
  [ "$try" = 3 ] || sleep "$retry_seconds"
done

target=$ALERT_PING_URL
[ -z "$problems" ] || target=${ALERT_PING_URL%/}/fail
curl -fsS -m 10 --retry 3 -o /dev/null --data-binary "${problems:-All is well.}" "$target" ||
  echo "Could not reach the alert service." >&2
echo "${problems:-All is well.}"
[ -z "$problems" ]
