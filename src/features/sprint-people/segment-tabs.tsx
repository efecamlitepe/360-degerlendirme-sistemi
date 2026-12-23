// Belirgin segment seçici (Efe, 22 Aralık 2026): Sonuçlar sayfasının sekmeleriyle aynı kalıp (team-results-view.tsx,
// 3b3b218). Seçili öğe Chip'in seçili kalıbı (dolu --bg-inverse zemin, --text-on-inverse yazı, gölge); seçili olmayan
// --bg-muted içinde --text-primary. Bağlantılardır (URL'de durum), seçili olan aria-current="page". Yeni renk yok.
import Link from "next/link";

import { cn } from "@/lib/utils";

export type SegmentItem = { id: string; label: string; href: string };

export function SegmentTabs({
  items,
  current,
  ariaLabel,
  size = "md",
}: {
  items: readonly SegmentItem[];
  current: string;
  ariaLabel: string;
  /** "sm": değerlendirme seçici gibi ikincil seçimler (aynı kalıp, daha küçük yazı). */
  size?: "md" | "sm";
}) {
  return (
    <nav aria-label={ariaLabel} className="max-w-full overflow-x-auto" data-print-hidden>
      <ul className="inline-flex min-w-max gap-1 rounded-[var(--radius-card)] bg-[var(--bg-muted)] p-1">
        {items.map((item) => {
          const active = item.id === current;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-[var(--radius-button)] font-semibold transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]",
                  size === "md" ? "px-5 text-base" : "px-4 text-sm",
                  active
                    ? // Efe (23 Ara): the selected segment is amber everywhere (segmented.ts).
                      "bg-[var(--accent-default)] text-[var(--text-on-accent)] shadow-[var(--shadow-rest)]"
                    : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
