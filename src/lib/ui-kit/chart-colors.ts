// Chart colours of the whole project (Efe, 23 Ara: "grafiklerde kullanılan renkler aynı olsun"): the same
// category has the same colour on every screen. Only existing globals.css tokens; no "use client", so
// server and client components can both read it. Rules: docs/design/design-rules.md §7.
import type { RaterType } from "@/lib/rater-types";

/** Who evaluated whom. Fixed by design-rules §7 (PO: mentor is always blue; peer is --chart-peer, which is --type-peer); the reverse relation has its own full tone (no pastel mix). */
export const RATER_COLORS = {
  self: "var(--chart-self)",
  teammate: "var(--chart-peer)",
  mentor: "var(--chart-mentor)",
  member_to_mentor: "var(--type-violet)",
  program_team: "var(--chart-lead)",
  member_to_program_team: "var(--type-technical)",
} as const satisfies Record<RaterType, string>;

/**
 * Categories without a fixed colour of their own (teams, competencies), in order; neighbours stay apart
 * for colour-blind readers too, and a longer list starts again. The same full tones in both themes; no
 * status colours (green/red mean better/worse).
 */
export const SERIES_COLORS = [
  "var(--type-progress)",
  "var(--type-self)",
  "var(--type-peer)",
  "var(--type-lead)",
  "var(--type-technical)",
  "var(--type-mentor)",
  "var(--type-violet)",
  "var(--chart-lead)",
] as const;

/** Opacity of the area under a line, the same on every chart. */
export const AREA_OPACITY = 0.2;

/**
 * A team keeps its colour on every chart, sprint and order: the colour comes from the team's id. Two
 * shown teams that would share one (more than eight teams) are told apart: the later id takes a free one.
 */
export function teamColors(teamIds: readonly (number | null)[]): Map<number | null, string> {
  const colors = new Map<number | null, string>();
  const used = new Set<string>();
  for (const id of [...new Set(teamIds)].sort((a, b) => (a ?? Infinity) - (b ?? Infinity))) {
    const own = SERIES_COLORS[Math.max(0, (id ?? 7) - 1) % SERIES_COLORS.length];
    const color = used.has(own) ? (SERIES_COLORS.find((candidate) => !used.has(candidate)) ?? own) : own;
    used.add(color);
    colors.set(id, color);
  }
  return colors;
}

/**
 * Two periods, sprints, teams or people side by side: first (older) and second. They are not evaluator
 * types, so neither tone is a RATER_COLORS main colour. The amber is a little darker so thin lines stay visible.
 */
export const COMPARE_COLORS = {
  first: "color-mix(in srgb, var(--type-lead) 85%, black)",
  second: "var(--type-violet)",
} as const;

/** Change of a score over time; always together with a sign or an arrow. */
export const DELTA_COLORS = {
  up: "var(--status-success-fg)",
  down: "var(--status-error-fg)",
  same: "var(--text-secondary)",
} as const;

/** The same change as a filled shape (bar, cell, line between two dots): softer than the text colour. */
export const DELTA_FILLS = {
  up: "color-mix(in srgb, var(--status-success-fg) 60%, var(--bg-surface))",
  down: "color-mix(in srgb, var(--status-error-fg) 60%, var(--bg-surface))",
  same: "var(--text-secondary)",
} as const;
