# Admin BFF boundary (CLI RC2)

The browser-facing backend proxy uses the HttpOnly access-token cookie, not incoming Authorization, and an explicitly configured internal API base URL. Mutations require the same configured admin origin; routes are limited to admin/jobs and auth/me endpoints. The API still enforces authorization and realms. Set ADMIN_ORIGIN explicitly behind reverse proxies; do not trust arbitrary forwarded hosts.

Limits: path 2048 characters, query 32 KiB of encoded characters, body 15 MiB, body read 15 seconds, upstream fetch and response stream 30 seconds. Content-Length is validated and compared with bytes received; missing length is allowed. Bounds are conservative defaults, not throughput guarantees. A timed-out mutation may have committed upstream; reconcile before retrying. The proxy never automatically retries.

Only JSON media and the exact authenticated file-download route with application/octet-stream attachment are returned. Other media and upstream redirects fail closed. Responses use no-store, nosniff, sandbox CSP and no-referrer; upstream Set-Cookie and arbitrary headers are not forwarded. Plugins that need HTML, SSE or arbitrary binary responses must use a separate appropriately isolated route. Upstream response streams are not buffered; after headers are sent, a timeout terminates the stream rather than generating a new HTTP status.

Auth-specific BFF login/refresh/OIDC, per-user quotas, upstream response size limits and reverse proxy connection limits remain separate. No live external service or deployment tested. Regression tests use synthetic streams and mocked fetch; installed browser smoke verifies cookie and route boundaries.

M2-08 adds bounded authentication proxy requests/responses (login 16 KiB/15s; upstream JSON 64 KiB/30s), safe token checks, generic error responses, no-store/no-referrer and defensive OIDC callback validation. Prior BFF test constructor type fixed. Combined CI pending; no production IdP/SMTP/payment acceptance or publication. See docs/m2-security-review.md.
