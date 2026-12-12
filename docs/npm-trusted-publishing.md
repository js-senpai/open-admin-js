# npm releases via Trusted Publishing (OIDC)

Both manual release workflows publish checksummed CI artifacts from main only, after explicit approval and successful validation. The publishing jobs use Node 24, npm 11 (OIDC requires npm >=11.5.1), GitHub-hosted runners and job-level `id-token: write`. No long-lived npm publishing secret is used. Do not restore NPM_TOKEN or use npm whoami to test OIDC.

## Set up npm

Ensure you control the `@openadminjs` npm scope and can create and manage its packages. A trusted publisher is configured per existing package, not per GitHub repository or npm scope.

| npm package | GitHub owner | Repository | Workflow filename | Environment |
| --- | --- | --- | --- | --- |
| openadminjs | js-senpai | open-admin-js | publish-cli.yml | leave empty |
| each @openadminjs/* runtime package | js-senpai | open-admin-js | publish-runtime.yml | npm-runtime-release |

In each package's npm Settings > Trusted Publisher, select GitHub Actions and allow **npm publish**. Stage permission alone will not work with these direct-publish workflows. Delete expired configurations before recreating them. Complete a successful OIDC release within 48 hours of creation to validate the trust. Keep release workflows manual and restrict the runtime environment to main.

### One-time bootstrap for new npm package names

OIDC cannot create the first package name without an existing trust configuration. Use the one-time `bootstrap-runtime.yml` workflow instead of building locally.

1. Ensure you own the npm organization/scope `@openadminjs`.
2. Create a short-lived Granular Access Token limited to that scope with **Read and write (stage only)**, without bypass 2FA. Store it in the GitHub environment `npm-runtime-bootstrap` as `NPM_BOOTSTRAP_TOKEN`. Restrict that environment to main; configure reviewers if appropriate.
3. Run **Bootstrap new npm runtime packages (stage only)** on main with approve=true. It reuses CI, verifies all archive checksums, skips already registered names (including placeholders), and stages only missing names. It cannot directly publish with a stage-only token. The staged first version uses the next tag.
4. In npm's Staged Packages tab, review and approve with 2FA in dependency order: resource, core, auth, permissions, plugin-sdk, storage, queue, notifications, mail, payments, nest, admin-client, prisma. Existing placeholders from earlier runs must be reviewed separately; the workflow deliberately does not overwrite them.
5. Revoke the bootstrap token and delete its GitHub secret. Prepare new versions for the next OIDC release (including affected dependent package versions), then configure trusted publishers and run the regular OIDC release within 48 hours.

No local archives are required. The one-time stage-only token is not used in normal OIDC releases. See https://github.blog/changelog/2026-10-02-npm-staged-publishing-now-supports-creating-new-packages/ and https://docs.npmjs.com/staged-publishing/.

For bulk configuration of existing runtime packages, using an interactive npm session:

```sh
for name in resource core auth permissions plugin-sdk storage queue notifications mail payments nest admin-client prisma; do
  npm trust github "@openadminjs/$name" --repo js-senpai/open-admin-js --file publish-runtime.yml --environment npm-runtime-release --allow-publish || break
  sleep 2
done
```

For the existing CLI package (remove an expired configuration first):

```sh
npm trust github openadminjs --repo js-senpai/open-admin-js --file publish-cli.yml --allow-publish
```

See https://docs.npmjs.com/trusted-publishers/ and https://docs.npmjs.com/cli/v11/commands/npm-trust/. Interactive authentication and package ownership are required.

## Release

Check existing versions with `npm view openadminjs versions --json` and equivalent commands for runtime packages. Use new versions for changed content and dependent packages whose packed dependency versions change. Merge the reviewed changes into main. Start publish-runtime.yml with publish=true, packages=all (or a compatible selection), dist_tag=next for prereleases; then publish-cli.yml with publish=true. The CLI selects next for prereleases and latest for stable versions. Runtime release rejects prereleases tagged latest.

If a dependency is missing, register and release it first. If npm returns E404 or ENEEDAUTH, verify package ownership, exact workflow filename, environment and trust status, allowed npm publish action and npm version. Check published versions and provenance before revoking unused legacy npm tokens and deleting NPM_TOKEN from GitHub repository/environment secrets. GitHub reruns of old commits do not pick up new workflow definitions.

## Partial RC recovery

Do not re-run a broad publication just because some versions are missing. Read [verified release status](release-status.md). Preserve original tested bytes and check existing registry integrity before selecting a recovery plan. The operator must confirm per-package trusted publishers and environment approvals; no automatic publication is authorized by a successful read-only audit.

## Release trust owner-review gate (M2-13)

Status: **BLOCKED — owner evidence not collected and dependency audit not clean.** This is a read-only review procedure, not approval or instructions to dispatch a release now. Do not create or replace trusted publishers yet: a new connection has a two-day first-publish validation window.

### Repository review at candidate 831f954

| Control | Checked-in state | External evidence required |
| --- | --- | --- |
| CLI direct publish | Manual main-only; job OIDC; no environment | Existing npm binding for publish-cli.yml with empty environment; main branch protection |
| Runtime direct publish | Manual main-only; job OIDC; npm-runtime-release | All existing package bindings and actual GitHub environment protection |
| New runtime names | Manual main-only; npm-runtime-bootstrap; stage-only token expected | Scope, expiry, stage-only token permissions and 2FA approval |
| All three workflows | Shared non-canceling concurrency and mandatory release validation | Clean workspace, installed candidate and generated scaffold audits |

The CLI intentionally has no environment in the current npm trust tuple. Adding an environment to the workflow alone would not add verified protection and may break the existing binding. Treat migration to a protected CLI environment as a coordinated owner-approved change: configure the GitHub environment, update the workflow and recreate the matching npm connection only after the security gates are clean. Do not alter existing runtime or bootstrap bindings as a side effect.

### Read-only owner checklist

1. In [GitHub environments](https://github.com/js-senpai/open-admin-js/settings/environments), inspect both existing runtime environments. Confirm main-only deployment branches, appropriate reviewers and no unnecessary bypass; enable prevention of self-review when independent reviewers are available. A job's environment name alone does not prove any protection rule is configured.
2. Inspect [repository rules](https://github.com/js-senpai/open-admin-js/settings/rules) and [Actions secrets](https://github.com/js-senpai/open-admin-js/settings/secrets/actions). Verify main requires review and appropriate checks; identify obsolete publishing secrets by name only. Do not copy values into issues, PRs, logs or agent conversations.
3. In an authenticated owner session, use npm's package settings or the following read-only commands. Inspect all returned connections, not just the expected one; report missing packages, expired or unexpected connections, wrong repository/workflow/environment and excessive privileges.

```sh
npm trust list openadminjs --json
for name in resource core auth permissions plugin-sdk storage queue notifications mail payments nest admin-client prisma; do
  npm trust list "@openadminjs/$name" --json || printf 'Review required: %s\n' "$name"
done
```

4. For the current direct publish workflows, confirm the expected connection permits direct publishing; no separate dist-tag management permission is required by these workflows. npm currently includes staging permission on newly created trusted publisher connections. Do not assume a stage-only connection can direct-publish.
5. Verify the bootstrap token is limited to the intended scope and stage-only operation, has a short expiry and cannot bypass 2FA. Keep it in the bootstrap environment only, not repository-wide or in the normal publish jobs. After completed bootstrap approval, revoke it and remove its secret. Do not expose or test the token by logging it.
6. Confirm the actual release runner versions: Node >=22.14.0 and npm >=11.5.1 for OIDC; npm >=11.15.0 for staged publishing. The workflows select Node 24 but do not enforce the npm version with an explicit minimum-version gate yet.
7. After a separately authorized successful OIDC release, verify registry version, integrity, expected dist-tag and provenance; then restrict traditional token publishing access and revoke obsolete automation tokens. Never publish solely to test this checklist.

Record a dated PASS/FAIL/UNKNOWN for each control and each package, with redacted evidence references and the reviewed commit SHA. Unknown or mismatched settings keep release acceptance open. Do not store credentials, raw session data or reviewer personal details in this repository.

References: [npm trusted publishers](https://docs.npmjs.com/trusted-publishers/), [npm trust list](https://docs.npmjs.com/cli/v11/commands/npm-trust/), [npm staged publishing](https://docs.npmjs.com/staged-publishing/), [GitHub environment protection](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

AC-15 candidate 831f954: [CI 46265940759](https://github.com/js-senpai/open-admin-js/actions/runs/46265940759), [agent checks 46265940781](https://github.com/js-senpai/open-admin-js/actions/runs/46265940781) and [diagnostics 46265940855](https://github.com/js-senpai/open-admin-js/actions/runs/46265940855) succeeded; [engineering baseline 46265940806](https://github.com/js-senpai/open-admin-js/actions/runs/46265940806) failed. Ordinary PR CI does not execute the release-only registry audits. Owner settings, live release validation and publication are unverified. No release or environment changes were made.
