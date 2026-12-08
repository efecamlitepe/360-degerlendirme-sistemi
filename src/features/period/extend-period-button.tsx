"use client";

// "Süreyi uzat" button and date-time confirmation dialog for an active period (US 1.4.2, T1.4.2-01).
// Shown only when the period is active and the user has `periods:update` permission.
// The server validates permission, active status, AC1 (> current ends_at), and AC2
// (<= original_ends_at + 2 Istanbul business days) again in `extendPeriodAction`.

import { useId, useMemo, useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { extendPeriodAction } from "./actions";
import {
  formatIstanbulDateTime,
  nextIstanbulMinuteLocal,
  parseIstanbulDateTime,
  toIstanbulDateTimeLocal,
} from "./date-time";
import {
  createExtendPeriodSchema,
  EXTEND_PERIOD_MESSAGES,
  extendedOutcomeMessage,
  maxPeriodExtensionDate,
  type ExtendPeriodFormValues,
} from "./extend-period";

type Outcome = { kind: "success" | "warning"; text: string };

/** Later of two "YYYY-MM-DDTHH:mm" values (same fixed format, so text order = time order). */
function laterLocal(a: string, b: string): string {
  return a > b ? a : b;
}

type ExtendPeriodButtonProps = {
  periodId: string;
  /** Period label as subject, e.g. "Sprint 3 – Ekip A dönemi". */
  periodName: string;
  /** Genitive period label, e.g. "Sprint 3 – Ekip A döneminin", for accessible trigger name. */
  periodNameGenitive: string;
  /** Current `periods.ends_at` ISO timestamp. */
  currentEndsAt: string;
  /** Initial `periods.original_ends_at` ISO timestamp. */
  originalEndsAt: string;
};

export function ExtendPeriodButton({
  periodId,
  periodName,
  periodNameGenitive,
  currentEndsAt,
  originalEndsAt,
}: ExtendPeriodButtonProps) {
  const [open, setOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isPending, startTransition] = useTransition();
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;

  const bounds = useMemo(() => {
    const currentDate = new Date(currentEndsAt);
    const originalDate = new Date(originalEndsAt);
    const maxDate = maxPeriodExtensionDate(originalDate);
    const minLocal = nextIstanbulMinuteLocal(currentDate);
    const maxLocal = toIstanbulDateTimeLocal(maxDate);
    const isAtLimit =
      minLocal > maxLocal || currentDate.getTime() >= maxDate.getTime();

    return {
      currentDate,
      originalDate,
      maxDate,
      minLocal,
      maxLocal,
      isAtLimit,
      currentFormatted: formatIstanbulDateTime(currentDate),
      maxFormatted: formatIstanbulDateTime(maxDate),
    };
  }, [currentEndsAt, originalEndsAt]);

  const schema = useMemo(
    () =>
      createExtendPeriodSchema({
        currentEndsAt: bounds.currentDate,
        originalEndsAt: bounds.originalDate,
        // Read at validation time; the server checks again with its own clock.
        now: () => new Date(),
      }),
    [bounds.currentDate, bounds.originalDate],
  );

  // Earliest selectable value: after the current end and after "now". "Now" is
  // taken when the dialog opens (not during render).
  const [openedMinLocal, setOpenedMinLocal] = useState<string | null>(null);
  const earliestLocal = openedMinLocal ?? bounds.minLocal;
  const earliestFormatted = formatIstanbulDateTime(
    parseIstanbulDateTime(earliestLocal) ?? bounds.currentDate,
  );

  // The field starts empty: nothing is picked for the user (an extension
  // cannot be undone and notifies every rater who has not finished).
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ExtendPeriodFormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: { endsAt: "" },
  });

  const isBusy = isPending || isSubmitting;

  function handleOpenChange(nextOpen: boolean) {
    // Keep dialog open while the extension request is in flight (Esc, Vazgeç).
    if (isBusy) return;
    setOpen(nextOpen);
    setServerError(null);
    if (nextOpen) {
      setOpenedMinLocal(laterLocal(bounds.minLocal, nextIstanbulMinuteLocal(new Date())));
      reset({ endsAt: "" });
    }
  }

  function onSubmit(values: ExtendPeriodFormValues) {
    setServerError(null);
    setOutcome(null);

    startTransition(async () => {
      try {
        const result = await extendPeriodAction(periodId, values);
        if (!result.ok) {
          const fieldMessages = result.fieldErrors?.endsAt;
          if (fieldMessages && fieldMessages.length > 0) {
            setError(
              "endsAt",
              { type: "server", message: fieldMessages.join(" ") },
              { shouldFocus: true },
            );
            return;
          }
          setServerError(result.message);
          return;
        }

        setOpen(false);
        setOutcome(
          result.data.warning
            ? { kind: "warning", text: result.data.warning }
            : {
                kind: "success",
                text: extendedOutcomeMessage(result.data.notifiedCount),
              },
        );
      } catch {
        setServerError(EXTEND_PERIOD_MESSAGES.unexpected);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      {/* Confirmation dialog: outside click does not close it, only Vazgeç or Esc (Design Rules, section 5). */}
      <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal>
        <DialogTrigger
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`${periodNameGenitive} süresini uzat`}
        >
          Süreyi uzat
        </DialogTrigger>
        {/* No close icon: Vazgeç is the first focusable button in the footer. */}
        <DialogPopup role="alertdialog" showCloseButton={false}>
          <DialogHeader className="pr-0">
            <DialogTitle>Dönem süresini uzat</DialogTitle>
            <DialogDescription>
              {periodName} açık kalmaya devam eder; yeni bitiş tarihi görev
              listelerine ve formlara yansır, görevini tamamlamamış kişilere
              bildirim gönderilir.
            </DialogDescription>
          </DialogHeader>

          <dl className="mt-3 flex flex-col gap-1 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--text-secondary)]">Mevcut bitiş:</dt>
              <dd className="font-medium tabular-nums">
                {bounds.currentFormatted}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--text-secondary)]">
                En geç sınır (+2 iş günü):
              </dt>
              <dd className="font-medium tabular-nums">
                {bounds.maxFormatted}
              </dd>
            </div>
          </dl>

          {bounds.isAtLimit ? (
            <>
              <p
                role="status"
                className="mt-3 text-sm text-[var(--status-warning-fg)]"
              >
                ! {EXTEND_PERIOD_MESSAGES.alreadyAtLimit}
              </p>
              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleOpenChange(false)}
                >
                  Vazgeç
                </Button>
                <Button type="button" disabled>
                  Süreyi uzat
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form
              noValidate
              onSubmit={handleSubmit(onSubmit)}
              className="mt-3 flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor={fieldId} className="text-sm font-medium">
                  Yeni bitiş (Türkiye saati)
                </label>
                <Input
                  id={fieldId}
                  type="datetime-local"
                  min={earliestLocal}
                  max={bounds.maxLocal}
                  aria-required="true"
                  aria-invalid={errors.endsAt ? true : undefined}
                  aria-describedby={
                    errors.endsAt ? `${hintId} ${errorId}` : hintId
                  }
                  {...register("endsAt")}
                />
                <p id={hintId} className="text-xs text-[var(--text-secondary)]">
                  En erken {earliestFormatted}, en geç {bounds.maxFormatted}{" "}
                  seçilebilir.
                </p>
                {errors.endsAt && (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-sm text-[var(--status-error-fg)]"
                  >
                    ✕ {errors.endsAt.message}
                  </p>
                )}
              </div>

              {serverError && (
                <p
                  role="alert"
                  className="text-sm text-[var(--status-error-fg)]"
                >
                  ✕ {serverError}
                </p>
              )}

              {/* Primary action on the right (on top on mobile). */}
              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => handleOpenChange(false)}
                  disabled={isBusy}
                >
                  Vazgeç
                </Button>
                <Button
                  type="submit"
                  loading={isBusy}
                  loadingText="Uzatılıyor…"
                >
                  Süreyi uzat
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogPopup>
      </Dialog>

      {outcome && (
        <p
          role="status"
          className={
            outcome.kind === "warning"
              ? "text-xs text-[var(--status-warning-fg)]"
              : "text-xs text-[var(--status-success-fg)]"
          }
        >
          {outcome.kind === "warning" ? "! " : "✓ "}
          {outcome.text}
        </p>
      )}
    </div>
  );
}
