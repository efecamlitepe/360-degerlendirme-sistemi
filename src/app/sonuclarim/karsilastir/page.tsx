import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { getMyComparisonData } from "@/features/results/my-comparison-data";
import {
  FIRST_PERIOD_PARAM,
  MyComparisonView,
  RELATION_PARAM,
  SECOND_PERIOD_PARAM,
} from "@/features/results/my-comparison-view";

export const metadata: Metadata = {
  title: "Karşılaştırma",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default function MyComparisonPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <div className="flex w-full flex-col gap-6">
      {/* Query, session, and database queries run per request behind Suspense under cacheComponents. */}
      <Suspense
        fallback={
          <Card>
            <CardContent>
              <p role="status" className="text-sm text-muted-foreground">
                Yükleniyor…
              </p>
            </CardContent>
          </Card>
        }
      >
        <MyComparisonContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MyComparisonContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const result = await getMyComparisonData(
    query[FIRST_PERIOD_PARAM],
    query[SECOND_PERIOD_PARAM],
    query[RELATION_PARAM],
  );

  if (!result.ok) {
    return (
      <Card>
        <CardContent>
          <StatusMessage variant="error">
            {result.message}
          </StatusMessage>
        </CardContent>
      </Card>
    );
  }

  return <MyComparisonView data={result.data} />;
}
