// Period list with filters (US 1.1.2). A Server Component: no client JS.
// The filter form is a plain GET form, so it works without JavaScript.

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getPeriodStatusMeta, PERIOD_DISPLAY_STATUSES } from "@/lib/status-labels";

import { formatIstanbulDateTime } from "./date-time";
import { DeletePeriodButton } from "./delete-period-button";
import { ExtendPeriodButton } from "./extend-period-button";
import { selectClassName } from "./form-styles";
import type { SelectOption } from "./load-period-form-options";
import {
  MISSING_NAME,
  type PeriodList as PeriodListData,
  type PeriodListItem,
} from "./load-period-list";
import {
  hasPeriodListFilters,
  PERIOD_LIST_PATH,
  type PeriodListFilters,
} from "./period-list-filters";
import {
  getPeriodListStatusMeta,
  isEditablePeriodStatus,
  type PeriodListStatus,
} from "./period-status";

type PeriodListProps = PeriodListData;

export function PeriodList({
  appliedFilters,
  periods,
  sprints,
  teams,
  canUpdatePeriods,
}: PeriodListProps) {
  const filtered = hasPeriodListFilters(appliedFilters);

  // AC4: no periods at all -> a message instead of an empty table.
  if (periods.length === 0 && !filtered) {
    return (
      <p className="text-sm text-muted-foreground">
        Henüz değerlendirme dönemi yok
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PeriodListFilterForm
        filters={appliedFilters}
        sprints={sprints}
        teams={teams}
      />

      {periods.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Bu filtrelere uygun dönem yok.{" "}
          <ClearFiltersLink />
        </p>
      ) : (
        <PeriodTable periods={periods} canUpdatePeriods={canUpdatePeriods} />
      )}
    </div>
  );
}

type PeriodListFilterFormProps = {
  filters: PeriodListFilters;
  sprints: SelectOption[];
  teams: SelectOption[];
};

function PeriodListFilterForm({
  filters,
  sprints,
  teams,
}: PeriodListFilterFormProps) {
  return (
    <form
      method="get"
      action={PERIOD_LIST_PATH}
      className="flex flex-wrap items-end gap-3"
    >
      <FilterSelect
        id="filter-sprint"
        name="sprint"
        label="Sprint"
        defaultValue={filters.sprintId?.toString() ?? ""}
        options={sprints}
      />
      <FilterSelect
        id="filter-team"
        name="team"
        label="Ekip"
        defaultValue={filters.teamId?.toString() ?? ""}
        options={teams}
      />
      <FilterSelect
        id="filter-status"
        name="status"
        label="Durum"
        defaultValue={filters.status ?? ""}
        // Shared statuses only; "unknown" is not something to filter by.
        options={PERIOD_DISPLAY_STATUSES.map((status) => ({
          id: status,
          name: getPeriodStatusMeta(status).label,
        }))}
      />
      {/* Design Rules, section 5: "Hayalet" for filters. */}
      <Button type="submit" variant="ghost">
        Filtrele
      </Button>
      {hasPeriodListFilters(filters) && <ClearFiltersLink />}
    </form>
  );
}

type FilterSelectProps = {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  options: SelectOption[];
};

