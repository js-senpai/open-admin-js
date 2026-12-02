-- Add private terminal reconciliation and in-place retention state.
ALTER TABLE "OutboxEvent"
    ADD COLUMN "archivedAt" TIMESTAMP(3),
    ADD COLUMN "referenceDigest" TEXT,
    ADD COLUMN "resolutionDigest" TEXT,
    ADD COLUMN "resolvedAt" TIMESTAMP(3);

CREATE INDEX "OutboxEvent_status_archivedAt_updatedAt_id_idx" ON "OutboxEvent"("status", "archivedAt", "updatedAt", "id");
