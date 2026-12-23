import { ListChecksIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/ui-kit/back-link";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { getQuestionSetPageData } from "@/features/inventory-questions/data";
import { IterationPicker } from "@/features/inventory-questions/iteration-picker";
import { QUESTION_SET_MESSAGES, questionSetHref } from "@/features/inventory-questions/question-set";
import { InventoryImportForm } from "@/features/inventory-question-import/inventory-import-form";
import { BANK_INVENTORY_IMPORT_PATH, BANK_INVENTORY_PATH } from "@/features/question-bank/bank-sections";

export const metadata: Metadata = {
  title: "Envanter Sorusu Yükleme",
};

export default function InventoryQuestionImportPage({ searchParams }: PageProps<"/soru-havuzu/envanter/yukle">) {
  return (
    <div className="flex w-full flex-col gap-6">
      {/* Address, session and database are read per request, so they stream in behind Suspense. */}
      <Suspense
        fallback={
          <p role="status" className="text-sm text-[var(--text-secondary)]">
            Yükleniyor…
          </p>
        }
      >
        <InventoryQuestionImportContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function InventoryQuestionImportContent({
  searchParams,
}: Pick<PageProps<"/soru-havuzu/envanter/yukle">, "searchParams">) {
  const { iterasyon } = await searchParams;
  // Program team only (checked inside); every upload action checks the permission again.
  const result = await getQuestionSetPageData(iterasyon);
  const selected = result.ok ? result.data.selected : null;
  const returnPath = selected ? questionSetHref(selected.id, BANK_INVENTORY_PATH) : BANK_INVENTORY_PATH;

  return (
    <>
      <div className="flex flex-col gap-2">
        <BackLink href={returnPath}>Soru havuzuna dön</BackLink>
        <h1>Envanter Sorusu Yükleme</h1>
        <p className="max-w-[65ch] text-sm text-[var(--text-secondary)]">
          Envanter sorularını şablondaki sütunlarla bir CSV ya da Excel dosyasına yaz. Dosya kontrol edilir,
          eklenmeden önce önizlemesini görürsün.
        </p>
      </div>

      {!result.ok ? (
        <StatusMessage variant="error">{result.message}</StatusMessage>
      ) : (
        <>
          <IterationPicker
            iterations={result.data.iterations}
            selectedId={selected?.id ?? null}
            basePath={BANK_INVENTORY_IMPORT_PATH}
          />
          {selected === null ? (
            <EmptyState
              icon={<ListChecksIcon />}
              title="Dönem seçilmedi"
              description="Soruların ekleneceği dönemi seç."
            />
          ) : result.data.isLocked ? (
            <StatusMessage variant="warning" className="font-medium">
              {QUESTION_SET_MESSAGES.locked}
            </StatusMessage>
          ) : (
            <InventoryImportForm
              key={selected.id}
              iterationId={selected.id}
              iterationName={selected.name}
              returnPath={returnPath}
            />
          )}
        </>
      )}
    </>
  );
}
