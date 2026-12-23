// Değerlendirme formunun üst bölümü (prototip `openTask`): ilişki etiketi + "Anonim", değerlendirilen kartı
// (avatar, ad, "Yanıtlanan x/n", ilerleme çubuğu), dönem ve bitiş. Hook yok; istemci formu canlı sayıyla çizer.
// Efe (23 Ara, form görünümü): adın üstündeki "Değerlendirilen" / "Öz değerlendirme" yazısı kalktı (ilişki
// etiketi zaten söylüyor; masaüstünde ad üst bantta, yazı tek başına kalıyordu). Ad telefonda kesilmez, satır kırar.
import { Clock, VenetianMask } from "lucide-react";

import type { RaterType } from "@/lib/rater-types";
import { cn } from "@/lib/utils";

import { ANONYMOUS_RATER_TYPES } from "./anonymity-notice";

export type EvaluationFormHeaderProps = {
  relationLabel: string;
  raterType: RaterType;
  rateeName: string;
  periodTitle: string;
  /** Bitiş metni (biçimlenmiş) ve ISO zamanı. */
  deadlineLabel: string;
  deadlineIso: string;
  answered: number;
  total: number;
};

/** Ad soyadın baş harfleri; öz değerlendirmede "Sen". */
export function headerInitials(name: string, raterType: RaterType): string {
  if (raterType === "self") return "Sen";
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr"))
    .join("");
  return letters || "?";
}

export function answeredPercent(answered: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((Math.min(answered, total) / total) * 100);
}

export function EvaluationFormHeader({
  relationLabel,
  raterType,
  rateeName,
  periodTitle,
  deadlineLabel,
  deadlineIso,
  answered,
  total,
}: EvaluationFormHeaderProps) {
  const isSelf = raterType === "self";
  const anonymous = ANONYMOUS_RATER_TYPES.includes(raterType);
  const percent = answeredPercent(answered, total);
  const complete = total > 0 && answered >= total;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="rounded-[var(--radius-button)] bg-[var(--accent-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)]">
          {relationLabel}
        </span>
        {anonymous && (
          <span
            className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]"
            title="Değerlendirilen kişi yanıtını senin adınla göremez"
          >
            <VenetianMask aria-hidden="true" className="size-3.5" />
            Anonim
          </span>
        )}
        <span className="flex w-full items-start gap-1.5 text-xs text-[var(--text-secondary)] sm:ml-auto sm:w-auto sm:items-center">
          <Clock aria-hidden="true" className="mt-px size-3.5 shrink-0 sm:mt-0" />
          <span>
            {periodTitle} · Bitiş <time dateTime={deadlineIso}>{deadlineLabel}</time>
          </span>
        </span>
      </div>

      <div className="flex items-center gap-3.5 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-4">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--avatar-program_ekibi)] text-sm font-semibold text-[var(--avatar-text)]"
        >
          {headerInitials(rateeName, raterType)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="break-words">{isSelf ? "Kendin" : rateeName}</h1>
        </div>
        <div className="text-right">
          <p className="text-sm text-[var(--text-secondary)]">Yanıtlanan</p>
          <p className="text-lg font-semibold text-[var(--text-primary)] tabular-nums">
            {answered}/{total}
          </p>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Yanıtlanan soru oranı"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-[var(--radius-button)] bg-[var(--bg-muted)]"
      >
        <div
          className={cn(
            "h-full rounded-[var(--radius-button)] transition-[width]",
            complete ? "bg-[var(--status-success-fg)]" : "bg-[var(--accent-default)]",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
