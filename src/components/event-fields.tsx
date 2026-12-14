"use client";

// The amount and reason boxes depend on which kind of entry is chosen.
import type { ReasonKind } from "@prisma/client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { needsAmount, reasonKindFor } from "@/lib/validation";

interface EventFieldsProps {
  kinds: readonly string[];
  reasons: { kind: ReasonKind; code: string; label: string }[];
  noteRequired?: boolean;
}

export function EventFields({ kinds, reasons, noteRequired }: EventFieldsProps) {
  const t = useTranslations();
  const [chosen, setChosen] = useState(kinds[0]!);
  const kind = kinds.includes(chosen) ? chosen : kinds[0]!;
  const reasonKind = reasonKindFor(kind);

  return (
    <>
      <Field label={t("fields.event")}>
        <Select name="kind" value={kind} onChange={(e) => setChosen(e.target.value)}>
          {kinds.map((option) => (
            <option key={option} value={option}>
              {t(`events.${option}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("fields.at")} hint={t("claim.atHint")}>
        <Input name="at" type="datetime-local" />
      </Field>
      {needsAmount(kind) && (
        <Field label={t("fields.amountPaise")} hint={kind === "ENHANCEMENT_REQUESTED" ? t("claim.enhancementHint") : undefined}>
          <Input name="amountPaise" inputMode="decimal" required />
        </Field>
      )}
      {reasonKind && (
        <Field label={t("fields.reasonCode")}>
          <Select key={reasonKind} name="reasonCode" required>
            {reasons
              .filter((reason) => reason.kind === reasonKind)
              .map((reason) => (
                <option key={reason.code} value={reason.code}>
                  {reason.label}
                </option>
              ))}
          </Select>
        </Field>
      )}
      <Field label={t("fields.note")} hint={t("claim.noteHint")}>
        <Textarea name="note" rows={2} maxLength={500} required={noteRequired} />
      </Field>
    </>
  );
}
