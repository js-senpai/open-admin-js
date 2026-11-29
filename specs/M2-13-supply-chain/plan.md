# Plan

Resolve exact upstream commits, author policy regressions, replace mutable references, disable checkout credential persistence, serialize releases and collect audit/inventory evidence in the existing coverage job. Review workflow changes and record remaining gates.

Collect a standardized dependency graph in the existing runtime consumer smoke, without changing the installation. Archive-level file inventories and secret scanning are separate slices.

Runtime archive integrity: author negative fixtures, implement one shared validator and use it before smoke/install, publish and bootstrap stage operations. Execute tests in the existing Linux runtime-packages job; no new runner or registry installation.

Archive members: extend the existing shared preflight without additional dependencies or runners. Verify only the narrow output format of pack-runtime.mjs; reject unknown tar extensions rather than attempting general-purpose extraction. Validate via synthetic negative cases and offline npm pack fixtures, then existing installed runtime smoke.

History scanner: test real disposable Git histories, implement bounded read-only reachable-object inspection, and use the existing full-depth Linux agent-policy job. No automatic history rewrite, secret rotation, network validation or new dependency.


Artifact SBOM: project the existing installed runtime consumer graph per archive and resolve the CLI lockfile in isolation without lifecycle scripts. Bind root identity and SHA-512; document platform and resolution limits.

Archive credentials: share the history scanner's patterns, use bounded raw expanded-byte recognition plus filename checks before install/publish. Keep the runtime parser's narrow structural rules; use GNU tar listing for CLI long paths without extraction, and repeat CLI checksum and scan in the publish job. Reuse existing runners and record negative fixtures and exact-head evidence.

Container digests: resolve official Docker Hub index metadata, add scoped policy regressions, pin the existing CI and root deployment images, and reuse the agent policy job. Keep the same tag lines, database matrix and health checks. Record exact evidence; actual pulls/builds require container-enabled acceptance.
