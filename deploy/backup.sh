#!/usr/bin/env bash
# Encrypted backup of the database and the uploaded files. Run on the server, from cron:
#   15 2 * * * BACKUP_GPG_RECIPIENT=ops@example.com /home/ubuntu/medicare-ai/backup.sh /var/backups/medicare
#
# Needs only the PUBLIC key on the server. Keep the private key somewhere else: without it a backup
# cannot be read, by a thief or by you. Copy the result to another machine; a backup that lives
# only on this server is lost with it.
set -euo pipefail
umask 077

out=${1:?usage: backup.sh <directory>}
: "${BACKUP_GPG_RECIPIENT:?set BACKUP_GPG_RECIPIENT: health data is never written unencrypted}"
keep_days=${BACKUP_KEEP_DAYS:-30}
cd "$(dirname "$0")"

prefix=$(sudo docker inspect --format '{{.Config.Image}}' "$(sudo docker ps -q --filter label=com.docker.compose.service=backend | head -1)" | sed 's|/medicare-ai-backend.*||')
compose=(sudo env IMAGE_PREFIX="$prefix" docker compose -f docker-compose.prod.yml)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$out"
work=$out/.partial-$stamp
mkdir "$work"
trap 'rm -rf "$work"' EXIT
seal() { gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$1"; }

# The database first: a file added in between is then only an extra file, never a missing one.
"${compose[@]}" exec -T postgres pg_dump -U medicare -Fc medicare | seal "$work/database.dump.gpg"
"${compose[@]}" exec -T backend tar -C /data --exclude=files/exports -cz files | seal "$work/files.tar.gz.gpg"
(cd "$work" && sha256sum ./*.gpg > SHA256SUMS)

mv "$work" "$out/$stamp" # appears under its final name only when complete
trap - EXIT
find "$out" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime "+$keep_days" -exec rm -rf {} +
echo "Backup written to $out/$stamp"
