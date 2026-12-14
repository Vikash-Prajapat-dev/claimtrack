"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";

interface ActionFormProps {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submitLabel: string;
  /** For "add" forms, so the next record starts empty. */
  resetOnSuccess?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function ActionForm({ action, submitLabel, resetOnSuccess, className, children }: ActionFormProps) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "ok" && resetOnSuccess) form.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={form}
      action={formAction}
      // React empties a form after its action, even a refused one. Submitting by hand keeps what was typed.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className={cn("flex flex-col gap-3", className)}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {state.status === "ok" && !pending && (
          <p role="status" className="text-sm text-primary">
            {t("common.saved")}
          </p>
        )}
        {state.status === "error" && !pending && (
          <p role="alert" className="text-sm text-destructive">
            {t(`errors.${state.code}`)}
            {state.field && t.has(`fields.${state.field}`) && `: ${t(`fields.${state.field}`)}`}
          </p>
        )}
      </div>
    </form>
  );
}
