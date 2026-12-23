// US 9.2.2: mentorun ekip envanter gelişimi ekranı (T9.2.2-01 üye bazında, T9.2.2-02 bölüm karşılaştırması).
// Server Component: iterasyon, görünüm ve bölüm seçimi bağlantı ve GET formuyla yapılır.
// Tasarım: ekran taslağı (US 9.2.2 tuvali, PO onayı 17 Aralık) ve docs/design/design-rules.md.
import Link from "next/link";
import { ChevronDown, ClipboardList, TrendingDown, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";

import { GapChart, ScorePairChart } from "@/components/inventory-progress-charts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatScore } from "@/features/results/calculate-results";
import { BrowserTabs } from "@/components/ui-kit/browser-tabs";
import { InfoTip } from "@/components/ui-kit/info-tip";
import { PageHeader } from "@/components/ui-kit/page-header";
import { ROW_ACTION, ROW_LINK_ROW, RowLink } from "@/components/ui-kit/row-link";
import { PeriodSelect } from "@/components/ui-kit/period-select";
import { cn } from "@/lib/utils";

import {
  compareSection,
  type MemberProgress,
  type RankedMember,
  type TeamProgress,
} from "./inventory-progress";
import { INVENTORY_PROGRESS_MESSAGES, type GroupOption, type InventoryProgressPageData } from "./load-inventory-progress";
import { memberDetailHref, teamProgressHref } from "./paths";
import { EMPTY_CELL, GapValue, MemberAvatar } from "./progress-parts";
import { TeamOverview } from "./team-overview";

export const SCORE_NOTE =
  "Yalnızca sonucu yayımlanmış envanterler gösterilir. Puanlar 1–5 ölçeğindedir; fark, bitiş puanı eksi başlangıç puanıdır ve yalnızca iki envanterde de cevaplanan sorulardan hesaplanır.";

const STATUS_NOTES: Record<Exclude<MemberProgress["status"], "compared">, string> = {
  no_end: "Bitiş envanteri sonucu yok",
  no_baseline: "Başlangıç envanteri sonucu yok",
  not_comparable: "Karşılaştırılabilir soru yok",
};

type View = "members" | "sections";

const TITLE = "Envanter gelişimi";

export function InventoryProgressView({
  data,
  view,
  sectionParam,
}: {
  data: InventoryProgressPageData;
  view: View;
  sectionParam: string | null;
}) {
  if (data.selected === null || data.progress === null) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={TITLE} />
        <EmptyState
          icon={<ClipboardList />}
          role="status"
          title="Gösterilecek envanter sonucu yok"
          description={INVENTORY_PROGRESS_MESSAGES.noResults}
        />
      </div>
    );
  }

  const { selected, progress } = data;

  return (
    <div className="flex flex-col gap-6">
      {/* Efe (23 Ara, rol revizesi): no description; the team and period show in the "Dönem" select, the score
          note in the (i) next to the title, the two views as browser tabs at the top. */}
      <PageHeader
        title={
          <>
            {TITLE}
            <InfoTip text={SCORE_NOTE} />
          </>
        }
        actions={<GroupPicker groups={data.groups} selected={selected} view={view} />}
      />
      <BrowserTabs label="Görünüm" current={view} tabs={viewTabs(selected.key)}>
        <div className="flex flex-col gap-6">
          <TeamOverview progress={progress} />
          {view === "members" ? (
            <MemberCards progress={progress} groupKey={selected.key} />
          ) : (
            <SectionComparisonPanel progress={progress} groupKey={selected.key} sectionParam={sectionParam} />
          )}
        </div>
      </BrowserTabs>
    </div>
  );
}

function GroupPicker({ groups, selected, view }: { groups: GroupOption[]; selected: GroupOption; view: View }) {
  return (
    <PeriodSelect
      label="Dönem"
      selectedId={selected.key}
      options={groups.map((group) => ({
        id: group.key,
        label: group.label,
        // The team (left out of the label when there is one team) as the second line.
        description: group.teamName,
        href: teamProgressHref(group.key, { sectionView: view === "sections" }),
      }))}
    />
  );
}

