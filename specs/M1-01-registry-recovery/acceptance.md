# Evidence

Initial registry snapshot: 11 matches, three missing RCs (resource/core/auth), run 46215993029. Recovery specification and synthetic tests committed before implementation; local execution NOT RUN. Read-only preflight CI pending. Registry smoke must remain blocked until all exact candidate versions and next tags match. No authorization to publish or change tags. Historical provenance and artifact retention require owner review.

Run 46228609800 at 36092f6, registry job 141239143090: 12 tests passed, zero failures; read-only preflight status blocked-missing, dependency-first order auth, resource, core; no tag review. Registry smoke correctly not executed because exact dependencies are absent. Full registry scaffold acceptance, operator publication approval and final head CI remain open.

Added independent published-CLI scaffold acceptance for pnpm/npm/yarn even while runtime installation remains blocked, plus nested lock verification. Synthetic contract tests cover local pins, overrides, aliases and copied source paths. New CI pending; generation-only must not be described as installed-project acceptance.

Run 46229689580 at 27ca4e8: 14 unit tests passed; verified public CLI installed, but first generation exited nonzero. The runner lacked an explicitly requested PM (source resolvePackageManager requires it even with --no-install); prior quiet diagnostics concealed the precise stderr, so cause is a working hypothesis pending rerun. Added pinned pnpm/Yarn tooling and redacted diagnostics. No complete runtime install attempted.

Run 46229824139 at 3c40798: 14 unit tests passed; pinned PM provisioning fixed generation, and all three registry scaffold generation checks passed. Full registry consumer and DB/browser scaffold acceptance remain blocked. All workflows at this head passed.
