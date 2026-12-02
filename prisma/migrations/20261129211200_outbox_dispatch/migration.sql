-- Add durable dispatch state without rewriting the producer migration.
ALTER TABLE "OutboxEvent"
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "leaseToken" TEXT,
    ADD COLUMN "leaseUntil" TIMESTAMP(3);

CREATE INDEX "OutboxEvent_status_nextAttemptAt_createdAt_id_idx" ON "OutboxEvent"("status", "nextAttemptAt", "createdAt", "id");
CREATE INDEX "OutboxEvent_status_leaseUntil_id_idx" ON "OutboxEvent"("status", "leaseUntil", "id");
