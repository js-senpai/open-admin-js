# Plan

Resolve exact upstream commits, author policy regressions, replace mutable references, disable checkout credential persistence, serialize releases and collect audit/inventory evidence in the existing coverage job. Review workflow changes and record remaining gates.

Collect a standardized dependency graph in the existing runtime consumer smoke, without changing the installation. Archive-level file inventories and secret scanning are separate slices.

Runtime archive integrity: author negative fixtures, implement one shared validator and use it before smoke/install, publish and bootstrap stage operations. Execute tests in the existing Linux runtime-packages job; no new runner or registry installation.

Archive members: extend the existing shared preflight without additional dependencies or runners. Verify only the narrow output format of pack-runtime.mjs; reject unknown tar extensions rather than attempting general-purpose extraction. Validate via synthetic negative cases and offline npm pack fixtures, then existing installed runtime smoke.

History scanner: test real disposable Git histories, implement bounded read-only reachable-object inspection, and use the existing full-depth Linux agent-policy job. No automatic history rewrite, secret rotation, network validation or new dependency.
