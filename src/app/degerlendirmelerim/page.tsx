import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { getAssignedEvaluations } from "@/features/evaluation/get-assigned-evaluations";
import { STATUS_FILTER_PARAM } from "@/features/evaluation/current-status-filter";
import { GIVEN_FEEDBACK_PATH } from "@/features/evaluation/form-return";
import { ParticipantTaskList } from "@/features/evaluation/participant-task-list";
import { PAST_PERIOD_PARAM } from "@/features/evaluation/past-periods";
import { getCurrentRole } from "@/lib/auth/guard";

export const metadata: Metadata = {
  title: "Değerlendirmelerim",
};

export default function AssignedEvaluationsPage({ searchParams }: PageProps<"/degerlendirmelerim">) {
  return (
    <div className="w-full">
      {/* Per-request data (session + database) streams inside Suspense under cacheComponents. */}
      <Suspense
        fallback={
          <MessageCard>
            <p role="status" className="text-sm text-muted-foreground">
              Yükleniyor…
            </p>
          </MessageCard>
        }
      >
        <AssignedEvaluationsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AssignedEvaluationsContent({
  searchParams,
}: Pick<PageProps<"/degerlendirmelerim">, "searchParams">) {
  // getCurrentRole saati okur; cacheComponents altında önce gerçek isteği bekle.
  await connection();
  const params = await searchParams;
  // Rol yalnız yönlendirmeyi ve açıklama metnini seçer (prototip PAGES.kdeg / PAGES.mdeg); erişimi veri okuyucusu denetler.
  const role = await getCurrentRole();
  // Program ekibinin menüsünde bu sayfa yok; bildirim ya da eski bağlantıyla gelince görevlerini gördüğü sekme açılır.
  if (role.status === "ok" && role.role === "program_ekibi") redirect(GIVEN_FEEDBACK_PATH);
  const result = await getAssignedEvaluations();

  // Read after the data: getAssignedEvaluations awaited connection(), so this is request time.
  // The list measures remaining time from this server clock, not the device's (US 4.1.2 AC2).
  const serverNow = new Date().toISOString();

  if (!result.ok) {
    return (
      <MessageCard>
        <StatusMessage variant="error">
          {result.message}
        </StatusMessage>
      </MessageCard>
    );
  }

  // Efe (23 Ara, rol revizesi + UI/UX incelemesi): every role that reaches this page gets the same task list
  // (Dönem / Durum / Kişi in one row, counter, "Filtreleri temizle", the whole card opens the form).
  return (
    <ParticipantTaskList
      items={result.data.items}
      serverNow={serverNow}
      periodParam={params[PAST_PERIOD_PARAM] ?? null}
      statusParam={params[STATUS_FILTER_PARAM] ?? null}
      startAtBusiest={role.status === "ok" && role.role === "mentor"}
    />
  );
}

function MessageCard({ children }: { children: React.ReactNode }) {
  return (
    <Card className="w-full">
      <CardContent>{children}</CardContent>
    </Card>
  );
}
