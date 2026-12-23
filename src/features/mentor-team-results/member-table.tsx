"use client";

// Mentorun ekip sonuçlarında üye tablosu ve satır çekmecesi (prototip PAGES.mekip + memberDrawer).
// Veri sunucuda kurulur (member-rows.ts). Değerlendirici sayısına göre puan gizlenmez (PO, 22 Aralık 2026).
import { X } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatScore } from "@/features/results/calculate-results";
import { formatSelfGap, SELF_GAP_LABELS } from "@/features/results/self-gap";
import { WeightBreakdown } from "@/features/results/weight-breakdown";
import { Radar, RadarLegend, type RadarSeries } from "@/components/ui-kit/radar";
import { ROW_LINK_ROW, ROW_STRETCH } from "@/components/ui-kit/row-link";
import { SlideOverDrawer } from "@/components/ui-kit/slide-over-drawer";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";

import type { MentorMemberRow, MemberPeer } from "./member-rows";

const EMPTY = "—";

function score(value: number | null) {
  return value === null ? <span className="text-[var(--text-secondary)]">{EMPTY}</span> : formatScore(value);
}

function memberInitials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr"))
    .join("");
  return letters || "?";
}

function PeerCell({ peer }: { peer: MemberPeer }) {
  if (peer.status === "none") return <span className="text-[var(--text-secondary)]">{EMPTY}</span>;
  return (
    <span className="tabular-nums">
      {formatScore(peer.score)}
      {peer.raterCount !== null && (
        <span className="text-sm text-[var(--text-secondary)]"> · {peer.raterCount} kişi</span>
      )}
    </span>
  );
}

function GapCell({ row }: { row: MentorMemberRow }) {
  if (row.selfGap === null) return <span className="text-[var(--text-secondary)]">{EMPTY}</span>;
  const { label, gap } = row.selfGap;
  const tone =
    label === "blindSpot"
      ? "text-[var(--text-primary)]"
      : label === "hiddenStrength"
        ? "text-[var(--status-success-fg)]"
        : "text-[var(--text-secondary)]";
  return (
    <span className={`text-sm font-semibold ${tone}`}>
      {label ? SELF_GAP_LABELS[label] : "Uyumlu"} · {formatSelfGap(gap)}
    </span>
  );
}

/** Çekmecedeki radar: Öz (kesikli), akran, mentor. */
export function memberRadarSeries(row: MentorMemberRow): RadarSeries[] {
  return [
    { name: "Öz", color: RATER_COLORS.self, dashed: true, values: row.competencies.map((c) => c.self) },
    { name: "Akran", color: RATER_COLORS.teammate, values: row.competencies.map((c) => c.teammate) },
    { name: "Mentor", color: RATER_COLORS.mentor, values: row.competencies.map((c) => c.mentor) },
  ];
}

export function MemberTable({
  members,
  periodLabel,
  footer,
}: {
  members: readonly MentorMemberRow[];
  periodLabel: string;
  /** Efe (23 Ara): the team average as the table's last row (cells only), instead of a second table. */
  footer?: React.ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = members.find((member) => member.id === openId) ?? null;
  const [hintRef, moreToTheRight] = useMoreToTheRight();

  return (
    <>
      {/* UI/UX review (23 Ara): on a phone the name column stays (sticky, design-rules §5) and a soft edge on
          the right shows that the table scrolls sideways, until its end is reached. */}
      <div ref={hintRef} className="relative">
        <Table>
          <TableHeader>
            <TableRow>
              {/* Phones: no avatar and a narrow name (two lines if long), so "Genel puan" shows without scrolling. */}
              <TableHead className="min-w-28 sm:min-w-40">Üye</TableHead>
              <TableHead numeric>Genel puan</TableHead>
              <TableHead>Öz</TableHead>
              <TableHead>Akran</TableHead>
              <TableHead>Mentor</TableHead>
              <TableHead>Öz farkı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((row) => (
              // Efe (23 Ara): the whole row opens the member's drawer through the name button; no chevron.
              <TableRow key={row.id} className={ROW_LINK_ROW}>
                <TableCell className="font-semibold">
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="hidden size-[26px] shrink-0 sm:grid place-items-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--avatar-katilimci)] text-[11px] font-semibold text-[var(--avatar-text)]"
                    >
                      {memberInitials(row.name)}
                    </span>
                    <button
                      type="button"
                      className={`${ROW_STRETCH} cursor-pointer max-w-36 text-left font-semibold whitespace-normal sm:max-w-none sm:whitespace-nowrap`}
                      aria-label={`${row.name} ayrıntısı`}
                      onClick={() => setOpenId(row.id)}
                    >
                      {row.name}
                    </button>
                  </span>
                </TableCell>
                <TableCell numeric>
                  <b>{score(row.overall)}</b>
                </TableCell>
                <TableCell>{score(row.self)}</TableCell>
                <TableCell>
                  <PeerCell peer={row.peer} />
                </TableCell>
                <TableCell>{score(row.mentor)}</TableCell>
                <TableCell>
                  <GapCell row={row} />
                </TableCell>
              </TableRow>
            ))}
            {footer ? (
              // One background for the whole row, the sticky name cell included (it reads --table-row-bg).
              <TableRow
                data-slot="team-average-row"
                className="bg-[var(--bg-muted)] [--table-row-bg:var(--bg-muted)]! hover:bg-[var(--bg-muted)]"
              >
                {footer}
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {moreToTheRight ? (
          <span
            aria-hidden="true"
            data-slot="scroll-hint"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[var(--bg-surface)] to-transparent"
          />
        ) : null}
      </div>

      <SlideOverDrawer open={open !== null} onClose={() => setOpenId(null)} labelledBy="member-drawer-title">
        {open && <MemberDetail row={open} periodLabel={periodLabel} onClose={() => setOpenId(null)} />}
      </SlideOverDrawer>
    </>
  );
}

/** Whether the table inside can still scroll to the right (for the edge hint). */
function useMoreToTheRight() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const scroller = ref.current?.querySelector<HTMLElement>("[data-slot=table-container]");
    if (!scroller) return;
    const update = () => setVisible(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1);
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  return [ref, visible] as const;
}

export function MemberDetail({
  row,
  periodLabel,
  onClose,
}: {
  row: MentorMemberRow;
  periodLabel: string;
  onClose?: () => void;
}) {
  const series = memberRadarSeries(row);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--avatar-katilimci)] text-lg font-semibold text-[var(--avatar-text)]"
        >
          {memberInitials(row.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="member-drawer-title" className="text-h3">
            {row.name}
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">{periodLabel}</p>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" size="icon" aria-label="Kapat" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      {row.competencies.length > 0 && (
        <>
          <Radar
            axes={row.competencies.map((c) => c.name)}
            series={series}
            label={`${row.name}: yetkinlik puanları; değerler aşağıda`}
          />
          <RadarLegend series={series} className="justify-center" />
        </>
      )}

      {row.weightBreakdown ? (
        <WeightBreakdown
          breakdown={row.weightBreakdown}
          headingId={`member-weight-${row.id}`}
          className="rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3"
        />
      ) : null}

      <ul className="grid gap-2">
        {row.competencies.map((c) => (
          <li
            key={c.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] px-3 py-2 text-sm"
          >
            <span className="font-semibold">{c.name}</span>
            <span className="tabular-nums">
              Öz <b>{c.self === null ? EMPTY : formatScore(c.self)}</b> · Akran{" "}
              <b>{c.teammate === null ? EMPTY : formatScore(c.teammate)}</b> · Mentor{" "}
              <b>{c.mentor === null ? EMPTY : formatScore(c.mentor)}</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
