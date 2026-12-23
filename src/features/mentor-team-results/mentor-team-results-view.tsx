// Mentorun ekip sonuçları ekranı (US 6.1.1). Prototip: PAGES.mekip.
// Server Component: dönem seçimi düz bir GET formundaki çiplerle yapılır (?donem=<id>).
// Ekip özeti get_mentor_team_scores'tan; üye satırları ve çekmece US 7.3.1 okumalarından (member-rows.ts).
// Üye verisi okunamazsa tabloda yalnız ekip ortalaması gösterilir.
import { Eye, Info, Star, UserCheck, Users } from "lucide-react";

import { PrintButton } from "@/components/print-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatScore } from "@/features/results/calculate-results";
import { formatSelfGap, SELF_GAP_LABELS } from "@/features/results/self-gap";
import { KpiCard } from "@/components/ui-kit/kpi-card";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PeriodSelect } from "@/components/ui-kit/period-select";

import { MENTOR_TEAM_RESULTS_MESSAGES, type MentorTeamResultsPageData } from "./load-mentor-team-results";
import { MENTOR_TEAM_RATER_TYPES, type MentorTeamCell, type MentorTeamRaterType } from "./mentor-team-scores";
import { countMemberGapLabels } from "./member-rows";
import { MemberTable } from "./member-table";
import { countSelfGapLabels, teamSelfGap } from "./team-self-gap";

export const PERIOD_PARAM = "donem";

const EMPTY_CELL = "—";
const SCALE = "(1–5)";
const TITLE = "Ekip sonuçları";

const TYPE_LABELS: Record<MentorTeamRaterType, string> = {
  self: "Öz",
  teammate: "Akran",
  mentor: "Mentor",
};

