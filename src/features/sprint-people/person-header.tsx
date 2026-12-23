// Kişi sayfasının kompakt üst kısmı (Efe, 22 Aralık 2026 revize): geri bağlantı (Sonuçlar → Kişiler sekmesi),
// ad, ekip ve tek satırda özet (sprint genel puanı + seviye yıldızı), tek satırlık gizlilik notu.
import { Eye } from "lucide-react";
import { BackLink } from "@/components/ui-kit/back-link";

import { formatBound, levelStars } from "@/features/program-levels/iteration-level-card";
import {
  ITERATION_LEVEL_MESSAGES,
  pickIterationLevel,
  roundScore,
  type IterationLevel,
} from "@/features/program-levels/iteration-levels-rules";
import { teamResultsHref } from "@/features/team-results/team-results-view";

export const PRIVACY_NOTE = "Yalnız program ekibi görür; yanıt okumaları kayıt altına alınır.";

/** Sonuçlar → Kişiler sekmesine döner; Sonuçlar'da ekip seçiliyse o ekip korunur. */
export function personBackHref(sprintId: number, teamId: number | null = null): string {
  return `/sonuclar/ekipler${teamResultsHref({ sprintId, teamId }, "people")}`;
}

export function PersonHeader({
  name,
  subtitle,
  sprintId,
  sprintAverage,
  levels,
  teamId = null,
}: {
  name: string;
  /** "Sprint 1 · Divizyon Günlüğü". */
  subtitle: string;
  sprintId: number;
  /** Kişinin sprintteki değerlendirmelerinin genel puanlarının ortalaması; yoksa null. */
  sprintAverage: number | null;
  levels: readonly IterationLevel[] | null;
  /** Sonuçlar'da seçili ekip; geri bağlantısında korunur. */
  teamId?: number | null;
}) {
  const pick = levels === null ? null : pickIterationLevel(sprintAverage, levels);
  const level =
    pick === null
      ? "Seviye okunamadı"
      : pick.status === "ok"
        ? null
        : pick.status === "out-of-range"
          ? ITERATION_LEVEL_MESSAGES.outOfRange
          : pick.status === "no-levels"
            ? "Seviye tanımlı değil"
            : "Henüz puan yok";

  return (
    <header className="flex flex-col gap-2">
      <BackLink href={personBackHref(sprintId, teamId)}>Sonuçlara dön</BackLink>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="truncate">{name}</h1>
          <p className="text-sm text-[var(--text-secondary)]">{subtitle}</p>
        </div>
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm" data-slot="person-summary">
          <span className="text-[var(--text-secondary)]">Sprint genel puanı</span>
          <b className="font-heading text-2xl font-semibold tabular-nums">
            {sprintAverage === null ? "—" : formatBound(roundScore(sprintAverage))}
          </b>
          {pick?.status === "ok" ? (
            <span className="font-semibold text-[var(--accent-text)]">
              {pick.level.label}{" "}
              <span aria-label={`${levels?.length ?? 0} seviyeden ${pick.index + 1}.`} className="tracking-[2px]">
                {levelStars(pick.index + 1, levels?.length ?? 0)}
              </span>
            </span>
          ) : (
            <span className="text-[var(--text-secondary)]">{level}</span>
          )}
        </p>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
        <Eye aria-hidden="true" className="size-3.5 shrink-0" />
        {PRIVACY_NOTE}
      </p>
    </header>
  );
}
