-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "event_id" TEXT;

-- Added by hand: link the payments already there to their history entries.
UPDATE "Payment" p SET "event_id" = e."id"
FROM "ClaimEvent" e
WHERE e."claim_id" = p."claim_id" AND e."kind" = 'PAYMENT_RECEIVED'
  AND e."at" = p."received_at" AND e."amount_paise" = p."amount_paise";

-- CreateIndex
CREATE UNIQUE INDEX "Payment_event_id_key" ON "Payment"("event_id");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "ClaimEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
