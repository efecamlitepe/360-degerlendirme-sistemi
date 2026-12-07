// Server Component for the participant's published periods list ("/sonuclarim", US 3.2.2).
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PERIOD_STATUS_META } from "@/lib/status-labels";
import { SYSTEM_MESSAGES } from "@/lib/system-messages";

import type { MyResultPeriodListItem } from "./load-my-results";

export function MyResultsListView({
  periods,
}: {
  periods: readonly MyResultPeriodListItem[];
}) {
  const publishedBadge = PERIOD_STATUS_META.published;

  return (
    <section className="flex w-full flex-col gap-6" aria-labelledby="my-results-heading">
      <div className="flex flex-col gap-1">
        <h1 id="my-results-heading" className="text-2xl font-semibold">
          Sonuçlarım
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Yayımlanan değerlendirme dönemlerine ait sonuçlarınızı buradan görüntüleyebilirsiniz.
        </p>
      </div>

      {periods.length === 0 ? (
        <EmptyState
          title="Henüz yayımlanmış sonucunuz yok"
          description={SYSTEM_MESSAGES.resultsVisibleWhenPublished}
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {periods.map((period) => (
            <li key={period.id}>
              <Link
                href={`/sonuclarim/${period.id}`}
                className="block rounded-[var(--radius-card)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)]"
              >
                <Card className="transition-colors hover:bg-[var(--bg-muted)]">
                  <CardHeader>
                    <CardTitle>{period.title}</CardTitle>
                    <CardAction>
                      <Badge variant={publishedBadge.variant}>{publishedBadge.label}</Badge>
                    </CardAction>
                  </CardHeader>
                  <CardContent>
                    <span className="text-sm font-semibold text-[var(--accent-text)]">
                      Sonuçları görüntüle →
                    </span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
