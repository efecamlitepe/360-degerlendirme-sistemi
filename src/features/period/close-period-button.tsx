"use client";

// "Dönemi kapat" button and confirmation dialog (US 1.4.3, T1.4.3-01).
// - AC1, AC2: when the dialog opens, the unsubmitted tasks are read from the server
//   (not taken from the page load) and shown with their split per relation.
// - AC3–AC5: the server closes the period, marks unsubmitted tasks and computes results;
//   steps that did not finish are listed in the result message.
// After a close the period is no longer active and the button goes away, but the
// component stays in the row (period list) so the result message is not lost.
import { useState, useTransition } from "react";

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
import { RATER_TYPE_LABELS } from "@/lib/rater-types";

import { closePeriodAction, getCloseSummaryAction } from "./actions";
import { type CloseOutcome, closeOutcome, type OpenAssignmentSummary } from "./close-period";
import { CLOSE_MESSAGES } from "./period-messages";

type Outcome = CloseOutcome;

type ClosePeriodButtonProps = {
  periodId: string;
  /** Accusative name for the accessible label, e.g. "Sprint 3 – Ekip A dönemini". */
  periodNameAccusative: string;
  /** Only an active period can be closed; otherwise the button is not shown. */
  isActive: boolean;
};

export function ClosePeriodButton({ periodId, periodNameAccusative, isActive }: ClosePeriodButtonProps) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<OpenAssignmentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isLoadingSummary, startLoadingSummary] = useTransition();
  const [isClosing, startClosing] = useTransition();

  function loadSummary() {
    setSummary(null);
    setError(null);
    startLoadingSummary(async () => {
      try {
        const result = await getCloseSummaryAction(periodId);
        if (result.ok) setSummary(result.data);
        else setError(result.message);
      } catch {
        setError(CLOSE_MESSAGES.summaryFailed);
      }
    });
  }

  function handleOpenChange(nextOpen: boolean) {
    // The dialog stays open while the close is running (Esc, Vazgeç).
    if (isClosing) return;
    setOpen(nextOpen);
    if (nextOpen) {
      // AC2: counted when the dialog opens, not when the page was loaded.
      setOutcome(null);
      loadSummary();
    } else {
      setError(null);
    }
  }

  function handleClose() {
    setError(null);
    startClosing(async () => {
      try {
        const result = await closePeriodAction(periodId);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setOpen(false);
        setOutcome(closeOutcome(result.data));
      } catch {
        setError(CLOSE_MESSAGES.unexpected);
      }
    });
  }

  if (!isActive && !outcome) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      {isActive && (
        // Confirmation dialog: clicking outside does not close it, only Vazgeç or Esc (Design Rules, section 5).
        <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal>
          <DialogTrigger
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-label={`${periodNameAccusative} kapat`}
          >
            Dönemi kapat
          </DialogTrigger>
          {/* No close icon: the first button is Vazgeç, focus starts on the safe choice. */}
          <DialogPopup role="alertdialog" showCloseButton={false}>
            <DialogHeader className="pr-0">
              <DialogTitle>Dönemi kapat</DialogTitle>
              <DialogDescription>
                Dönem kapanınca yeni gönderim ve değişiklik kabul edilmez. Gönderilmemiş görevler
                “Tamamlanmadı” olur ve hesaba girmez; ardından sonuçlar hesaplanır.
              </DialogDescription>
            </DialogHeader>
            <OpenAssignments summary={summary} loading={isLoadingSummary} />
            {error && (
              <p role="alert" className="mt-3 text-sm text-[var(--status-error-fg)]">
                ✕ {error}
              </p>
            )}
            {/* Primary action on the right (on top on mobile). */}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={isClosing}>
                Vazgeç
              </Button>
              {/* Enabled only after the current count is shown (AC1, AC2). */}
              <Button
                type="button"
                variant="destructive"
                onClick={handleClose}
                disabled={summary === null}
                loading={isClosing}
                loadingText="Kapatılıyor…"
              >
                Kapat
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
      {outcome && (
        <div
          role="status"
          className={
            outcome.kind === "warning"
              ? "text-sm text-[var(--status-warning-fg)]"
              : "text-sm text-[var(--status-success-fg)]"
          }
        >
          <p>
            {outcome.kind === "warning" ? "! " : "✓ "}
            {outcome.text}
          </p>
          {outcome.steps.length > 0 && (
            <ul className="list-disc pl-5">
              {outcome.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** AC1: the number of unsubmitted tasks and their split per relation. */
function OpenAssignments({ summary, loading }: { summary: OpenAssignmentSummary | null; loading: boolean }) {
  if (loading || summary === null) {
    return loading ? (
      <p role="status" className="mt-3 text-sm text-[var(--text-secondary)]">
        Tamamlanmamış görevler sayılıyor…
      </p>
    ) : null;
  }
  if (summary.total === 0) {
    return <p className="mt-3 text-sm">Tüm görevler gönderilmiş; tamamlanmamış görev yok.</p>;
  }
  return (
    <div className="mt-3 text-sm">
      <p>
        Tamamlanmamış görev: <strong className="tabular-nums">{summary.total}</strong>
      </p>
      <ul className="list-disc pl-5">
        {summary.byRaterType.map((row) => (
          <li key={row.raterType}>
            {RATER_TYPE_LABELS[row.raterType]}: <span className="tabular-nums">{row.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
