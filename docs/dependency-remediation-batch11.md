# Dependency remediation batch 11 — development tool updates

Source run 48977884359, job 150643479690, head 8142466. Strict peer resolution, frozen installation, Nest API build, Storybook build, tsx smoke and core 2/2, CLI 106/106, admin 155/155 tests passed (263 total). Registry engine metadata for direct candidate targets supports Node 20/22/24. Exact two-file patch reconstructed; every old hunk context and resulting blob prefix verified. Lock blob 059720ac2504ff6ae74bd9c8b32382ecd2542976. Runner SHA256 6ae3f3c1a9995af358c1c216766c3fe20f488bb47a85d97729756afdac4328c9 (not independently recomputed). Scoped esbuild 0.28.1, Storybook webpack-dev-middleware 7.4.6, Nest CLI glob 14.0.6 and its minimatch 11.0.8 applied. Previous full draft workspace CI and Agent checks succeeded.

| Scope | Prior | Candidate |
| --- | --- | --- |
| Production | 2 high | 2 high |
| Development | 1 high / 9 moderate / 2 low (12) | 0 high / 4 moderate / 3 low (7) |

No critical findings; low count increased by one. Do not claim clean audit or all esbuild findings eliminated: old esbuild 0.27.7 remains in Storybook and API tsx. Candidate remaining packages css-what, elliptic, esbuild, glob, minimatch. Exact remaining advisory ranges need a fresh audit. GraphQL utils Node engine blocker persists.

## Next candidate: replace Storybook's webpack-specific development graph
The lock shows @storybook/nextjs -> node-polyfill-webpack-plugin -> crypto-browserify -> browserify-sign/create-ecdh -> elliptic. Both current registry parent releases still require elliptic ^6.6.1; audit has no patched elliptic. Other legacy chains: Storybook docgen -> flat-cache 3 -> rimraf 3 -> glob 7; html-webpack-plugin -> pretty-error -> renderkid -> css-select 4 -> css-what 6.2.2. Rather than force incompatible crypto/glob/css parser majors, test Storybook's same-version Next.js Vite framework in a disposable runner. Migrate the three existing framework imports and keep stories, addons, theme and CSS intact; explicitly pin current Vite 6.4.6. Scope esbuild to the two actual parent names. Inspect registry peer and engine metadata, strict resolution, both audits including exact candidate advisory details, API build, admin typecheck and Storybook static build with both Logo stories present, tsx smoke, core/CLI/admin tests. This framework change is a candidate only; do not apply if compatibility or supported runtime fails. Browser rendering and full matrix not established. No release, automatic commit, advisory suppression or main merge.
