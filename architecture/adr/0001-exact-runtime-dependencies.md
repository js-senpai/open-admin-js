# ADR 0001 — Exact internal runtime versions

Status: proposed; documents existing candidate behavior.

Context: independently packed libraries use workspace references in source, rewritten to exact internal package versions during packing. Consumers must not resolve local file/workspace references from public registry artifacts.

Decision: keep exact internal versions for now; validate dependency-first publication, archive checksums, provenance and installed consumer contracts. When changing a runtime contract, inspect the reverse dependency graph, bump affected package versions as appropriate and test the compatible set. Do not republish immutable version bytes or promote a prerelease to latest.

Alternatives: broad semver ranges improve independent adoption but require compatibility evidence and tested version matrices; lockstep versions simplify support but remove independent release benefits.

Consequences: dependent packages may need coordinated bumps; graph and tested package manifests are evidence, not proof of every combination. Rollback via prior verified compatible versions and lockfile, never deleting registry history. Revisit ranges once compatibility and deprecation tooling are mature. Owner approval pending.
