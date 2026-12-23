// Mentorun "Genel bakış" sayfası (Efe, 23 Ara: "yan menüye genel bakış ekler misin, program ekibi sayfasındaki
// grafikleri taklit edebilirsin"). Düzen program ekibinin Genel bakış'ıyla aynı: üstte dört kart, ortada iki
// grafik, altta ayrıntılar. Veri yalnız mentorun zaten açabildiği sayfaların okuyucularından gelir.
import type * as React from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Delta } from "@/components/ui-kit/change-bars";
import { FilterSelect } from "@/components/ui-kit/filter-select";
import { LinkButton } from "@/components/ui-kit/link-button";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PeriodSelect } from "@/components/ui-kit/period-select";
import { ScoreBar } from "@/components/ui-kit/score-bar";
import type { FormsSummary } from "@/features/participant-overview/overview";
import { formatScore } from "@/features/results/calculate-results";
import { sprintChoiceLabel } from "@/features/results/program-name";
import type { ActionResult } from "@/lib/action-result";
import { RATER_COLORS } from "@/lib/ui-kit/chart-colors";

import {
  memberChanges,
  scoreChange,
  teamOptions,
  teamTrend,
  type InventorySummary,
  type NextForm,
  type TeamSnapshot,
} from "./mentor-overview";
import { NextFormsCard } from "./next-forms-card";
import { TeamTrendCard } from "./team-trend-card";

export const MENTOR_OVERVIEW_PATH = "/mentor-genel-bakis";
export const PERIOD_PARAM = "donem";

export type MentorTeamOverview = {
  /** Published team periods, newest first. */
  periods: readonly {
    id: string;
    label: string;
    teamId?: number | null;
    teamName?: string | null;
  }[];
  /** The selected period first in `trend`'s last place; null without a published period. */
  current: TeamSnapshot | null;
  previous: TeamSnapshot | null;
  /** The selected period and the ones before it, oldest first. */
  trend: readonly TeamSnapshot[];
};

export type MentorOverviewProps = {
  forms: ActionResult<FormsSummary | null>;
  /** The first forms still to fill (Sıradaki formların). */
  next: ActionResult<{ forms: NextForm[]; more: number }>;
  team: ActionResult<MentorTeamOverview>;
  inventory: ActionResult<InventorySummary | null>;
};

const TYPE_ROWS = [
  { key: "self", label: "Öz" },
  { key: "teammate", label: "Akran" },
  { key: "mentor", label: "Mentor (sen)" },
] as const;

export function MentorOverviewView({
  forms,
  next,
  team,
  inventory,
}: MentorOverviewProps) {
  const teamData = team.ok ? team.data : null;
  const current = teamData?.current ?? null;
  const previous = teamData?.previous ?? null;
  const periodSelect =
    teamData && current && teamData.periods.length > 0 ? (
      <PeriodSelect
        label="Dönem"
        selectedId={current.periodId}
        options={teamData.periods.map((period) => ({
          id: period.id,
          label: sprintChoiceLabel(period.label),
          href: `?${new URLSearchParams({ [PERIOD_PARAM]: period.id })}`,
        }))}
      />
    ) : null;

  const teams = teamData ? teamOptions(teamData.periods) : [];
  const currentTeamId =
    teamData?.periods.find((period) => period.id === current?.periodId)
      ?.teamId ?? null;
  const teamPicker =
    teams.length > 1 ? (
      <FilterSelect
        label="Ekip"
        selectedValue={String(currentTeamId)}
        options={teams.map((team) => ({
          value: String(team.teamId),
          label: team.name,
          href: `?${new URLSearchParams({ [PERIOD_PARAM]: team.newestPeriodId })}`,
        }))}
      />
    ) : null;

  return (
    <section
      className="flex w-full flex-col gap-6"
      aria-labelledby="mentor-overview-heading"
    >
      <PageHeader
        title="Genel bakış"
        titleId="mentor-overview-heading"
        actions={periodSelect}
      />

      {/* Efe (23 Ara, "çok fazla boşluk"): cards in a row are the same height (no items-start) and fill it. */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <FormsCard forms={forms} />
        <NextFormsCard next={next} summary={forms.ok ? forms.data : null} />
        <InventoryCard inventory={inventory} />
      </div>

      {/* Efe (23 Ara): "Yeni ne var?" left the page (the bell has the notifications). The team's line and the
          types on the left, the members table on the right: the two columns are about the same height. */}
      {current ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <TeamTrendCard
              teamPicker={teamPicker}
              trend={teamTrend(teamData?.trend ?? [])}
              teamResultsHref={`/ekip-sonuclarim?${new URLSearchParams({ [PERIOD_PARAM]: current.periodId })}`}
            />
            <TypesCard current={current} previous={previous} />
          </div>
          <MembersCard current={current} previous={previous} />
        </div>
      ) : (
        <MembersCard current={current} previous={previous} />
      )}
    </section>
  );
}

function ErrorText({ message }: { message: string }) {
  return <StatusMessage variant="error">{message}</StatusMessage>;
}

