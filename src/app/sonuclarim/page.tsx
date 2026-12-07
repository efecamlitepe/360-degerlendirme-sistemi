import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { getMyResultPeriodsData } from "@/features/results/my-results-data";
import { MyResultsListView } from "@/features/results/my-results-list-view";

export const metadata: Metadata = {
  title: "Sonuçlarım",
};

export default function MyResultsPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      {/* Per-request session and database queries stream inside Suspense under cacheComponents. */}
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
        <MyResultsContent />
      </Suspense>
    </div>
  );
}

async function MyResultsContent() {
  const result = await getMyResultPeriodsData();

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

  return <MyResultsListView periods={result.data} />;
}
