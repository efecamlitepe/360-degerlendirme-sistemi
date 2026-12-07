"use client";

// "Yayından kaldır" butonu ve onay penceresi (US 3.1.7 AC1). Sunucu dönemin hâlâ yayımlanmış olduğunu
// yeniden denetler; başarıda ekran revalidatePath ile yenilenir, durum "Onaylandı"ya döner ve
// "Sonuçları yayımla" butonu yeniden görünür.
// Kaldırmadan sonra buton kaybolur ama bileşen ekranda kalır (results-view.tsx): başarı mesajı silinmesin diye.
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

import { unpublishResultsAction } from "./actions";
import { RESULT_MESSAGES } from "./messages";

export function UnpublishResultsButton({ periodId, canUnpublish }: { periodId: string; canUnpublish: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(nextOpen: boolean) {
    // Kaldırma sürerken pencere kapanmaz (Esc, Vazgeç).
    if (isPending) return;
    setOpen(nextOpen);
    if (!nextOpen) setError(null);
  }

  function handleUnpublish() {
    setError(null);
    setDone(false);
    startTransition(async () => {
      try {
        const result = await unpublishResultsAction(periodId);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setOpen(false);
        setDone(true);
      } catch {
        setError(RESULT_MESSAGES.unexpected);
      }
    });
  }

  // Dönem yeniden yayımlanırsa eski başarı mesajı gösterilmez.
  const showDone = done && !canUnpublish;
  if (!canUnpublish && !showDone) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      {canUnpublish && (
        // Onay penceresi: dışarı tıklamak kapatmaz, yalnızca Vazgeç ya da Esc (Design Rules, bölüm 5).
        <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal>
          <DialogTrigger className={buttonVariants({ variant: "outline" })}>Yayından kaldır</DialogTrigger>
          {/* Kapatma ikonu yok: ilk buton Vazgeç, odak güvenli seçenekte başlar. */}
          <DialogPopup role="alertdialog" showCloseButton={false}>
            <DialogHeader className="pr-0">
              <DialogTitle>Sonuçları yayından kaldır</DialogTitle>
              <DialogDescription>
                Dönemin sonuçları katılımcılara kapatılacak ve durum “Onaylandı” olacak. Program ekibi sonuçları
                görmeye devam eder. Gönderilmiş bildirimler geri alınmaz.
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
              <Button
                type="button"
                variant="destructive"
                onClick={handleUnpublish}
                loading={isPending}
                loadingText="Kaldırılıyor…"
              >
                Yayından kaldır
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
      {showDone && (
        <p role="status" className="text-sm text-[var(--status-success-fg)]">
          ✓ Sonuçlar yayından kaldırıldı; katılımcılar artık göremez.
        </p>
      )}
    </div>
  );
}
