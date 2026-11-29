# PostgreSQL deployment candidate

The provided Docker Compose stack runs PostgreSQL, a one-shot reviewed migration, private NestJS API and Next.js admin. It is a reference configuration, not a certified production deployment. Do not deploy without CI and staging acceptance.

1. Install Docker Engine and Compose. Use a checkout or generated project with a lockfile.
2. Copy .env.production.example to .env (ignored by git); set unique random database and JWT secrets. URL-encode the DB password in DATABASE_URL. Set ADMIN_ORIGIN to the public HTTPS origin.
3. Review all pending migrations and take backups. Run docker compose build, then docker compose up -d.
4. Seed permissions and bootstrap the administrator explicitly: docker compose run --rm -e SUPERADMIN_EMAIL -e SUPERADMIN_PASSWORD api pnpm db:seed (set both values in your shell via a secure secret manager). Remove the bootstrap credentials afterward.
5. Terminate HTTPS at a reverse proxy forwarding to 127.0.0.1:3000, preserving the external origin. Do not expose the API or database. Use a separate vetted route for provider webhooks if enabled in a future release.
6. Inspect docker compose ps and docker compose logs api admin. The API health endpoints are /health/live and /health/ready.

## Recovery — PostgreSQL and local private storage

Use a maintenance window. Block traffic, stop API/admin, workers, scheduled jobs, migrations, direct DB writers and trusted plugins that can mutate storage. Confirm in-flight writes have finished and external integrations are disabled. Keep PostgreSQL running. Do not restart writers until all capture commands and verification succeed; if capture fails, discard the incomplete bundle privately and follow the operator's recovery procedure.

In a trusted Linux checkout at the deployed revision, use a fresh private directory outside the source tree. The checked-in Compose service names and default database/user are shown; verify the actual target first. Do not copy a running database volume or use tar extraction on untrusted input.

```sh
set -eu
umask 077
bundle=$(mktemp -d)
mkdir "$bundle/storage"
docker compose stop admin api
docker compose exec -T db pg_dump -U openadmin -d openadmin -Fc > "$bundle/database.dump"
docker compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U openadmin -d openadmin \
  -c 'COPY (SELECT path, size FROM "FileAsset" ORDER BY path COLLATE "C") TO STDOUT' > "$bundle/files.tsv"
# Copy from the stopped API container, not exec into it.
docker compose cp api:/app/storage/. "$bundle/storage/"
node scripts/ai/backup-bundle.mjs seal "$bundle"
node scripts/ai/backup-bundle.mjs verify "$bundle"
```

The local storage root contains flat 48-hex filenames; logical DB paths have the uploads/ prefix. The verifier requires exact one-to-one correspondence, canonical inventory entries, matching sizes, regular independent files and SHA-256 for the dump, inventory and every object. Unexpected/legacy keys and orphan objects fail closed: investigate; do not delete them automatically. Limits: 100,000 objects, 10 MiB per object, 16 MiB inventory, 32 MiB manifest and 1 TiB dump, streamed. The PostgreSQL header check does not validate the full dump. The tool does not connect to a database, extract archives or authenticate the manifest. It assumes a private quiescent directory and trusted parents, not a hostile concurrent filesystem. Use Linux; do not weaken checks for other hosts.

Ensure all local files and directories are private. Encrypt and authenticate the entire bundle off-host with separately managed keys; store a protected manifest digest independently. Record capture time, deployed revision, migration history, PostgreSQL version, storage backend, retention and recovery objectives in a separate protected operations record. Back up required application secrets, database roles/grants and external configuration separately under least privilege; never add them to the bundle or source control. Do not upload real backup artifacts to CI. Test decryptability and retention periodically.

### Isolated restore rehearsal

1. Verify the trusted decrypted bundle before any restore. Use a separate staging stack, network, credentials, database and empty storage root. Block production access, email, payment, AI and queue side effects. PostgreSQL dumps may contain executable SQL; never restore untrusted dumps.
2. On the isolated database, inspect the dump with pg_restore --list, then use pg_restore --exit-on-error --no-owner --no-privileges into an empty staging database of the compatible PostgreSQL version. Do not use --clean, --create, or production connection strings. Recreate least-privilege roles/grants explicitly. Restore files only into the empty isolated private storage root with service-owned permissions; do not overwrite existing data.
3. Re-export the FileAsset inventory using the same COPY query. Assemble a separate verification directory containing the restored inventory and a copy of restored storage plus the original verified dump and manifest; run the verify command on that directory. Check migration history and critical records, then exercise login, realm/role permissions, denied and authorized file downloads, health checks and application-specific consistency. Review external provider/queue state separately; a DB restore does not roll back external side effects.
4. Record measured RPO/RTO, integrity result and unresolved gaps; obtain explicit owner approval before any production switchover. A checksum pass alone is not successful recovery.

The existing PostgreSQL CI checks include a disposable synthetic dump/restore fixture and restored storage inventory check. It does not restore the complete migrated production schema, verify production permissions, or cover MySQL, SQLite, external storage or Redis recovery. The provider-specific and full application restore acceptance remains open. No automatic production restore is provided.

Redis, external AI, OIDC and Stripe test mode remain optional and are not enabled in this stack. MySQL and SQLite require separate provider-specific deployment and migration review.
