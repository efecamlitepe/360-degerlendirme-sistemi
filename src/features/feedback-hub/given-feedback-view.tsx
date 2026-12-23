// Server Component for the "Verdiğim geri bildirimler" tab (evaluations I give to others).
import { ClipboardList, SearchX } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROW_LINK_ROW, RowLink } from "@/components/ui-kit/row-link";
import { SoftGetForm } from "@/components/ui-kit/soft-get-form";
import { formatIstanbulEdge } from "@/features/period/date-time";
import {
  ASSIGNMENT_STATUS_META,
  PERIOD_STATUS_META,
} from "@/lib/status-labels";
import {
  SEGMENTED_RAIL_CLASS,
  segmentedButtonClass,
} from "@/lib/ui-kit/segmented";

import {
  ALL_TEAMS_VALUE,
  buildGivenFeedbackHref,
  type GivenFeedbackData,
  type GivenStatusFilter,
  TEAM_PARAM,
} from "./given-feedback";
import { TypeHeaderFilter } from "./type-header-filter";

export function GivenFeedbackView({ data }: { data: GivenFeedbackData }) {
  const { selectedPeriod, params, counts, items } = data;

  if (!selectedPeriod) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        titleAs="h2"
        title="Atanmış değerlendirme görevi yok"
        description="Başkalarına yapmanız gereken açık veya geçmiş bir değerlendirme görevi bulunmuyor."
      />
    );
  }

  const statusTabs: { value: GivenStatusFilter; label: string; count: number }[] = [
    { value: "all", label: "Tümü", count: counts.total },
    { value: "pending", label: ASSIGNMENT_STATUS_META.pending.label, count: counts.pending },
    { value: "draft", label: ASSIGNMENT_STATUS_META.draft.label, count: counts.draft },
    { value: "completed", label: ASSIGNMENT_STATUS_META.completed.label, count: counts.completed },
  ];

  const periodBadge = PERIOD_STATUS_META[selectedPeriod.status];

  const hasFilters =
    params.typeFilter !== "all" ||
    params.statusFilter !== "all" ||
    params.searchQuery !== "";

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {selectedPeriod.sprintName ? (
                <Badge variant="neutral">{selectedPeriod.sprintName}</Badge>
              ) : null}
              <Badge variant={periodBadge.variant} className={periodBadge.className}>
                {selectedPeriod.statusLabel}
              </Badge>
            </div>
            <p className="font-heading text-h3 font-semibold text-[var(--text-primary)]">
              {selectedPeriod.title}
            </p>
            <p className="text-sm text-[var(--text-secondary)] tabular-nums">
              Son tarih: {formatIstanbulEdge(selectedPeriod.endsAt, "end")}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Başkalarına yaptığım değerlendirmeler</CardTitle>
          <CardDescription className="tabular-nums">
            {counts.total} atanan görev • {counts.pending}{" "}
            {ASSIGNMENT_STATUS_META.pending.label.toLocaleLowerCase("tr")} • {counts.draft}{" "}
            {ASSIGNMENT_STATUS_META.draft.label.toLocaleLowerCase("tr")} • {counts.completed}{" "}
            {ASSIGNMENT_STATUS_META.completed.label.toLocaleLowerCase("tr")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <SoftGetForm
            action="/geri-bildirimler"
            role="search"
            aria-label="Görev filtreleri"
            className="flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="gorunum" value="verilen" />
            <input type="hidden" name="degerlendirme" value={selectedPeriod.id} />
            {params.allTeams ? <input type="hidden" name={TEAM_PARAM} value={ALL_TEAMS_VALUE} /> : null}
            {params.typeFilter !== "all" ? (
              <input type="hidden" name="tur" value={params.typeFilter} />
            ) : null}
            {params.statusFilter !== "all" ? (
              <input type="hidden" name="durum" value={params.statusFilter} />
            ) : null}

            <div className="min-w-52 flex-1 space-y-1.5 sm:max-w-xs">
              <label htmlFor="given-search" className="block text-sm font-semibold">
                Kişi ara
              </label>
              <Input
                key={params.searchQuery}
                id="given-search"
                name="ara"
                type="search"
                defaultValue={params.searchQuery}
                placeholder="Ad soyad yazın"
              />
            </div>

            <Button type="submit" variant="secondary">
              Filtrele
            </Button>

            {hasFilters ? (
              <Link
                href={buildGivenFeedbackHref({ periodId: selectedPeriod.id, allTeams: params.allTeams })}
                className={buttonVariants({ variant: "ghost" })}
              >
                Temizle
              </Link>
            ) : null}
          </SoftGetForm>

          <nav aria-label="Görev durumu" className={SEGMENTED_RAIL_CLASS}>
            {statusTabs.map((tab) => {
              const selected = params.statusFilter === tab.value;
              return (
                <Link
                  key={tab.value}
                  href={buildGivenFeedbackHref({
                    ...params,
                    periodId: selectedPeriod.id,
                    statusFilter: tab.value,
                  })}
                  scroll={false}
                  aria-current={selected ? "page" : undefined}
                  className={segmentedButtonClass(selected)}
                >
                  {tab.label} ({tab.count})
                </Link>
              );
            })}
          </nav>

          <Table>
            <TableCaption className="sr-only">
              Başkalarına yaptığım değerlendirmeler
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Değerlendirilen</TableHead>
                <TableHead scope="col">Dönemdeki ekip</TableHead>
                <TableHead scope="col">
                  <TypeHeaderFilter
                    periodId={selectedPeriod.id}
                    allTeams={params.allTeams}
                    typeFilter={params.typeFilter}
                    statusFilter={params.statusFilter}
                    searchQuery={params.searchQuery}
                  />
                </TableHead>
                <TableHead scope="col">Durum</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8">
                    <EmptyState
                      icon={<SearchX />}
                      titleAs="h3"
                      title="Eşleşen görev yok"
                      description="Filtreleri değiştirip tekrar deneyin."
                    />
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  // Efe (23 Ara): the whole row is the link (Değerlendir / Devam et / Gönderdiğimi gör), no button.
                  <TableRow key={item.id} className={item.href ? ROW_LINK_ROW : undefined}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {item.rateeInitials}
                        </span>
                        {item.href ? (
                          <RowLink
                            href={item.href}
                            aria-label={`${item.rateeName}: ${item.actionLabel.replace(/\s*→\s*$/, "")}`}
                            className="font-medium text-[var(--text-primary)]"
                          >
                            {item.rateeName}
                          </RowLink>
                        ) : (
                          <span className="font-medium text-[var(--text-primary)]">
                            {item.rateeName}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-[var(--text-secondary)]">
                      {item.teamName ?? "—"}
                    </TableCell>
                    <TableCell>{item.typeLabel}</TableCell>
                    <TableCell>
                      <Badge
                        variant={ASSIGNMENT_STATUS_META[item.status].variant}
                        className={ASSIGNMENT_STATUS_META[item.status].className}
                      >
                        {item.statusLabel}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
