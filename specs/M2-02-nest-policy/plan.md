# Plan
1. Add regression tests and real DB fixtures before behavior changes.
2. Implement bounded JSON projection, scalar/structured field handling and portable reserved prefix filter.
3. Separate historical registry audit from current source versions, bump only affected runtime and CLI.
4. Run CI, coverage and installed smoke; review compatibility and remaining security items. Roll back via Git revert before publication. No deployment.