function FormsCard({ forms }: { forms: ActionResult<FormsSummary | null> }) {
  const summary = forms.ok ? forms.data : null;
  const days = summary?.daysLabel?.replace(/ gün var$/, " gün kaldı") ?? null;
  // Participant A4 pattern (Efe, 23 Ara): the headline is the title, a thin bar and the big percent on one
  // line, then "9/10 form tamam · 18 gün kaldı"; nothing empty in the middle.
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader>
        <CardTitle as="h2" className="text-base">
          {summary ? summary.headline : "Değerlendirmelerim"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {!forms.ok ? (
          <ErrorText message={forms.message} />
        ) : summary ? (
          <>
            <div className="flex items-center gap-4">
              <MeterBar
                percent={summary.percent}
                label="Gönderdiğin formların oranı"
                className="overview-meter-rise min-w-0 flex-1"
              />
              <span className="font-heading text-display leading-none font-semibold tabular-nums">
                %{summary.percent}
              </span>
            </div>
            <p className="text-sm text-[var(--text-secondary)] tabular-nums">
              {[`${summary.done}/${summary.total} form tamam`, days]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {/* Per type, as on the participant's card: the row's height is used for something. */}
            {summary.types.length > 0 ? (
              <ul className="flex flex-col gap-2 border-t border-[var(--border-default)] pt-3">
                {summary.types.map((type) => (
                  <li
                    key={type.relation}
                    className="flex items-center gap-2 text-sm"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full"
                      style={{ background: RATER_COLORS[type.relation] }}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {type.label}
                    </span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {type.done}/{type.total}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-[var(--text-secondary)]">
            Şu an doldurman gereken form yok.
          </p>
        )}
        <div className="mt-auto pt-1">
          <LinkButton href="/degerlendirmelerim" arrow>
            Formlara git
          </LinkButton>
        </div>
      </CardContent>
    </Card>
  );
}

function InventoryCard({
  inventory,
}: {
  inventory: ActionResult<InventorySummary | null>;
}) {
  const data = inventory.ok ? inventory.data : null;
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader>
        <CardTitle as="h2" className="text-base">
          Envanter gelişimi
        </CardTitle>
        {data ? (
          <>
            <p className="font-heading text-display font-semibold tabular-nums">
              {data.teamAverageGap === null ? (
                "—"
              ) : (
                <Delta value={data.teamAverageGap} className="text-[length:var(--font-size-display)]" />
              )}
            </p>
            <CardDescription className="tabular-nums">
              Ekip ortalama farkı · {data.comparedMemberCount}/
              {data.memberCount} üye
            </CardDescription>
          </>
        ) : inventory.ok ? (
          <CardDescription>Yayımlanmış envanter sonucu yok.</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="mt-auto flex flex-col gap-3">
        {!inventory.ok ? <ErrorText message={inventory.message} /> : null}
        {data && data.bestSections.length > 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            En çok gelişen: {data.bestSections.join(", ")}
          </p>
        ) : null}
        <LinkButton href="/envanter-gelisimi" arrow>
          Envanter gelişimi
        </LinkButton>
      </CardContent>
    </Card>
  );
}

function TypesCard({
  current,
  previous,
}: {
  current: TeamSnapshot;
  previous: TeamSnapshot | null;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">Değerlendirme türleri</CardTitle>
        <CardDescription>
          Ekip ortalaması · {sprintChoiceLabel(current.label)}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {TYPE_ROWS.map((row) => {
          const change = scoreChange(current[row.key], previous?.[row.key]);
          return (
            <ScoreBar
              key={row.key}
              label={row.label}
              score={current[row.key]}
              color={RATER_COLORS[row.key]}
              layout="stacked"
              rise
              trailing={change !== null ? <Delta value={change} /> : null}
            />
          );
        })}
        <div>
          <LinkButton
            href={`/ekip-sonuclarim?${new URLSearchParams({ [PERIOD_PARAM]: current.periodId })}`}
            arrow
          >
            Ekip sonuçları
          </LinkButton>
        </div>
      </CardContent>
    </Card>
  );
}

function MembersCard({
  current,
  previous,
}: {
  current: TeamSnapshot | null;
  previous: TeamSnapshot | null;
}) {
  const members = current?.members ?? null;
  const changes = members
    ? memberChanges(members, previous?.members ?? null)
    : new Map<string, number | null>();
  // No column of dashes: shown only when at least one member has a change against the period before.
  const hasChanges = [...changes.values()].some((change) => change !== null);
  const sorted = members
    ? [...members].sort(
        (a, b) =>
          (b.overall ?? -1) - (a.overall ?? -1) ||
          a.name.localeCompare(b.name, "tr"),
      )
    : [];
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle as="h2">Üyeler</CardTitle>
        {current ? (
          <LinkButton
            href={`/ekip-sonuclarim?${new URLSearchParams({ [PERIOD_PARAM]: current.periodId })}`}
            arrow
          >
            Ekip sonuçları
          </LinkButton>
        ) : null}
      </CardHeader>
      <CardContent>
        {sorted.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            {current
              ? "Üye sonuçları okunamadı."
              : "Yayımlanmış ekip sonucu yok."}
          </p>
        ) : (
          <Table aria-label="Üyelerin genel puanı">
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-40">Üye</TableHead>
                <TableHead numeric>Genel puan</TableHead>
                {hasChanges ? <TableHead numeric>Değişim</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((member) => {
                const change = changes.get(member.id) ?? null;
                return (
                  <TableRow key={member.id}>
                    <TableCell className="font-semibold whitespace-nowrap">
                      {member.name}
                    </TableCell>
                    <TableCell numeric>
                      {member.overall === null
                        ? "—"
                        : formatScore(member.overall)}
                    </TableCell>
                    {hasChanges ? (
                      <TableCell numeric>
                        {change === null ? (
                          <span className="text-[var(--text-secondary)]">
                            —
                          </span>
                        ) : (
                          <Delta value={change} />
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
