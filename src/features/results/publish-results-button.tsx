"use client";

// "Sonuçları yayımla" butonu ve onay penceresi (US 3.1.6 AC2). Sunucu dönemin hâlâ onaylı olduğunu
// yeniden denetler (AC1); başarıda ekran revalidatePath ile yenilenir ve "Yayımlandı" bilgisi görünür (AC3).
// Yayından sonra buton kaybolur ama bileşen ekranda kalır: sonuç mesajı (ör. bildirim uyarısı) silinmesin diye.
// Sonuçlar yayından kaldırılıp buton yeniden görünürse eski mesaj gösterilmez (US 3.1.7).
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

import { publishResultsAction } from "./actions";
import { RESULT_MESSAGES } from "./messages";

type Outcome = { kind: "success" | "warning"; text: string };

export function PublishResultsButton({ periodId, canPublish }: { periodId: string; canPublish: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(nextOpen: boolean) {
    // Yayın sürerken pencere kapanmaz (Esc, Vazgeç).
    if (isPending) return;
    setOpen(nextOpen);
    if (!nextOpen) setError(null);
  }

  function handlePublish() {
    setError(null);
    setOutcome(null);
    startTransition(async () => {
      try {
        const result = await publishResultsAction(periodId);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setOpen(false);
        setOutcome(
          result.data.warning
            ? { kind: "warning", text: result.data.warning }
            : {
                kind: "success",
                text: `Sonuçlar yayımlandı; ${result.data.notifiedCount ?? 0} katılımcıya bildirim gönderildi.`,
              },
        );
      } catch {
        setError(RESULT_MESSAGES.unexpected);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {canPublish && (
        // Onay penceresi: dışarı tıklamak kapatmaz, yalnızca Vazgeç ya da Esc (Design Rules, bölüm 5).
        <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal>
          <DialogTrigger className={buttonVariants()}>Sonuçları yayımla</DialogTrigger>
          {/* Kapatma ikonu yok: ilk buton Vazgeç, odak güvenli seçenekte başlar. */}
          <DialogPopup role="alertdialog" showCloseButton={false}>
            <DialogHeader className="pr-0">
              <DialogTitle>Sonuçları yayımla</DialogTitle>
              <DialogDescription>
                Dönemin sonuçları katılımcılara açılacak ve her katılımcıya bildirim gönderilecek.
              </DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="mt-3 text-sm text-[var(--status-error-fg)]">
                ✕ {error}
              </p>
            )}
            {/* Birincil eylem sağda (mobilde üstte). */}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={isPending}>
                Vazgeç
              </Button>
              {/* loading genişliği sabit tutar ve aria-busy verir (Design Rules, bölüm 5). */}
              <Button type="button" onClick={handlePublish} loading={isPending} loadingText="Yayımlanıyor…">
                Yayımla
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
      {outcome && !canPublish && (
        <p
          role="status"
          className={
            outcome.kind === "warning"
              ? "text-sm text-[var(--status-warning-fg)]"
              : "text-sm text-[var(--status-success-fg)]"
          }
        >
          {outcome.kind === "warning" ? "! " : "✓ "}
          {outcome.text}
        </p>
      )}
    </div>
  );
}
