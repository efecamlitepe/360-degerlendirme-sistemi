import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { PageHeader } from "@/components/ui-kit/page-header";
import { getInventoryProgressPageData } from "@/features/mentor-inventory-progress/data";
import { InventoryProgressView } from "@/features/mentor-inventory-progress/inventory-progress-view";
import { parseParam } from "@/features/mentor-inventory-progress/load-inventory-progress";
import {
  GROUP_PARAM,
  SECTION_PARAM,
  SECTION_VIEW,
  VIEW_PARAM,
} from "@/features/mentor-inventory-progress/paths";

export const metadata: Metadata = {
  title: "Envanter Gelişimi",
};

export default function InventoryProgressPage({ searchParams }: PageProps<"/envanter-gelisimi">) {
  return (
    <div className="flex w-full flex-col gap-6">
      {/* URL, oturum ve veritabanı her istekte okunur; cacheComponents açıkken içerik Suspense arkasında gelir. */}
      <Suspense
        fallback={
          <p role="status" className="text-sm text-muted-foreground">
            Yükleniyor…
          </p>
        }
      >
        <InventoryProgressContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function InventoryProgressContent({
  searchParams,
}: {
  searchParams: PageProps<"/envanter-gelisimi">["searchParams"];
}) {
  const params = await searchParams;
  const result = await getInventoryProgressPageData(parseParam(params[GROUP_PARAM]));

  if (!result.ok) {
    return (
      <>
        <PageHeader title="Ekip envanter gelişimi" />
        <Card>
          <CardContent>
            <StatusMessage variant="error">{result.message}</StatusMessage>
          </CardContent>
        </Card>
      </>
    );
  }

  return (
    <InventoryProgressView
      data={result.data}
      view={parseParam(params[VIEW_PARAM]) === SECTION_VIEW ? "sections" : "members"}
      sectionParam={parseParam(params[SECTION_PARAM])}
    />
  );
}
