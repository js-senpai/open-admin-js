# Supply-chain security — workflow slice

Every external action is pinned to a full commit SHA in the upstream repository, retaining the existing major release line. Local reusable workflows refer to files in the same commit. Checkout credentials are explicitly not persisted. Dependabot remains enabled; review upstream source and update the SHA, not just the comment. All three npm release workflows share a non-canceling concurrency group. Manual approval, main-only checks, OIDC provenance and stage-only bootstrap remain unchanged.

## Upstream references resolved on 2026-11-29

| Action | Commit |
| --- | --- |
| actions/checkout@v4 | `11d5960a326750d5838078e36cf38b85af677262` |
| actions/checkout@v6 | `d23441a48e516b6c34aea4fa41551a30e30af803` |
| actions/setup-node@v4 | `49933ea5288caeca8642d1e84afbd3f7d6820020` |
| actions/setup-node@v6 | `249970729cb0ef3589644e2896645e5dc5ba9c38` |
| pnpm/action-setup@v4 | `b906affcce14559ad1aafd4ab0e942779e9f58b1` |
| actions/download-artifact@v4 | `d3f86a106a0bac45b974a628896c90dbdf5c8093` |
| actions/upload-artifact@v4 | `ea165f8d65b6e75b540449e92b4886f43607fa02` |
| github/codeql-action/init@v4 | `915412ff23e8b7659517e607487dbeae018f2934` |
| github/codeql-action/analyze@v4 | `915412ff23e8b7659517e607487dbeae018f2934` |

## Evidence and limitations

The engineering coverage job uses the existing frozen-lockfile installation to capture the production dependency inventory and npm advisory response via pnpm. The audit exit status and stderr are retained; nonzero fails the audit step, including registry errors. This inventory is not a standardized SBOM and does not represent each installed consumer artifact. No automatic fixes or package upgrades are applied. The audit is diagnostic, not certification or approval to publish.

Remaining: triage advisories including development dependencies, produce per-artifact standardized SBOMs, review secret history and package archive content, pin container images by digest, review GitHub environments and npm trust manually. The lightweight workflow checker covers existing block-style declarations, not arbitrary YAML syntax or malicious changes to the checker itself. Required review and branch protection still matter. Action major versions and runner OS compatibility are unchanged; action runtime deprecations are a separate tested upgrade.
