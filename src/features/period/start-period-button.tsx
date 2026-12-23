"use client";

// "Dönemi başlat" button and confirmation dialog (US 1.4.1, T1.4.1-01).
// - AC2: when something blocks the start, the button is disabled and the reasons are listed under it.
// - AC5: success, failure and "started but notifications failed" are shown.
// The server checks everything again (startPeriodAction); this only shows what the page read.
// After a start the period is no longer a draft and the button goes away, but the component stays on
// the page (questions page) so the result message is not lost when the page refreshes.
import { useId, useState, useTransition } from "react";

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
import { StatusMessage } from "@/components/ui/status-message";

import { startPeriodAction } from "./actions";
import type { StartBlocker } from "./start-period";

export const START_BUTTON_MESSAGES = {
  confirm: "Dönem başlatılınca sorular değiştirilemez ve görevi olanlara bildirim gider.",
  confirmInventory:
    "Dönem başlatılınca yeni katılımcıların cevapları aktarılamaz ve iterasyonun envanter soruları değiştirilemez. Aktarılmış cevaplar düzeltilebilir.",
  blocked: "Dönem başlatılamaz:",
  unexpected: "Dönem başlatılamadı. Lütfen tekrar dene.",
  notifyFailed: "Dönem başlatıldı ancak bildirimler gönderilemedi.",
} as const;

/** Success text with the number of people notified (AC4, AC5). */
export function startedMessage(notified: number): string {
  return notified > 0
    ? `Dönem başlatıldı; ${notified} kişiye bildirim gönderildi.`
    : "Dönem başlatıldı.";
}

type Outcome = { kind: "success" | "warning"; text: string };

type StartPeriodButtonProps = {
  periodId: string;
  /** Only a draft period can be started (AC1); otherwise the button is not shown. */
  isDraft: boolean;
  /** An inventory's answers are imported: the confirmation says what starting blocks. */
  isInventory?: boolean;
  /** Why the period cannot start (AC2); empty when it can. */
  blockers: readonly Pick<StartBlocker, "kind" | "message">[];
};

export function StartPeriodButton({
  periodId,
  isDraft,
  isInventory = false,
  blockers,
}: StartPeriodButtonProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isPending, startTransition] = useTransition();
  const blockersId = useId();

  function handleOpenChange(nextOpen: boolean) {
    // The dialog stays open while the start is running (Esc, Vazgeç).
    if (isPending) return;
    setOpen(nextOpen);
    if (!nextOpen) setError(null);
  }

  function handleStart() {
    setError(null);
    setOutcome(null);
    startTransition(async () => {
      try {
        const result = await startPeriodAction(periodId);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setOpen(false);
        setOutcome(
          result.data.notifyFailed
            ? { kind: "warning", text: START_BUTTON_MESSAGES.notifyFailed }
            : { kind: "success", text: startedMessage(result.data.notified) },
        );
      } catch {
        setError(START_BUTTON_MESSAGES.unexpected);
      }
    });
  }

  // Not a draft and nothing to report: the page already says the period is not a draft.
  if (!isDraft && !outcome) return null;

  const blocked = blockers.length > 0;

  return (
    <div className="flex flex-col items-start gap-2">
      {isDraft &&
        (blocked ? (
          <>
            {/* AC2: disabled, with the reasons right under it. */}
            <Button type="button" disabled aria-describedby={blockersId}>
              Dönemi başlat
            </Button>
            <StatusMessage as="div" variant="error" id={blockersId}>
              <p>{START_BUTTON_MESSAGES.blocked}</p>
              <ul className="list-disc pl-5">
                {blockers.map((blocker) => (
                  <li key={blocker.kind}>{blocker.message}</li>
                ))}
              </ul>
            </StatusMessage>
          </>
        ) : (
          // Confirmation dialog: clicking outside does not close it, only Vazgeç or Esc (Design Rules, section 5).
          <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal>
            <DialogTrigger className={buttonVariants()}>Dönemi başlat</DialogTrigger>
            {/* No close icon: the first button is Vazgeç, focus starts on the safe choice. */}
            <DialogPopup role="alertdialog" showCloseButton={false}>
              <DialogHeader className="pr-0">
                <DialogTitle>Dönemi başlat</DialogTitle>
                <DialogDescription>
                  {isInventory ? START_BUTTON_MESSAGES.confirmInventory : START_BUTTON_MESSAGES.confirm}
                </DialogDescription>
              </DialogHeader>
              {error && (
                <StatusMessage variant="error" className="mt-3">
                  {error}
                </StatusMessage>
              )}
              {/* Primary action on the right (on top on mobile). */}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={isPending}>
                  Vazgeç
                </Button>
                {/* loading keeps the width and sets aria-busy (Design Rules, section 5). */}
                <Button type="button" onClick={handleStart} loading={isPending} loadingText="Başlatılıyor…">
                  Başlat
                </Button>
              </DialogFooter>
            </DialogPopup>
          </Dialog>
        ))}
      {outcome && (
        <StatusMessage
          variant={outcome.kind === "warning" ? "warning" : "success"}
        >
          {outcome.text}
        </StatusMessage>
      )}
    </div>
  );
}