function ScoreCell({ score }: { score: number | null }) {
  if (score === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  return <span className="tabular-nums">{formatScore(score)}</span>;
}

/** Akran hücresi: puan ve kişi sayısı; puan yoksa "—". */
function PeerCell({ cell }: { cell: MentorTeamCell }) {
  if (cell.score === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  return (
    <span className="tabular-nums">
      {formatScore(cell.score)}{" "}
      <span className="text-sm text-[var(--text-secondary)]">· {cell.participantCount} kişi</span>
    </span>
  );
}

function SelfGapText({ cells }: { cells: { self: MentorTeamCell; teammate: MentorTeamCell; mentor: MentorTeamCell } }) {
  const gap = teamSelfGap(cells);
  if (gap === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  const label = gap.label ? SELF_GAP_LABELS[gap.label] : "Uyumlu";
  const tone =
    gap.label === "blindSpot"
      ? "text-[var(--text-primary)]"
      : gap.label === "hiddenStrength"
        ? "text-[var(--status-success-fg)]"
        : "text-[var(--text-secondary)]";
  return (
    <span className={`text-sm font-semibold ${tone}`}>
      {label} · {formatSelfGap(gap.gap)}
    </span>
  );
}

export function MentorTeamResultsView({ data }: { data: MentorTeamResultsPageData }) {
  if (data.selectedPeriod === null || data.view === null) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={TITLE} />
        <EmptyState
          icon={<Users />}
          role="status"
          title="Gösterilecek ekip sonucu yok"
          description={MENTOR_TEAM_RESULTS_MESSAGES.noPublishedPeriods}
        />
      </div>
    );
  }

  const selectedId = data.selectedPeriod.id;
  const { view } = data;
  const members = data.members ?? null;
  const hasMembers = members !== null && members.length > 0;
  // Prototip: kör nokta / gizli güç üye sayısıdır. Üye verisi yoksa ekip ortalamasındaki yetkinlik sayısı.
  const labels = hasMembers ? countMemberGapLabels(members) : countSelfGapLabels(view);
  const labelNote = hasMembers ? "üye" : "yetkinlik · ekip ortalamasında";

  // Team average row: the last row of the members table (or the only row without members).
  const teamAverageCells = (
    <>
      <TableCell className="font-semibold">Ekip ortalaması</TableCell>
      <TableCell numeric>
        <b>
          <ScoreCell score={view.overall.score} />
        </b>
      </TableCell>
      <TableCell>
        <ScoreCell score={view.byType.self.score} />
      </TableCell>
      <TableCell>
        <PeerCell cell={view.byType.teammate} />
      </TableCell>
      <TableCell>
        <ScoreCell score={view.byType.mentor.score} />
      </TableCell>
      <TableCell>
        <SelfGapText cells={view.byType} />
      </TableCell>
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={TITLE}
        // The action area spans the row so PDF can sit on the right (period on the left).
        className="[&>div]:flex-1 [&>div]:basis-72"
        // Efe (23 Ara, rol revizesi): no description; the chosen period shows in the "Dönem" select.
        actions={
          // Efe (23 Ara, UI/UX incelemesi): the period on the left, PDF on the right.
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            {/* Efe (23 Ara): this page's buttons a little more visible (stronger edge, muted fill); the shared
                components stay as they are, the trigger is reached from here. */}
            <PeriodSelect
              label="Dönem"
              className="[&_button]:border-[var(--border-strong)] [&_button]:bg-[var(--bg-muted)]/50"
              selectedId={selectedId}
              options={data.periods.map((period) => ({
                id: period.id,
                label: period.label,
                href: `?${new URLSearchParams({ [PERIOD_PARAM]: period.id })}`,
              }))}
            />
            <PrintButton className="border-[var(--border-strong)] bg-[var(--bg-muted)]/50" />
          </div>
        }
      />

      {/* Efe (23 Ara, UI/UX incelemesi): the four summary cards 2 × 2 on a phone. */}
      <section className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4" aria-label="Ekip özeti">
        <KpiCard
          label={`Ekip ortalaması ${SCALE}`}
          icon={<Users />}
          tone="accent"
          value={view.overall.score === null ? EMPTY_CELL : formatScore(view.overall.score)}
        />
        <KpiCard
          label="Üye"
          icon={<UserCheck />}
          tone="info"
          value={hasMembers ? members.length : view.overall.score === null ? EMPTY_CELL : view.overall.participantCount}
          hint={hasMembers ? undefined : view.overall.score === null ? undefined : "Puanı hesaplanan"}
        />
        <KpiCard
          label="Kör nokta"
          icon={<Eye />}
          tone="error"
          value={labels === null ? EMPTY_CELL : labels.blindSpot}
          hint={labels === null ? undefined : labelNote}
        />
        <KpiCard
          label="Gizli güç"
          icon={<Star />}
          tone="success"
          value={labels === null ? EMPTY_CELL : labels.hiddenStrength}
          hint={labels === null ? undefined : labelNote}
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Üyeler</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {hasMembers ? (
            <MemberTable members={members} periodLabel={data.selectedPeriod.label} footer={teamAverageCells} />
          ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{hasMembers ? "Ekip" : "Üye"}</TableHead>
                <TableHead numeric>Genel puan</TableHead>
                {MENTOR_TEAM_RATER_TYPES.map((type) => (
                  <TableHead key={type}>{TYPE_LABELS[type]}</TableHead>
                ))}
                <TableHead>Öz farkı</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>{teamAverageCells}</TableRow>
              {!hasMembers && (
                <TableRow>
                  <TableCell colSpan={6} className="text-sm text-[var(--text-secondary)]">
                    {members === null
                      ? "Üye bazlı sonuçlar okunamadı; ekip ortalaması gösteriliyor."
                      : "Bu dönemde sonucu olan üye yok."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Yetkinlik puanları</CardTitle>
        </CardHeader>
        <CardContent>
          {view.competencies.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">Bu dönem için yetkinlik sonucu yok.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 bg-[var(--bg-card)]">Yetkinlik</TableHead>
                  <TableHead numeric>Puan {SCALE}</TableHead>
                  {MENTOR_TEAM_RATER_TYPES.map((type) => (
                    <TableHead key={type} numeric>
                      {TYPE_LABELS[type]}
                    </TableHead>
                  ))}
                  <TableHead>Öz farkı</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.competencies.map((competency) => (
                  <TableRow key={competency.id}>
                    <TableCell className="sticky left-0 bg-[var(--bg-surface)] font-semibold">
                      {competency.name}
                    </TableCell>
                    <TableCell numeric>
                      <ScoreCell score={competency.score.score} />
                    </TableCell>
                    <TableCell numeric>
                      <ScoreCell score={competency.self.score} />
                    </TableCell>
                    <TableCell numeric>
                      <ScoreCell score={competency.teammate.score} />
                    </TableCell>
                    <TableCell numeric>
                      <ScoreCell score={competency.mentor.score} />
                    </TableCell>
                    <TableCell>
                      <SelfGapText cells={competency} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[color-mix(in_srgb,var(--accent-default)_45%,var(--border-card))] bg-[var(--accent-subtle)] p-3.5 text-sm text-[var(--accent-text)]">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Puanı olmayan değerlendirme sıfır sayılmaz.{" "}
          {hasMembers && members.some((member) => member.weightBreakdown)
            ? "Öz farkı, dönemin akran ve mentor ağırlıklarıyla hesaplanır."
            : "Öz farkı burada akran ve mentorun eşit ağırlıklı ortalamasıyla hesaplanır."}
        </span>
      </p>
    </div>
  );
}
