# Plan
1. Define pure plan validation and tests with synthetic fixtures.
2. Read the fresh baseline report and historical runtime manifest; verify expected candidate identities and dependency order.
3. Produce recovery JSON and, only when the complete matching next channel is available, install all exact packages in a temporary consumer using npm registry, verify lock integrity and exercise imports/CLI.
4. Wire into read-only baseline CI; record current observed blocker. Keep the existing manual publication workflow unchanged.
5. Review CI results before M1 acceptance. Revert the change to roll back; no external writes.
