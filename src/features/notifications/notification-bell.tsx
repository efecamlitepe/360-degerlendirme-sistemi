"use client";

// Üst çubuktaki zil (plan §1.3): okunmamış sayı rozeti, son bildirimler paneli, "Tümünü okundu yap", "Tüm bildirimler".
// Gerçek zamanlı güncelleme yok (Realtime kullanılmaz): sayı sayfayla gelir, sayfa
// değişince ve panel açılınca yeniden çekilir. Telefon ve masaüstü zili aynı veriyi kullanır (notification-bell-provider).
import { Popover } from "@base-ui/react/popover";
import { Bell, CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "./actions";
import { useNotificationBell } from "./notification-bell-provider";
import { NotificationRow } from "./notification-row";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { HIT_AREA, LinkButton } from "@/components/ui-kit/link-button";
import { unreadBadgeLabel, type NotificationItem } from "./notifications";

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { unreadCount, state, refresh } = useNotificationBell();
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) void refresh();
  }

  function handleOpenItem(item: NotificationItem) {
    setOpen(false);
    if (!item.unread) return;
    startTransition(async () => {
      await markNotificationReadAction(item.id);
      await refresh();
      router.refresh();
    });
  }

  function handleMarkAll() {
    startTransition(async () => {
      const result = await markAllNotificationsReadAction();
      if (result.ok) {
        await refresh();
        router.refresh();
      }
    });
  }

  const unread = unreadCount ?? 0;
  const badge = unreadBadgeLabel(unread);
  const label = unread > 0 ? `Bildirimler, ${unread} okunmamış` : "Bildirimler";

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        aria-label={label}
        className="relative inline-flex size-11 sm:size-10 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] data-[popup-open]:bg-[var(--accent-subtle)]"
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {badge && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 min-w-4 rounded-full bg-[var(--accent-default)] px-1 text-center text-[11px] leading-4 font-semibold text-[var(--text-on-accent)] tabular-nums"
          >
            {badge}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup
            aria-label="Bildirimler"
            className="flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-lg outline-none"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
              <p className="text-sm font-semibold">
                Bildirimler
                {unread > 0 && (
                  <span className="ml-1.5 font-normal text-[var(--text-secondary)] tabular-nums">
                    ({unread} okunmamış)
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={handleMarkAll}
                disabled={isPending || unread === 0}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }), HIT_AREA, "gap-1.5")}
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                Tümünü okundu yap
              </button>
            </div>
            <div className="max-h-[22rem] overflow-y-auto p-1.5">
              {state === null ? (
                <p role="status" className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]">
                  Yükleniyor…
                </p>
              ) : "error" in state ? (
                <p role="alert" className="px-3 py-6 text-center text-sm text-[var(--status-error-fg)]">
                  {state.error}
                </p>
              ) : state.data.items.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]">Henüz bildirim yok.</p>
              ) : (
                <ul className="flex flex-col">
                  {state.data.items.map((item) => (
                    <li key={item.id}>
                      <NotificationRow item={item} now={state.now} compact onOpen={handleOpenItem} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="border-t border-[var(--border-default)] p-3">
              <LinkButton href="/bildirimler" onClick={() => setOpen(false)} className="w-full" arrow>
                Tüm bildirimler
              </LinkButton>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
