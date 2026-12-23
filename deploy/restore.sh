#!/usr/bin/env bash
# Restore a backup made by backup.sh. Replaces the database and adds the uploaded files back.
#   restore.sh /var/backups/medicare/20260101T021500Z --yes-replace-everything
# The private GPG key must be available to gpg for this run; remove it from the server afterwards.
set -euo pipefail

src=${1:?usage: restore.sh <backup directory> --yes-replace-everything}
[ "${2:-}" = "--yes-replace-everything" ] || { echo "This replaces the live database. Add --yes-replace-everything to go on."; exit 1; }
src=$(cd "$src" && pwd)
cd "$(dirname "$0")"
(cd "$src" && sha256sum --check SHA256SUMS)
# Prove that both files can be read before anything is stopped or replaced.
gpg --batch --quiet --decrypt "$src/files.tar.gz.gpg" | tar -tz > /dev/null
gpg --batch --quiet --decrypt "$src/database.dump.gpg" > /dev/null

prefix=$(sudo docker inspect --format '{{.Config.Image}}' "$(sudo docker ps -q --filter label=com.docker.compose.service=backend | head -1)" | sed 's|/medicare-ai-backend.*||')
compose=(sudo env IMAGE_PREFIX="$prefix" docker compose -f docker-compose.prod.yml)

"${compose[@]}" stop frontend worker
gpg --batch --quiet --decrypt "$src/files.tar.gz.gpg" | "${compose[@]}" exec -T backend tar -C /data -xz
"${compose[@]}" stop backend
# One transaction: if anything fails, the current database stays as it was.
gpg --batch --quiet --decrypt "$src/database.dump.gpg" |
  "${compose[@]}" exec -T postgres pg_restore -U medicare -d medicare --clean --if-exists --no-owner --single-transaction
"${compose[@]}" up -d --no-build # runs newer migrations first, if the backup is older than the code
echo "Restored $src. Sign in and open a record to confirm."
