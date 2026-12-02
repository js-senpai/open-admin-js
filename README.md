# OpenAdminJS

OpenAdminJS is an open-source, resource-driven admin platform for the Node.js ecosystem, built with **Nest.js 11**, **Prisma 6**, **PostgreSQL / MySQL / SQLite**, **Next.js 15**, **React 19**, and TailwindCSS.

![OpenAdminJS Open Core mark](site/assets/brand/favicon.svg)

> **V2 development candidate:** do not deploy or publish until the [migration notes and release gates](docs/v2-migration.md) have been reviewed and CI has passed. The CLI prerelease is available via `next`, but the runtime RC set is incomplete. See [verified release status](docs/release-status.md) before choosing an installation channel.

## Requirements

| Tool | Version |
| --- | --- |
| Node.js | **20 or newer** |
| Package manager | **pnpm 9+** (reference profile) |
| Database | **PostgreSQL 14+**, **MySQL 8+**, or **SQLite 3** (local file) |
| Redis | optional, only for background queues |

The CLI checks for a supported Node.js version and for pnpm before it writes any
files. If pnpm is missing it prints exact installation instructions and exits
without creating a partial project.

Install pnpm with either:

```bash
corepack enable && corepack prepare pnpm@latest --activate
# or
npm install -g pnpm
```

## Supported package managers & databases

The reference workspace uses pnpm. The CLI also exposes npm and yarn profiles; their compatibility requires separate validation.

- **PostgreSQL:** reference database with reviewed migration history.
- **MySQL / SQLite:** development scaffolds use native JSON (scalar lists become JSON arrays). The initial setup uses non-destructive schema push. Do not use PostgreSQL migrations on another provider.
- Database support in the V2 candidate is subject to the installed-package CI matrix.

## Contributor quick start (repository checkout)

The repository's canonical schema and migration history use PostgreSQL. Start a local database without editing Prisma files:

```bash
docker compose -f compose.dev.yaml up -d --wait
pnpm install --frozen-lockfile
export DATABASE_URL=postgresql://openadminjs:local-development-only@localhost:5432/openadminjs
export JWT_SECRET="$(node -e 'console.log(require("node:crypto").randomBytes(48).toString("hex"))')"
export ADMIN_ORIGIN=http://localhost:3000
export SUPERADMIN_EMAIL=admin@localhost.dev
read -rs SUPERADMIN_PASSWORD; export SUPERADMIN_PASSWORD
pnpm db:init
pnpm db:seed
pnpm dev
```

The Compose credentials are local-only, bound to loopback; never use them in production. For SQLite without Docker, build the CLI (`pnpm --filter openadminjs build`) and create a disposable SQLite scaffold outside this workspace with the built CLI. See [development guide](docs/development.md) and [RBAC matrix](docs/rbac.md).

## Quick start (for package users)

