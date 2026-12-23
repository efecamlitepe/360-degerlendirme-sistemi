"use client";

// Açık uçlu geri bildirimler, tür sekmeleriyle (prototip PAGES.mgeri / PAGES.geri; UI 13).
// "Tümü" türsüz yorumları da gösterir. Yorumlar anonimdir: yalnız metin ve tür gelir.
import { useState } from "react";
import { Info } from "lucide-react";

import {
  COMMENT_KIND_LABELS,
  COMMENT_KIND_TAB_LABELS,
  countCommentKinds,
  filterByCommentKind,
  type CommentKindTab,
} from "@/lib/comment-kinds";
import { SEGMENTED_RAIL_CLASS, segmentedButtonClass } from "@/lib/ui-kit/segmented";

import { groupIdenticalComments } from "./group-comments";
import type { FeedbackComment } from "./load-my-feedback";

const TABS: readonly CommentKindTab[] = ["all", "strength", "improvement"];

export function FeedbackComments({ comments }: { comments: readonly FeedbackComment[] }) {
  const [tab, setTab] = useState<CommentKindTab>("all");
  const counts = countCommentKinds(comments);
  // Efe (23 Ara): one card per identical text with a "×N" count; the tab counts stay per comment.
  const shown = groupIdenticalComments(filterByCommentKind(comments, tab));

  return (
    <section className="flex flex-col gap-4 lg:col-span-2" aria-labelledby="my-feedback-comments">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="my-feedback-comments" className="text-h3">
          Açık uçlu geri bildirimler
        </h2>
        {/* Efe (23 Ara): the shared segmented look (chosen = accent), like the other choices. On a phone the
            rail scrolls sideways inside its own box instead of widening the page. */}
        <div className="max-w-full overflow-x-auto p-0.5">
          <div className={SEGMENTED_RAIL_CLASS} role="group" aria-label="Yorum türü">
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={segmentedButtonClass(tab === key)}
              >
                {COMMENT_KIND_TAB_LABELS[key]} · {counts[key]}
              </button>
            ))}
          </div>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-[var(--radius-button)] bg-[color-mix(in_srgb,var(--status-info-fg)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--status-info-fg)]">
          <Info className="size-3.5" aria-hidden="true" />
          Yorumlar anonimdir · dönem yayımlanınca görünür
        </span>
      </div>
      {comments.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu dönemde yazılı yorum bulunmuyor.</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Bu türde yorum yok.</p>
      ) : (
        // Prototype PAGES.mgeri: comment cards in two columns.
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((comment, index) => (
            <li
              key={`${comment.kind}-${index}`}
              className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border-card)] border-l-4 border-l-[var(--accent-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-start gap-3">
                <p className="max-w-[65ch] flex-1 text-base leading-relaxed">“{comment.text}”</p>
                {comment.count > 1 ? (
                  <span
                    data-slot="comment-count"
                    title={`${comment.count} kez yazıldı`}
                    className="shrink-0 rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 py-0.5 text-xs font-semibold tabular-nums"
                  >
                    <span aria-hidden="true">×{comment.count}</span>
                    <span className="sr-only">{comment.count} kez yazıldı</span>
                  </span>
                ) : null}
              </div>
              {/* Efe (23 Ara): no "Üye · anonim" on each card; the one "Yorumlar anonimdir" note above says it. */}
              {comment.competencyName || comment.kind !== "unspecified" ? (
                <div className="flex flex-wrap items-center gap-2">
                  {comment.competencyName ? (
                    <span className="rounded-[var(--radius-button)] bg-[var(--accent-subtle)] px-2 py-0.5 text-xs font-semibold">
                      {comment.competencyName}
                    </span>
                  ) : null}
                  {comment.kind !== "unspecified" ? (
                    <span className="ml-auto text-xs text-[var(--text-secondary)]">
                      {COMMENT_KIND_LABELS[comment.kind]}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
