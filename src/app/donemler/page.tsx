import type { Metadata } from "next";
import { Suspense } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { redirectDirector } from "@/features/period/director-gate";
import {
  PeriodList,
  PeriodListHeaderActions,
} from "@/features/period/period-list";
import { getPeriodList } from "@/features/period/period-list-data";
import { parseOverviewSelection } from "@/features/period/period-overview-table";
import {
  parsePeriodListFilters,
  parsePeriodListView,
  type SearchParams,
} from "@/features/period/period-list-filters";
import { PageHeader } from "@/components/ui-kit/page-header";

export const metadata: Metadata = {
  title: "Dönemler",
};

const PAGE_TITLE = "Değerlendirme Dönemleri";

export default function PeriodsPage({ searchParams }: PageProps<"/donemler">) {
  return (
    <div className="flex flex-col gap-6">
      {/* Filters, selected iteration and data are read per request (address bar,
          session, database), so with cacheComponents they stream in behind Suspense.
          A static PageHeader stays visible while streaming. */}
      <Suspense
        fallback={
          <>
            <PageHeader title={PAGE_TITLE} />
            <p role="status" className="text-sm text-muted-foreground">
              Yükleniyor…
            </p>
          </>
        }
      >
        <PeriodListSection searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PeriodListSection({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await redirectDirector();
  const params = await searchParams;
  const parsedFilters = parsePeriodListFilters(params);
  const { status, ...queryFilters } = parsedFilters;
  const view = parsePeriodListView(params);
  const query = (Array.isArray(params.q) ? params.q[0] : params.q) ?? "";
  // The status is filtered in the view, so the KPI cards and pill counts see every status.
  const result = await getPeriodList(queryFilters);
  // Read after the request data above, so it is request time, not build time.
  const now = new Date();

  if (!result.ok) {
    return (
      <>
        <PageHeader title={PAGE_TITLE} />
        <StatusMessage variant="error">
          {result.message}
        </StatusMessage>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={PAGE_TITLE}
        // Efe (23 Ara): no description line; the button sits at the content's left edge.
        actions={
          <>
            {/* 038: the iteration is chosen in the summary card's "Program dönemi" filter. */}
            {/* The director only reads periods: no create button. */}
            {result.data.canUpdatePeriods && <PeriodListHeaderActions />}
          </>
        }
      />
      <PeriodList
        {...result.data}
        statusFilter={status}
        query={query}
        view={view}
        now={now}
        overviewSelection={parseOverviewSelection(params)}
      />
    </>
  );
}