function FilterSelect({ id, name, label, defaultValue, options }: FilterSelectProps) {
  return (
    <div className="flex w-44 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className={selectClassName}
      >
        <option value="">Tümü</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function ClearFiltersLink() {
  return (
    <Link href={PERIOD_LIST_PATH} className="text-sm font-medium underline">
      Temizle
    </Link>
  );
}

function PeriodTable({
  periods,
  canUpdatePeriods,
}: {
  periods: PeriodListItem[];
  canUpdatePeriods: boolean;
}) {
  return (
    <Table>
      <TableCaption className="sr-only">Değerlendirme dönemleri</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">Sprint</TableHead>
          <TableHead scope="col">Ekip</TableHead>
          <TableHead scope="col">Başlangıç (Türkiye saati)</TableHead>
          <TableHead scope="col">Bitiş (Türkiye saati)</TableHead>
          <TableHead scope="col">Durum</TableHead>
          <TableHead scope="col">İşlemler</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {periods.map((period) => (
          <TableRow key={period.id}>
            <TableCell>{period.sprintName}</TableCell>
            <TableCell>{period.teamName}</TableCell>
            <TableCell>{formatIstanbulDateTime(period.startsAt)}</TableCell>
            <TableCell>{formatIstanbulDateTime(period.endsAt)}</TableCell>
            <TableCell>
              <PeriodStatusBadge status={period.status} />
            </TableCell>
            <TableCell>
              <PeriodActions
                period={period}
                canUpdatePeriods={canUpdatePeriods}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Statuses of a closed period, where the results page has something to show (US 3.1.2). */
const RESULT_STATUSES: ReadonlySet<PeriodListItem["status"]> = new Set(["closed", "approved", "published"]);

/**
 * Questions, scoring, weights and assignments links for every period (US 1.2.1,
 * US 1.2.3 and US 1.3.1 pages; non-draft periods open in read-only mode). Edit
 * and delete for drafts only (US 1.1.3 AC4; the server checks too).
 */
function PeriodActions({
  period,
  canUpdatePeriods,
}: {
  period: PeriodListItem;
  canUpdatePeriods: boolean;
}) {
  // Each row has the same visible texts, so the accessible names say which period.
  const names = periodNames(period);
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Link
        href={`${PERIOD_LIST_PATH}/${period.id}/sorular`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
        aria-label={`${names.genitive} soruları`}
      >
        Sorular
      </Link>
      <Link
        href={`${PERIOD_LIST_PATH}/${period.id}/puanlama`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
        aria-label={`${names.genitive} soru puanlaması`}
      >
        Puanlama
      </Link>
      <Link
        href={`${PERIOD_LIST_PATH}/${period.id}/agirliklar`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
        aria-label={`${names.genitive} puan ağırlıkları`}
      >
        Ağırlıklar
      </Link>
      <Link
        href={`${PERIOD_LIST_PATH}/${period.id}/atamalar`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
        aria-label={`${names.genitive} atamaları`}
      >
        Atamalar
      </Link>
      {RESULT_STATUSES.has(period.status) && (
        // US 3.1.2: sonuçlar dönem kapandıktan sonra hesaplanır ve görülür.
        <Link
          href={`${PERIOD_LIST_PATH}/${period.id}/sonuclar`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`${names.genitive} sonuçları`}
        >
          Sonuçlar
        </Link>
      )}
      {canUpdatePeriods && period.status === "active" && (
        <ExtendPeriodButton
          periodId={period.id}
          periodName={names.nominative}
          periodNameGenitive={names.genitive}
          currentEndsAt={period.endsAt}
          originalEndsAt={period.originalEndsAt}
        />
      )}
      {isEditablePeriodStatus(period.status) && (
        <>
          <Link
            href={`${PERIOD_LIST_PATH}/${period.id}/duzenle`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-label={`${names.accusative} düzenle`}
          >
            Düzenle
          </Link>
          <DeletePeriodButton
            periodId={period.id}
            periodName={names.nominative}
            periodNameAccusative={names.accusative}
          />
        </>
      )}
    </div>
  );
}

/**
 * How a row's period is named in accessible names and in the delete dialog.
 * With sprint and team: "Sprint 3 – Ekip A dönemi". An imported period may
 * have no names ("—"); then the start date tells the rows apart:
 * "05.12.2026 başlangıçlı dönem" (with the one known name in front, if any).
 */
function periodNames(period: PeriodListItem): {
  nominative: string;
  accusative: string;
  genitive: string;
} {
  const known = [period.sprintName, period.teamName].filter(
    (name) => name !== MISSING_NAME,
  );

  if (known.length === 2) {
    const base = known.join(" – ");
    return {
      nominative: `${base} dönemi`,
      accusative: `${base} dönemini`,
      genitive: `${base} döneminin`,
    };
  }

  // "DD.MM.YYYY HH:mm" -> "DD.MM.YYYY"
  const startDate = formatIstanbulDateTime(period.startsAt).split(" ")[0];
  const prefix = known.length === 1 ? `${known[0]}, ` : "";
  const base = `${prefix}${startDate} başlangıçlı`;
  return {
    nominative: `${base} dönem`,
    accusative: `${base} dönemi`,
    genitive: `${base} dönemin`,
  };
}

/** Shared label and colour, or a neutral "Bilinmiyor" for bad data. */
function PeriodStatusBadge({ status }: { status: PeriodListStatus }) {
  const { label, variant } = getPeriodListStatusMeta(status);
  return <Badge variant={variant}>{label}</Badge>;
}
