-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "tds_paise" BIGINT NOT NULL DEFAULT 0;

-- Added by hand.
ALTER TABLE "Payment" ADD CONSTRAINT payment_tds_not_negative CHECK ("tds_paise" >= 0);
