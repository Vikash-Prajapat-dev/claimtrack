import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { addClaimEvent, addClaimPayment, saveDischarge, setDocumentReceived, uploadDocument } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { EventFields } from "@/components/event-fields";
import { PaymentFields } from "@/components/payment-fields";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { allowedEvents, effectiveEvents } from "@/lib/claim-state";
import { formatPaise } from "@/lib/money";
import { billingOnly, claimReaders, claimWriters, deskOnly, hasRole } from "@/lib/roles";
import { settle } from "@/lib/settlement";
import { clockState, requestClocks } from "@/lib/sla";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { recordableKinds } from "@/lib/validation";
import { audit } from "@/server/audit";
import { getClaim, standingPayments } from "@/server/claims";
import { AppError } from "@/server/errors";
import { listReasonCodes } from "@/server/reason-codes";
import { requirePage } from "@/server/session";
import { getSettings } from "@/server/settings";

const levelColour = { green: "text-primary", amber: "text-amber-700", red: "text-destructive" };
// Entries typed this long after the event are marked, so late entry is visible.
const LATE_ENTRY_MS = 15 * 60_000;

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage(claimReaders);
  const claim = await getClaim((await params).id).catch((error) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  await audit({ actorUserId: user.id, action: "VIEW", entity: "Claim", entityId: claim.id });
  const [reasons, settings, t, locale] = await Promise.all([listReasonCodes(), getSettings(), getTranslations(), getLocale()]);

  const current = effectiveEvents(claim.events);
  const live = new Set(current.map((event) => event.id));
  const canRecord = (kinds: string[]) => recordableKinds.filter((kind) => kinds.includes(kind));
  const next = canRecord(allowedEvents(claim.events));
  const latest = current.at(-1);
  const correctable = latest && recordableKinds.some((kind) => kind === latest.kind) ? latest : undefined;
  const correctionKinds = correctable ? canRecord(allowedEvents(current.slice(0, -1))) : [];
  const now = new Date();
  const payments = standingPayments(claim.events, claim.payments);
  const settlement = settle(current, payments);
  const deductionReasons = reasons.filter((reason) => reason.kind === "DEDUCTION");
  const canPay = hasRole(user.role, billingOnly);
  const billSent = current.some((event) => event.kind === "FINAL_BILL_SENT");
  const clocks = requestClocks(current, { ...claim.payer, queryStopsClock: settings.queryStopsClock });
  const minutes = (ms: number) => Math.round(Math.abs(ms) / 60_000);
  const reasonLabel = (code: string) => reasons.find((reason) => reason.code === code)?.label ?? code;

  const details = [
    ["payerId", claim.payer.name],
    ["patientName", claim.patient.name],
    ["patientPhone", claim.patient.phone],
    ["age", claim.patient.age],
    ["sex", claim.patient.sex && (t.has(`sex.${claim.patient.sex}`) ? t(`sex.${claim.patient.sex}`) : claim.patient.sex)],
    ["policyNo", claim.policyNo],
    ["tpaRef", claim.tpaRef],
    ["doctor", claim.doctor],
    ["procedure", claim.procedure],
    ["estimatedPaise", formatPaise(claim.estimatedPaise)],
    ["approvedPaise", claim.approvedPaise === null ? null : formatPaise(claim.approvedPaise)],
    ["admittedAt", claim.admittedAt && formatTime(claim.admittedAt, locale)],
    ["dischargedAt", claim.dischargedAt && formatTime(claim.dischargedAt, locale)],
  ] as const;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">{claim.claimNo}</h1>
        <p className="font-semibold text-primary">{t(`status.${claim.status}`)}</p>
      </div>

      {clocks.length > 0 && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="font-semibold">{t("claim.deadlines")}</h2>
            {clocks.map((clock) => {
              const state = clockState(clock, now, settings.amberAtPercent);
              const key = state.paused
                ? "paused"
                : clock.answeredAt
                  ? state.breached ? "answeredLate" : "answeredInTime"
                  : state.breached ? "overdue" : "left";
              return (
                <div key={clock.sentAt.toISOString()} className="text-sm">
                  <p className="font-medium">
                    {t(`stages.${clock.stage}`)} · {t("claim.sentAt", { time: formatTime(clock.sentAt, locale), minutes: clock.minutes })}
                  </p>
                  <p className={cn("font-semibold", levelColour[state.level])}>
                    {t(`clock.${key}`, {
                      used: minutes(state.elapsedMs),
                      remaining: minutes(state.remainingMs),
                      deadline: state.deadline ? formatTime(state.deadline, locale) : "",
                    })}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {settlement && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="font-semibold">{t("payments.summary")}</h2>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              {(["billedPaise", "approvedPaise", "receivedPaise", "deductionsPaise", "tdsPaise", "outstandingPaise", "shortfallPaise"] as const).map(
                (key) => (
                  <div key={key} data-testid={key}>
                    <dt className="text-muted-foreground">{t(`payments.${key}`)}</dt>
                    <dd className={cn("font-semibold", key === "shortfallPaise" && settlement[key] > 0n && "text-destructive")}>
                      {formatPaise(key === "outstandingPaise" && claim.status === "CLOSED" ? 0n : settlement[key])}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </CardContent>
        </Card>
      )}

      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        {details
          .filter(([, value]) => value !== null && value !== undefined && value !== "")
          .map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted-foreground">{t(`fields.${name}`)}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("claim.documents")}</h2>
        <ul className="flex flex-col divide-y">
          {claim.checklist.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-x-3">
                <span className="font-medium">{item.name}</span>
                <span className={cn("text-sm font-semibold", item.received ? "text-primary" : "text-destructive")}>
                  {item.received ? t("claim.received") : t("claim.missing")}
                </span>
                {item.fileUrl && (
                  <a className="text-sm underline" href={`/api/claims/${claim.id}/checklist/${item.id}`} target="_blank">
                    {t("claim.viewFile")}
                  </a>
                )}
              </div>
              {hasRole(user.role, deskOnly) && (
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">{t("claim.update")}</summary>
                  <div className="mt-2 flex flex-col gap-4">
                    <ActionForm
                      action={setDocumentReceived.bind(null, claim.id, item.id, !item.received)}
                      submitLabel={item.received ? t("claim.markMissing") : t("claim.markReceived")}
                    >
                      {null}
                    </ActionForm>
                    <ActionForm action={uploadDocument.bind(null, claim.id, item.id)} submitLabel={t("claim.upload")} resetOnSuccess>
                      <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required aria-label={item.name} className="text-sm" />
                    </ActionForm>
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("claim.history")}</h2>
        {claim.events.length === 0 && <p className="text-muted-foreground">{t("claim.noHistory")}</p>}
        <ol className="flex flex-col divide-y">
          {claim.events.map((event) => (
            <li key={event.id} className={cn("py-3 text-sm", !live.has(event.id) && "text-muted-foreground line-through")}>
              <p className="font-semibold">
                {t(`events.${event.kind}`)}
                {event.amountPaise !== null && ` · ${formatPaise(event.amountPaise)}`}
              </p>
              <p>
                {formatTime(event.at, locale)} · {event.recordedBy.name}
                {event.recordedAt.getTime() - event.at.getTime() > LATE_ENTRY_MS &&
                  ` · ${t("claim.enteredLater", { time: formatTime(event.recordedAt, locale) })}`}
                {event.correctsId && ` · ${t("claim.correction")}`}
              </p>
              {event.reasonCode && <p>{reasonLabel(event.reasonCode)}</p>}
              {claim.payments
                .filter((payment) => payment.eventId === event.id)
                .map((payment) => (
                  <p key={payment.id}>
                    {payment.deductionsPaise > 0n &&
                      `${t("payments.deductionsPaise")}: ${formatPaise(payment.deductionsPaise)} (${reasonLabel(payment.deductionReason ?? "")})`}
                    {payment.tdsPaise > 0n && ` · ${t("payments.tdsPaise")}: ${formatPaise(payment.tdsPaise)}`}
                    {payment.reference && ` · ${payment.reference}`}
                  </p>
                ))}
              {event.note && <p className="text-muted-foreground">{event.note}</p>}
            </li>
          ))}
        </ol>
      </section>

      {canPay && allowedEvents(claim.events).includes("PAYMENT_RECEIVED") && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="font-semibold">{t("payments.record")}</h2>
            <ActionForm
              key={claim.events.length}
              action={addClaimPayment.bind(null, claim.id, null)}
              submitLabel={t("payments.record")}
            >
              <PaymentFields reasons={deductionReasons} />
            </ActionForm>
          </CardContent>
        </Card>
      )}

      {canPay && latest?.kind === "PAYMENT_RECEIVED" && (
        <details key={latest.id} className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">{t("payments.correct")}</summary>
          <p className="my-2 text-sm text-muted-foreground">{t("claim.correctHint")}</p>
          <ActionForm action={addClaimPayment.bind(null, claim.id, latest.id)} submitLabel={t("payments.record")}>
            <PaymentFields reasons={deductionReasons} noteRequired />
          </ActionForm>
        </details>
      )}

      {hasRole(user.role, claimWriters) && billSent && (
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">{t("claim.discharge")}</summary>
          <ActionForm action={saveDischarge.bind(null, claim.id)} submitLabel={t("common.save")} className="mt-3">
            <Field label={t("fields.dischargedAt")} hint={t("claim.atHint")}>
              <Input name="dischargedAt" type="datetime-local" />
            </Field>
          </ActionForm>
        </details>
      )}

      {hasRole(user.role, claimWriters) && next.length > 0 && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="font-semibold">{t("claim.addEntry")}</h2>
            <ActionForm
              // A fresh form after each entry, so nothing typed for the last one carries over.
              key={claim.events.length}
              action={addClaimEvent.bind(null, claim.id, null)}
              submitLabel={t("claim.record")}
            >
              <EventFields kinds={next} reasons={reasons} />
            </ActionForm>
          </CardContent>
        </Card>
      )}

      {hasRole(user.role, claimWriters) && correctable && correctionKinds.length > 0 && (
        <details key={correctable.id} className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">{t("claim.correct")}</summary>
          <p className="my-2 text-sm text-muted-foreground">{t("claim.correctHint")}</p>
          <ActionForm action={addClaimEvent.bind(null, claim.id, correctable.id)} submitLabel={t("claim.record")}>
            <EventFields kinds={correctionKinds} reasons={reasons} noteRequired />
          </ActionForm>
        </details>
      )}
    </>
  );
}
