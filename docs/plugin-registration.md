# Trusted plugin registration (RC2 candidate)

Plugin modules execute in the API process with its privileges. Capabilities gate cooperative registration APIs; they do not restrict filesystem, network, Prisma access, arbitrary code or imports. Never load unreviewed packages. Sandboxed activation remains unsupported.

- Declare api.routes for routes, api.hooks for request callbacks, and both for a mixed surface. Resource, media, SEO, job and admin UI capabilities are independent. db.read/db.write are declarations, not an isolated database access mechanism.
- Register and onStart are a staging window. Their registrations become visible only after both complete successfully. Do not query the runtime to find your own pending handlers from onStart; use local configuration instead. Context registration functions are closed after success or failure. A startup error discards staged registrations, not external effects.
- IDs must be unique across the manifest (including disabled entries); core is reserved. Repeated or overlapping activation is rejected. Remove the active plugin before reapplying it. Removing a starting plugin is rejected.
- Resource hook replace retains earlier entries behind a reversible barrier; removing the plugin restores surviving earlier registrations. Trusted replacement still overrides the effective prior resource chain during activation; only approve plugins you trust with that authority. Direct core registrations preserve existing replace behavior.
- Removal only detaches registrations; it does not invoke onShutdown or cancel in-flight callbacks. Restart the API to ensure module state and external resources are cleaned up. Lifecycle teardown, ESM/CJS compatibility, route and job dispatch authorization, external side-effect rollback and policy enforcement remain separate gates.

No SDK package bytes are changed. The API is bundled in the unpublished CLI RC2. This is not a security certification.