Full documentation: [https://js-senpai.github.io/open-admin-js/docs.html](https://js-senpai.github.io/open-admin-js/docs.html)

### 1. Create a new project

```bash
npx openadminjs create my-app
cd my-app
```

`npx` runs the **`openadminjs` CLI scaffold generator** (not a runtime library) and
scaffolds a **pnpm** monorepo backed by **PostgreSQL**, **MySQL**, or **SQLite**. The CLI fills
`DATABASE_URL` for you and generates cryptographically strong JWT secrets
automatically.

> **MySQL / SQLite note:** the shipped PostgreSQL baseline migration is not reused.
> Run `pnpm db:init` after install, then `pnpm db:seed`. MySQL/SQLite start with a safe development schema push; create and review provider-specific migration history before production.

### 2. Configure environment

The scaffold wizard asks for database access and writes ready-to-use values into
`apps/api/.env` (including `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` for
non-interactive seed). **JWT secrets are generated for you with `crypto.randomBytes`
— they are never predictable placeholders.** `ADMIN_ORIGIN` and `API_PORT` are
prefilled with defaults (`http://localhost:3000` and `4000`).

### Secret management (important)

- **Real secrets live only in `apps/api/.env`.**
- Every new project gets a root **`.gitignore`** (written *before* `git init`) that
  excludes all `.env` files, so a plain `git add .` can never stage secrets.
- A tracked **`.env.example`** with placeholder values documents the required keys.
- The CLI never prints secret values to stdout/stderr.
- Rotate all secrets before deploying to production.

Typical `apps/api/.env` keys (after create, edit as needed):

**PostgreSQL**

```env
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/openadminjs?schema=public
```

**MySQL**

```env
DATABASE_URL=mysql://USER:PASSWORD@localhost:3306/openadminjs
```

**SQLite** (local file — no server required)

```env
DATABASE_URL=file:./dev.db
```

**All providers** (other keys are the same):

```env
REDIS_URL=redis://localhost:6379
JWT_SECRET=replace-with-a-long-random-string-at-least-32-chars
JWT_REFRESH_SECRET=another-long-random-string
ADMIN_ORIGIN=http://localhost:3000
API_PORT=4000
SUPERADMIN_EMAIL=admin@localhost.dev
SUPERADMIN_PASSWORD=your-secure-password
```

Optional (elsewhere / advanced):

```env
OPENADMIN_PLUGIN_PNPM_INSTALL=0
```

### 3. Migrate, seed and run

```bash
pnpm install
pnpm db:init           # non-interactive provider-aware initialization
pnpm db:seed           # seed roles + superadmin
pnpm dev               # start API + admin
```

You can also drive the database through the CLI (uses the project's package manager):

```bash
openadminjs db migrate dev       # development migration
openadminjs db migrate deploy    # production migration
openadminjs db seed
openadminjs db studio
openadminjs db reset --yes       # DESTRUCTIVE, requires --yes
openadminjs db migrate --dry-run # print the command without running it
```

To start everything after install:

```bash
pnpm dev
```

Typical URLs:

| App         | URL                            |
| ----------- | ------------------------------ |
| Admin       | http://localhost:3000          |
| API         | http://localhost:4000          |
| API Swagger | http://localhost:4000/api/docs |
| Web (demo)  | http://localhost:3001          |

### 4. Sign in

After project creation, migrations and seed are run automatically. Use the superadmin credentials you entered in the scaffold wizard:

- **Email:** your `Superadmin email`
- **Password:** your `Superadmin password`

## Health & security checks

```bash
openadminjs doctor                 # verify the project is ready to run
openadminjs doctor --json          # machine-readable output
openadminjs security check         # audit secrets & config
openadminjs security check --json
```

`doctor` checks Node.js version, pnpm availability, installed dependencies,
Prisma schema + client, migration/provider consistency, required env vars and
scripts, `.gitignore` presence, whether `.env` is tracked by Git, weak secrets,
and (unless `--skip-network`) database/Redis reachability. Any **failed** check
exits non-zero.

`security check` classifies findings as `info` / `warning` / `critical` and exits
non-zero on any **critical** issue (weak/identical JWT secrets, weak admin
password, `.env` not ignored or tracked by Git, unsafe CORS, hardcoded secrets).
This is a configuration check, not a vulnerability scanner or security certification; the installed-package regression suite covers HTTP authorization boundaries.

## Generators

```bash
openadminjs generate resource BlogPost          # apps/api/src/resources/blog-post.resource.ts
openadminjs generate field blog-post title --type text --required
openadminjs generate plugin com.example.my-plugin
```

Names are validated and normalized (PascalCase for classes, camelCase for
variables, kebab-case for files). Unsafe input (path traversal, shell
metacharacters, reserved names, etc.) is rejected, and existing files are never
overwritten without `--force`.

## Current limitations

- pnpm is the reference tested profile; npm/yarn are available but not fully integration-tested.
- **PostgreSQL** ships reviewed migrations; **MySQL** and **SQLite** use safe development schema push until a reviewed provider-specific migration history is created.
- New SQLite projects use native Prisma JSON. Legacy text JSON is supported only for existing schemas until migrated.
- Redis is optional; queue features require a reachable `REDIS_URL`.

## Production deployment (outline)

```bash
pnpm install --frozen-lockfile
pnpm build
openadminjs db migrate deploy      # apply migrations without dev prompts
NODE_ENV=production pnpm start
```

- Rotate `JWT_SECRET`, `JWT_REFRESH_SECRET`, DB and admin credentials.
- Terminate TLS at a reverse proxy; enable secure cookie flags and `trust proxy`.
- Set `NODE_ENV=production` (disables the GraphQL landing page & dev tooling).
- Never commit `apps/api/.env`; provide secrets via your platform's env manager.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `pnpm: command not found` | `corepack enable && corepack prepare pnpm@latest --activate` |
| Prisma "Environment variable not found: DATABASE_URL" | Ensure `apps/api/.env` exists; the CLI writes it on create |
| `prisma migrate deploy` fails on a fresh DB | Run `pnpm db:migrate` (dev) once, or check the DB is reachable |
| `Can't reach database server` (PostgreSQL/MySQL) | Start the database server and verify host/port in `DATABASE_URL` |
| MySQL/SQLite: no tables after create | Run `pnpm db:init` then `pnpm db:seed` — non-PostgreSQL providers do not ship the PostgreSQL migration history |
| SQLite: `Json` fields look like strings in Prisma Studio | Legacy projects only; use the reviewed schema upgrade planner to migrate to native JSON |
| Peer dependency warnings on install | Ensure `@apollo/server@^5` + `@nestjs/apollo@^13.4` + `@as-integrations/express5` (already pinned) |
| Secrets accidentally committed | Rotate them immediately; `.gitignore` prevents this by default |

## MVP scope

- Resource-driven admin metadata with safe defaults.
- Auth, RBAC contracts, generic CRUD API, audit log and file/settings modules.
- Next.js admin shell with login, dashboard, resource screens and operational pages.
- Generated app `apps/web` for public frontend pages and SEO.
- CLI: `create`, `runtime`, `schema`, `db migrate|seed|studio|reset`, `generate resource|field|plugin`, `doctor`, `security check`.

## Plugin Platform

OpenAdminJS now uses a broad extension model (no legacy compatibility layer). Plugins can register multiple surfaces through `@openadminjs/plugin-sdk`:

- `resource` hooks (CRUD lifecycle)
- `api` hooks/routes
- `media` pipeline (upload transforms)
- `seo` metadata/sitemap contributors
- `jobs` handlers
- `adminUi` extensions (menus/pages/widgets/actions)

Plugins are controlled by manifest capabilities; only trusted in-process code is supported in `apps/api/plugins.manifest.json`.

### Capability matrix

- `resource.hooks` — CRUD lifecycle hooks per resource.
- `api.hooks` / `api.routes` — request lifecycle hooks and custom API endpoints.
- `media.pipeline` — file/image transform pipeline.
- `seo.extend` — metadata + sitemap contributors.
- `jobs.run` — background job handlers.
- `admin.ui.extend` — admin menu/page/widget/action extensions.

Capabilities are not a security sandbox. Install trusted plugins during build/deployment; never run untrusted code in-process.

Generate a starter plugin:

```bash
pnpm exec openadminjs generate plugin com.example.my-plugin
```

### Queue setup

Set `REDIS_URL` in your environment to run queue processing (example: `redis://localhost:6379`).

## Partners

OpenAdminJS is community-powered and stays free thanks to partner support.

Want to become a partner and place your logo in the project materials?  
Email us at `openadminjs@proton.me`.

## Financial support

If you want to support development, hosting and community tooling:

- Open a sponsorship discussion in GitHub issues/discussions.
- Contribute with code, examples or QA.
- Contact maintainers for direct support options: `openadminjs@proton.me`.
- Crypto wallets:
  - BTC (SegWit): `bc1qpcc4hd7w82jjvsdhvx6hgu2kfuz8jgfuvxurd7`
  - ETH / USDC (ERC-20): `0xe5ac19c6f1f5070a7c713973fd25ee02eaf9eb48`
  - USDT (TRC-20): `TWyzMehesWqJS7qs5LYL4QGmgTpohNy3gf`

### Open Core V2 development candidate

The current development branch includes the redesigned admin and additional security, storage, optional integrations and deployment changes. Read [V2 migration notes](docs/v2-migration.md) and the [PostgreSQL deployment guide](docs/deployment.md) before testing. The CLI prerelease is published separately from the stable channel; the runtime RC set is incomplete. Stripe integration is test-mode only; OIDC is opt-in and requires provider acceptance and pre-linked accounts.

### Versioned runtime and modular database schema

See [Runtime packages and modular Prisma](docs/runtime-and-schema.md). Runtime release candidates can be packed and installed independently; existing projects can plan a source-to-package conversion and a provider-aware database upgrade without dropping custom models. The registry release remains gated by acceptance.
