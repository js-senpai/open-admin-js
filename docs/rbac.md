# Default RBAC matrix

The source of truth is apps/api/src/access/catalog.ts and public-catalog.ts. The seed materializes inheritance using @openadminjs/permissions and keeps realms separate. This is the default blueprint, not a description of every customized database.

| Capability | viewer (admin) | editor (admin) | admin (admin) | guest (public) | member (public) |
|---|---|---|---|---|---|
| Read posts/categories | yes | yes | yes | no | no |
| Create/update/delete/publish posts and categories | no | yes | yes | no | no |
| Read/upload/delete files | no | yes | yes | no | no |
| Read users, audit logs | no | yes | yes | no | no |
| Settings read/update (non-reserved) | no | yes | yes | no | no |
| Personal API keys read/create/revoke/delete | no | own | all (wildcard bypass) | no | no |
| Notifications read | own | own | all | no | no |
| Notifications create/update/delete | no | scoped | yes | no | no |
| Jobs read | yes | yes | yes | no | no |
| Jobs dispatch | no | yes | yes | no | no |
| AI chat (if enabled) | no | yes | yes | no | no |
| AI config read | no | no | yes | no | no |
| AI config write / plugin installation via HTTP | no | no | no | no | no |
| Refund orders (Stripe test mode only) | no | no | yes | no | no |
| Roles/system logs read | no | no | yes | no | no |
| Public session/account read/update | no | no | no | no | own |
| Checkout/read own orders | no | no | no | no | own |

Admin wildcard applies to its realm only. An account may separately hold a public role, but must authenticate in that realm. A token issued for another realm is rejected with AUTH_REALM_MISMATCH. Resource record scopes and field policies remain enforced even when a role has resource-level permission. Deployment-operator-only actions are not unlocked by wildcard. CI uses real seeded roles and checks both directions of realm isolation. Do not assign admin permissions to public roles.

## Exact permission and personal API key policy

The HTTP permission guard checks the exact slug or the literal realm-local wildcard. A custom action (for example, jobs.export) does not imply jobs.read or jobs.dispatch. The internal CASL helper preserves namespaced action names, ignores non-star manage/all aliases and is not an authorization fallback. Existing explicit role requirements remain mandatory.

Personal API keys are read-only. Only the five opted-in HTTP GET admin resource handlers (metadata, global search, list, record and file download) accept them; overview, mutation, public, GraphQL and other handlers are not opted in. Routing authorization uses handler metadata plus explicit admin realm, not a path-prefix match. JWT behavior is unchanged.

Creation and use share a registry-derived list of explicit read scopes, excluding api-tokens, settings, audit logs, users, job logs and webhook logs, including aliases sharing their read permission. A key's stored scopes are intersected with current admin-realm permissions at each request; the wildcard itself, write permissions, stale/unknown scopes and ownership-bypass slugs are never transferred. A revoked key, inactive user or loss of all eligible live grants invalidates the key. Resource ownership and field projection are still enforced by the resource service. An eligible key issued to an administrator does not inherit the administrator's wildcard.

Custom deployments that relied on CASL widening or personal token access to non-opted-in handlers must grant the actual action explicitly or use a separately authorized JWT route. Existing token rows are not rewritten; ineligible stored scopes become ineffective. Full arbitrary nested JSON authorization, concurrent ownership changes, and a complete installed endpoint matrix remain separate acceptance gates.
