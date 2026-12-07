import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { MyPeriodResultsView } from "@/features/results/my-period-results-view";
import { getMyPeriodResultsData } from "@/features/results/my-results-data";

export const metadata: Metadata = {
  title: "Dönem Sonuçlarım",
};

export default function MyPeriodResultsPage({
  params,
}: {
  params: Promise<{ periodId: string }>;
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Params, session, and database queries run per request behind Suspense under cacheComponents. */}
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
        <MyPeriodResultsContent params={params} />
      </Suspense>
    </div>
  );
}

async function MyPeriodResultsContent({
  params,
}: {
  params: Promise<{ periodId: string }>;
}) {
  const { periodId } = await params;
  const result = await getMyPeriodResultsData(periodId);

  if (!result.ok) {
    return (
      <Card>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            {result.message}
          </p>
        </CardContent>
      </Card>
    );
  }

  return <MyPeriodResultsView data={result.data} />;
}
