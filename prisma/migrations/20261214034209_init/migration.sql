-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'DESK', 'BILLING', 'MANAGER');

-- CreateEnum
CREATE TYPE "PayerKind" AS ENUM ('INSURER', 'TPA', 'GOVT_SCHEME');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('DRAFT', 'PRE_AUTH_PENDING', 'QUERY_PENDING', 'PRE_AUTH_APPROVED', 'PRE_AUTH_REJECTED', 'ENHANCEMENT_PENDING', 'FINAL_AUTH_PENDING', 'FINAL_AUTH_APPROVED', 'FINAL_AUTH_REJECTED', 'PAYMENT_RECEIVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ClaimEventKind" AS ENUM ('PRE_AUTH_SENT', 'QUERY_RAISED', 'QUERY_ANSWERED', 'PRE_AUTH_APPROVED', 'PRE_AUTH_REJECTED', 'ENHANCEMENT_REQUESTED', 'FINAL_BILL_SENT', 'FINAL_AUTH_APPROVED', 'FINAL_AUTH_REJECTED', 'PAYMENT_RECEIVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ReasonKind" AS ENUM ('QUERY', 'REJECTION', 'DEDUCTION');

-- CreateTable
CREATE TABLE "Hospital" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "settings" JSONB NOT NULL,

    CONSTRAINT "Hospital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PayerKind" NOT NULL,
    "preauth_minutes" INTEGER NOT NULL DEFAULT 60,
    "finalauth_minutes" INTEGER NOT NULL DEFAULT 180,
    "contact" TEXT,
    "notes" TEXT,

    CONSTRAINT "Payer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "age" INTEGER,
    "sex" TEXT,
    "anonymised" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Claim" (
    "id" TEXT NOT NULL,
    "claim_no" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "payer_id" TEXT NOT NULL,
    "policy_no" TEXT NOT NULL,
    "tpa_ref" TEXT,
    "doctor" TEXT,
    "procedure" TEXT,
    "estimated_paise" BIGINT NOT NULL,
    "approved_paise" BIGINT,
    "admitted_at" TIMESTAMPTZ(3),
    "discharged_at" TIMESTAMPTZ(3),
    "status" "ClaimStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimEvent" (
    "id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "kind" "ClaimEventKind" NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" TEXT NOT NULL,
    "amount_paise" BIGINT,
    "reason_code" TEXT,
    "note" TEXT,

    CONSTRAINT "ClaimEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistItem" (
    "id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "received" BOOLEAN NOT NULL DEFAULT false,
    "file_url" TEXT,

    CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "deductions_paise" BIGINT NOT NULL DEFAULT 0,
    "deduction_reason" TEXT,
    "reference" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReasonCode" (
    "id" TEXT NOT NULL,
    "kind" "ReasonKind" NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "ReasonCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "meta" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Payer_name_key" ON "Payer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_claim_no_key" ON "Claim"("claim_no");

-- CreateIndex
CREATE INDEX "Claim_status_idx" ON "Claim"("status");

-- CreateIndex
CREATE INDEX "Claim_payer_id_idx" ON "Claim"("payer_id");

-- CreateIndex
CREATE INDEX "Claim_patient_id_idx" ON "Claim"("patient_id");

-- CreateIndex
CREATE INDEX "ClaimEvent_claim_id_at_idx" ON "ClaimEvent"("claim_id", "at");

-- CreateIndex
CREATE INDEX "ChecklistItem_claim_id_idx" ON "ChecklistItem"("claim_id");

-- CreateIndex
CREATE INDEX "Payment_claim_id_idx" ON "Payment"("claim_id");

-- CreateIndex
CREATE UNIQUE INDEX "ReasonCode_kind_code_key" ON "ReasonCode"("kind", "code");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entity_id_idx" ON "AuditLog"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "Payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimEvent" ADD CONSTRAINT "ClaimEvent_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "Claim"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimEvent" ADD CONSTRAINT "ClaimEvent_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "Claim"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "Claim"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Added by hand: rules Prisma cannot express.

-- Claim history is permanent. A mistake is corrected by a new event, never by editing one.
CREATE FUNCTION claim_event_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ClaimEvent is append-only: % is not allowed', TG_OP;
END;
$$;

CREATE TRIGGER claim_event_append_only
  BEFORE UPDATE OR DELETE ON "ClaimEvent"
  FOR EACH ROW EXECUTE FUNCTION claim_event_is_append_only();

ALTER TABLE "Payer" ADD CONSTRAINT payer_minutes_positive
  CHECK ("preauth_minutes" > 0 AND "finalauth_minutes" > 0);
ALTER TABLE "Claim" ADD CONSTRAINT claim_amounts_not_negative
  CHECK ("estimated_paise" >= 0 AND ("approved_paise" IS NULL OR "approved_paise" >= 0));
ALTER TABLE "ClaimEvent" ADD CONSTRAINT claim_event_amount_not_negative
  CHECK ("amount_paise" IS NULL OR "amount_paise" >= 0);
ALTER TABLE "Payment" ADD CONSTRAINT payment_amounts_not_negative
  CHECK ("amount_paise" >= 0 AND "deductions_paise" >= 0);
