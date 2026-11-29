# Evidence

Initial registry snapshot: 11 matches, three missing RCs (resource/core/auth), run 46215993029. Recovery specification and synthetic tests committed before implementation; local execution NOT RUN. Read-only preflight CI pending. Registry smoke must remain blocked until all exact candidate versions and next tags match. No authorization to publish or change tags. Historical provenance and artifact retention require owner review.

Run 46228609800 at 36092f6, registry job 141239143090: 12 tests passed, zero failures; read-only preflight status blocked-missing, dependency-first order auth, resource, core; no tag review. Registry smoke correctly not executed because exact dependencies are absent. Full registry scaffold acceptance, operator publication approval and final head CI remain open.

Added independent published-CLI scaffold acceptance for pnpm/npm/yarn even while runtime installation remains blocked, plus nested lock verification. Synthetic contract tests cover local pins, overrides, aliases and copied source paths. New CI pending; generation-only must not be described as installed-project acceptance.
