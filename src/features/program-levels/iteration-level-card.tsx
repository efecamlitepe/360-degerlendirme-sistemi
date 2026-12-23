// Sonuçlar sayfasındaki "Program seviyesi" kartı (Efe, 21 Aralık 2026). Elle seçimin yerine hesaplanır:
// seçili sprintin genel puanı (sprintScore: sprintin yayımlanmış bütün değerlendirmeleri, Σ toplam ÷ Σ sayı)
// 2 ondalığa yuvarlanır ve programın seviye listesinden (deg360.iteration_levels) alt ≤ puan ≤ üst olan seçilir.
// Bütün seviyeler aralıklarıyla listelenir; geçerli satır vurgulanır. Düzenleme /program-seviyesi sayfasındadır.
import { PencilLine } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { type IterationLevel, ITERATION_LEVEL_MESSAGES, pickIterationLevel } from "./iteration-levels-rules";

/** Dolu ve boş yıldızlar: seviyenin listedeki yeri (en düşük = 1 yıldız). */
export function levelStars(rank: number, total: number): string {
  const filled = Math.max(0, Math.min(rank, total));
  return "★".repeat(filled) + "☆".repeat(Math.max(0, total - filled));
}

/** Aralık ucu: 2 ondalık, virgüllü (3,00 – 3,99). */
export function formatBound(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

export function IterationLevelCard({
  sprintName,
  average,
  levels,
  canEdit,
  editHref = "/program-seviyesi",
}: {
  sprintName: string;
  average: number | null;
  levels: readonly IterationLevel[];
  canEdit: boolean;
  editHref?: string;
}) {
  const pick = pickIterationLevel(average, levels);
  const total = levels.length;
  const headline =
    pick.status === "ok"
      ? pick.level.label
      : pick.status === "out-of-range"
        ? ITERATION_LEVEL_MESSAGES.outOfRange
        : pick.status === "no-levels"
          ? "Seviye tanımlı değil"
          : "Henüz puan yok";

  return (
    <section
      aria-label={`Program seviyesi: ${sprintName}`}
      data-slot="program-level-card"
      className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="mb-2 min-w-0">
        <h3 className="text-h3">Program seviyesi</h3>
        <p className="truncate text-xs text-[var(--text-secondary)]">{sprintName} · sprint genel puanına göre</p>
      </div>

      <p className="font-heading text-h2 font-semibold">{headline}</p>
      {pick.status === "ok" && (
        <p aria-label={`${total} seviyeden ${pick.index + 1}.`} className="text-xl tracking-[4px] text-[var(--accent-text)]">
          {levelStars(pick.index + 1, total)}
        </p>
      )}
      <p className="mt-1 text-xs text-[var(--text-secondary)]">
        {pick.status === "no-score" ? (
          ITERATION_LEVEL_MESSAGES.noScore
        ) : (
          <>
            Sprint genel puanı <b className="tabular-nums text-[var(--text-primary)]">{formatBound(pick.score)}</b>
          </>
        )}
      </p>

      {total === 0 ? (
        <p className="mt-3 text-xs text-[var(--text-secondary)]">{ITERATION_LEVEL_MESSAGES.noLevels}</p>
      ) : (
        <ul aria-label="Seviyeler ve puan aralıkları" className="mt-3 flex flex-col gap-1 text-sm">
          {levels.map((level, index) => {
            const current = pick.status === "ok" && pick.index === index;
            return (
              <li
                key={`${level.label}-${index}`}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-[var(--radius-button)] px-2.5 py-1.5",
                  current ? "bg-[var(--bg-muted)] font-semibold" : "text-[var(--text-secondary)]",
                )}
              >
                <span className="min-w-0 truncate">{level.label}</span>
                <span className="shrink-0 tabular-nums">
                  {formatBound(level.minScore)} – {formatBound(level.maxScore)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <div className="mt-auto pt-4">
          <Link href={editHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <PencilLine aria-hidden="true" className="size-4" /> Düzenle
          </Link>
        </div>
      )}
    </section>
  );
}
