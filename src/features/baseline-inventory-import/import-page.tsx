// Başlangıç ve bitiş envanteri aktarım sayfalarının ortak içeriği (Server Component):
// rolü denetler, o türün dönemlerini okur ve yükleme formunu gösterir.
import { connection } from "next/server";
import { Suspense } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { ResultsBackLink } from "@/features/team-results/imports-link";
import { requireRole } from "@/lib/auth/guard";

import { initialPeriodId } from "./inventory-periods";
import { loadInventoryPeriods, loadRecentInventoryImports } from "./load-context";
import { INVENTORY_CONFIG, type InventoryKind } from "./schemas";
import { InventoryUploadForm } from "./upload-form";

const LOAD_ERROR = "Dönemler yüklenemedi. Lütfen sayfayı yenile.";

type InventoryImportPageProps = {
  kind: InventoryKind;
  /** `donem`: dönem ekranından gelindiğinde seçili gelecek dönem. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function InventoryImportPage({ kind, searchParams }: InventoryImportPageProps) {
  return (
    <div>
      <ResultsBackLink />
      {/* Oturum istek anında okunur; cacheComponents açıkken Suspense içinde olmalı. */}
      <Suspense
        fallback={
          <MessageCard>
            <p role="status" className="text-sm text-muted-foreground">
              Yükleniyor…
            </p>
          </MessageCard>
        }
      >
        <InventoryImportContent kind={kind} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function InventoryImportContent({ kind, searchParams }: InventoryImportPageProps) {
  await connection();
  // Ekranı gizlemek yetki değildir; Server Action da ayrıca kontrol eder.
  const auth = await requireRole(["program_ekibi"]);
  if (!auth.ok) return <ErrorCard message={auth.message} />;

  let periods;
  let recentImports;
  try {
    [periods, recentImports] = await Promise.all([
      loadInventoryPeriods(auth.supabase, kind),
      loadRecentInventoryImports(auth.supabase, kind),
    ]);
  } catch (error) {
    console.error("[InventoryImportPage]", error);
    return <ErrorCard message={LOAD_ERROR} />;
  }
  if (periods.length === 0) {
    return (
      <MessageCard>
        <p className="text-sm text-muted-foreground">{INVENTORY_CONFIG[kind].noPeriodsMessage}</p>
      </MessageCard>
    );
  }
  const { donem } = await searchParams;
  return (
    <InventoryUploadForm
      kind={kind}
      periods={periods}
      selectedPeriodId={initialPeriodId(periods, donem)}
      recentImports={recentImports}
    />
  );
}

function ErrorCard({ message }: { message: string }) {
  return (
    <MessageCard>
      <StatusMessage variant="error">
        {message}
      </StatusMessage>
    </MessageCard>
  );
}

function MessageCard({ children }: { children: React.ReactNode }) {
  return (
    <Card className="mx-auto w-full max-w-4xl">
      <CardContent>{children}</CardContent>
    </Card>
  );
}
