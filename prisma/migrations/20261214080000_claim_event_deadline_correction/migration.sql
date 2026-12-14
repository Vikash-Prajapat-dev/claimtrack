-- AlterTable
ALTER TABLE "ClaimEvent" ADD COLUMN     "corrects_id" TEXT,
ADD COLUMN     "deadline_minutes" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "ClaimEvent_corrects_id_key" ON "ClaimEvent"("corrects_id");

-- AddForeignKey
ALTER TABLE "ClaimEvent" ADD CONSTRAINT "ClaimEvent_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "ClaimEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Added by hand.
ALTER TABLE "ClaimEvent" ADD CONSTRAINT claim_event_minutes_positive
  CHECK ("deadline_minutes" IS NULL OR "deadline_minutes" > 0);