/** "Üye bazında" / "Bölüm karşılaştırması" as browser tabs at the top (UI/UX review, Efe 23 Ara). */
function viewTabs(groupKey: string) {
  return [
    { key: "members", label: "Üye bazında", href: teamProgressHref(groupKey) },
    { key: "sections", label: "Bölüm karşılaştırması", href: teamProgressHref(groupKey, { sectionView: true }) },
  ];
}

function MemberCards({ progress, groupKey }: { progress: TeamProgress; groupKey: string }) {
  return (
    <section aria-labelledby="inventory-progress-members" className="flex flex-col gap-4">
      <h2 id="inventory-progress-members" className="text-h3">
        Üyeler
      </h2>
      <ul className="grid gap-5 xl:grid-cols-2">
        {progress.members.map((member) => (
          <li key={member.participantId}>
            <MemberCard member={member} groupKey={groupKey} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemberCard({ member, groupKey }: { member: MemberProgress; groupKey: string }) {
  const headingId = `member-${member.participantId}`;
  return (
    // Efe (23 Ara): the whole card opens the member's detail; no "Ayrıntıyı gör →".
    <Card className={cn("h-full transition-colors hover:border-[var(--accent-default)]", ROW_LINK_ROW)}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MemberAvatar initials={member.initials} />
          <CardTitle as="h3" id={headingId}>
            <RowLink href={memberDetailHref(member.participantId, groupKey)} aria-label={`${member.name}: ayrıntı`}>
              {member.name}
            </RowLink>
          </CardTitle>
        </div>
        {member.status === "compared" ? (
          <span className="inline-flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            Ortalama fark <GapValue gap={member.averageGap} />
          </span>
        ) : (
          <StatusMessage variant="warning">{STATUS_NOTES[member.status]}</StatusMessage>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ScorePairChart
          label={`${member.name} için bölüm bazında başlangıç ve bitiş puanları; ayrıntılar tabloda`}
          rows={member.sections.map((cell) => ({ name: cell.section, baseline: cell.baseline, end: cell.end }))}
        />
        <details className={cn(ROW_ACTION, "group")}>
          {/* Efe (23 Ara, "butonları düzenle"): what opens in place is an outline button with a chevron. */}
          <summary
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden",
            )}
          >
            Tablo olarak göster
            <ChevronDown aria-hidden="true" className="transition-transform group-open:rotate-180" />
          </summary>
          <MemberTable member={member} />
        </details>
      </CardContent>
    </Card>
  );
}

function ScoreCell({ score }: { score: number | null }) {
  if (score === null) return <span className="text-[var(--text-secondary)]">{EMPTY_CELL}</span>;
  return <span className="tabular-nums">{formatScore(score)}</span>;
}

function MemberTable({ member }: { member: MemberProgress }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Bölüm</TableHead>
          <TableHead scope="col" className="text-right">
            Başlangıç (1–5)
          </TableHead>
          <TableHead scope="col" className="text-right">
            Bitiş (1–5)
          </TableHead>
          <TableHead scope="col" className="text-right">
            Fark
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {member.sections.map((cell) => (
          <TableRow key={cell.section}>
            <TableHead scope="row" className="font-normal">
              {cell.section}
            </TableHead>
            <TableCell className="text-right">
              <ScoreCell score={cell.baseline} />
            </TableCell>
            <TableCell className="text-right">
              <ScoreCell score={cell.end} />
            </TableCell>
            <TableCell className="text-right">
              <GapValue gap={cell.gap} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SectionComparisonPanel({
  progress,
  groupKey,
  sectionParam,
}: {
  progress: TeamProgress;
  groupKey: string;
  sectionParam: string | null;
}) {
  const sectionNames = progress.sections.map((section) => section.section);
  const section =
    sectionNames.find((name) => name === sectionParam) ?? progress.bestSections[0]?.section ?? sectionNames[0];
  if (!section) return null;
  const comparison = compareSection(progress, section);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="inventory-progress-section">
        <h2 id="inventory-progress-section" className="text-h3">
          Bölüm
        </h2>
        <nav aria-label="Bölüm seçimi" className="flex flex-wrap gap-2">
          {sectionNames.map((name) => (
            <Link
              scroll={false}
              key={name}
              href={teamProgressHref(groupKey, { sectionView: true, section: name })}
              aria-current={name === section ? "page" : undefined}
              className={cn(
                "inline-flex h-[34px] items-center rounded-[var(--radius-button)] border px-3 text-sm font-medium transition-colors",
                name === section
                  ? "border-[var(--bg-inverse)] bg-[var(--bg-inverse)] font-semibold text-[var(--text-on-inverse)]"
                  : "border-[var(--border-card)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] shadow-[var(--shadow-rest)] hover:border-[color-mix(in_srgb,var(--accent-default)_55%,var(--border-card))] hover:bg-[var(--accent-subtle)] hover:text-[var(--text-primary)]",
              )}
            >
              {name}
            </Link>
          ))}
        </nav>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <HighlightCard
          title="En çok gelişen"
          icon={<TrendingUp className="size-5 text-[var(--status-success-fg)]" aria-hidden="true" />}
          members={comparison.mostImproved}
          emptyText="Bu bölümde gelişen üye yok."
        />
        <HighlightCard
          title="En çok gerileyen"
          icon={<TrendingDown className="size-5 text-[var(--status-error-fg)]" aria-hidden="true" />}
          members={comparison.mostDeclined}
          emptyText="Bu bölümde gerileyen üye yok."
        />
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle as="h2">{section}: üyelerin farkı</CardTitle>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">
            {comparison.ranked.length} / {progress.members.length} üye karşılaştırıldı
          </p>
        </CardHeader>
        <CardContent>
          {comparison.ranked.length > 0 ? (
            <GapChart
              label={`${section} bölümünde üyelerin başlangıç ile bitiş arasındaki farkı, büyükten küçüğe; ayrıntılar tabloda`}
              rows={comparison.ranked.map((member) => ({ name: member.name, gap: member.gap }))}
            />
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">Bu bölümde karşılaştırılabilen üye yok.</p>
          )}
        </CardContent>
      </Card>

      {comparison.excluded.length > 0 ? (
        <section
          aria-labelledby="inventory-progress-excluded"
          className="flex flex-col gap-3 rounded-[var(--radius-card)] border-[1.5px] border-dashed border-[var(--border-strong)] p-5"
        >
          <h2 id="inventory-progress-excluded" className="text-h3">
            Sıralamaya girmeyenler
          </h2>
          <ul className="flex flex-col gap-2">
            {comparison.excluded.map((member) => (
              <li key={member.participantId} className="flex flex-wrap gap-x-2 text-sm">
                <span className="font-semibold">{member.name}</span>
                <span className="text-[var(--text-secondary)]">{member.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {comparison.ranked.length > 0 ? (
        <section aria-labelledby="inventory-progress-table" className="flex flex-col gap-3">
          <h2 id="inventory-progress-table" className="text-h3">
            Tablo
          </h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Üye</TableHead>
                  <TableHead scope="col" className="text-right">
                    Başlangıç (1–5)
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Bitiş (1–5)
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Fark
                  </TableHead>
                  <TableHead scope="col" className="text-right">
                    Karşılaştırılan soru
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparison.ranked.map((member) => (
                  // The whole row opens the member (RowLink rule, Efe 23 Ara); no underlined name link.
                  <TableRow key={member.participantId} className={ROW_LINK_ROW}>
                    <TableHead scope="row" className="font-semibold">
                      <RowLink href={memberDetailHref(member.participantId, groupKey)}>{member.name}</RowLink>
                    </TableHead>
                    <TableCell className="text-right">
                      <ScoreCell score={member.baseline} />
                    </TableCell>
                    <TableCell className="text-right">
                      <ScoreCell score={member.end} />
                    </TableCell>
                    <TableCell className="text-right">
                      <GapValue gap={member.gap} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{member.comparedQuestions}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function HighlightCard({
  title,
  icon,
  members,
  emptyText,
}: {
  title: string;
  icon: ReactNode;
  members: RankedMember[];
  emptyText: string;
}) {
  return (
    <Card className="gap-3 px-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
        {icon}
        {title}
      </h2>
      {members.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {members.map((member) => (
            <li key={member.participantId} className="flex flex-col gap-0.5">
              <span className="font-heading text-h3 font-semibold">{member.name}</span>
              <span className="inline-flex flex-wrap items-center gap-2 text-sm tabular-nums">
                {formatScore(member.baseline)} → {formatScore(member.end)}
                <GapValue gap={member.gap} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

