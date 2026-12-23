import { ListChecksIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/ui-kit/back-link";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusMessage } from "@/components/ui/status-message";
import { getQuestionSetPageData } from "@/features/inventory-questions/data";
import { InventoryQuestionForm } from "@/features/inventory-questions/inventory-question-form";
import { IterationPicker } from "@/features/inventory-questions/iteration-picker";
import { questionSetHref } from "@/features/inventory-questions/question-set";
import { BANK_INVENTORY_NEW_PATH, BANK_INVENTORY_PATH } from "@/features/question-bank/bank-sections";

export const metadata: Metadata = {
  title: "Yeni Envanter Sorusu",
};

export default function NewInventoryQuestionPage({ searchParams }: PageProps<"/soru-havuzu/envanter/yeni">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      {/* Address, session and database are read per request, so they stream in behind Suspense. */}
      <Suspense
        fallback={
          <p role="status" className="text-sm text-[var(--text-secondary)]">
            Yükleniyor…
          </p>
        }
      >
        <NewInventoryQuestionContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewInventoryQuestionContent({
  searchParams,
}: Pick<PageProps<"/soru-havuzu/envanter/yeni">, "searchParams">) {
  const { iterasyon } = await searchParams;
  // Program team only (checked inside); the save action checks the permission again.
  const result = await getQuestionSetPageData(iterasyon);
  const selected = result.ok ? result.data.selected : null;
  const returnPath = selected ? questionSetHref(selected.id, BANK_INVENTORY_PATH) : BANK_INVENTORY_PATH;

  return (
    <>
      <div className="flex flex-col gap-2">
        <BackLink href={returnPath}>Soru havuzuna dön</BackLink>
        <h1>Yeni Envanter Sorusu</h1>
      </div>

      {!result.ok ? (
        <StatusMessage variant="error">{result.message}</StatusMessage>
      ) : (
        <>
          <IterationPicker
            iterations={result.data.iterations}
            selectedId={selected?.id ?? null}
            basePath={BANK_INVENTORY_NEW_PATH}
          />
          {selected === null ? (
            <EmptyState
              icon={<ListChecksIcon />}
              title="Dönem seçilmedi"
              description="Sorunun ekleneceği dönemi seç."
            />
          ) : (
            <InventoryQuestionForm
              key={selected.id}
              iterationId={selected.id}
              iterationName={selected.name}
              sections={[...new Set(result.data.questions.map((question) => question.section))]}
              returnPath={returnPath}
            />
          )}
        </>
      )}
    </>
  );
}
