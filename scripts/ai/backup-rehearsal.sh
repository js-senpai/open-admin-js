#!/usr/bin/env bash
# CI-only fixture. Never point this at an operator database or shared service.
set -euo pipefail
umask 077
[[ "$GITHUB_ACTIONS" == true && "$OPENADMIN_BACKUP_REHEARSAL" == 1 ]]
[[ "$POSTGRES_CONTAINER" =~ ^[a-f0-9]{64}$ ]]
[[ "$(docker inspect --format '{{.Config.Image}}' "$POSTGRES_CONTAINER")" == postgres:16@sha256:* ]]
bundle=$(mktemp -d "$RUNNER_TEMP/openadmin-backup.XXXXXXXX")
mkdir "$bundle/storage"
key=$(printf 'a%.0s' {1..48})
printf abc > "$bundle/storage/$key"
pg() { docker exec -i "$POSTGRES_CONTAINER" "$@"; }
pg createdb -U openadminjs backup_fixture_source
pg createdb -U openadminjs backup_fixture_restore
pg psql -X -v ON_ERROR_STOP=1 -U openadminjs -d backup_fixture_source <<'SQL'
CREATE TABLE "FileAsset" (id text PRIMARY KEY, path text NOT NULL, size integer NOT NULL);
INSERT INTO "FileAsset" VALUES ('fixture', 'uploads/' || repeat('a',48), 3);
CREATE TABLE recovery_marker (value text NOT NULL);
INSERT INTO recovery_marker VALUES ('fixture-only');
SQL
inventory() { pg psql -X -q -v ON_ERROR_STOP=1 -U openadminjs -d "$1" -c 'COPY (SELECT path, size FROM "FileAsset" ORDER BY path COLLATE "C") TO STDOUT'; }
pg pg_dump -U openadminjs -d backup_fixture_source -Fc > "$bundle/database.dump"
inventory backup_fixture_source > "$bundle/files.tsv"
node scripts/ai/backup-bundle.mjs seal "$bundle"
node scripts/ai/backup-bundle.mjs verify "$bundle"
pg pg_restore --exit-on-error --no-owner --no-privileges -U openadminjs -d backup_fixture_restore < "$bundle/database.dump"
restored=$(mktemp -d "$RUNNER_TEMP/openadmin-restored.XXXXXXXX")
mkdir "$restored/storage"
cp "$bundle/database.dump" "$bundle/manifest.json" "$restored/"
cp "$bundle/storage/$key" "$restored/storage/"
inventory backup_fixture_restore > "$restored/files.tsv"
node scripts/ai/backup-bundle.mjs verify "$restored"
[[ "$(pg psql -X -At -v ON_ERROR_STOP=1 -U openadminjs -d backup_fixture_restore -c 'SELECT value FROM recovery_marker')" == fixture-only ]]
echo "Disposable PostgreSQL dump/restore and storage inventory verified"
