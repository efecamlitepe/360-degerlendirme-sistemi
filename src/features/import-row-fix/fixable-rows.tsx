"use client";

// Aktarım detay ekranındaki "Sorunlu satırlar" bölümü (US 2.4.4, T2.4.4-1): aktarılamayan her satır
// için ortak düzeltme formu. Düzeltilen satır listeden çıkar (AC2), çözülemeyen satır kalır (AC4).
// Görünüm shadcn varsayılanı (tasarım kararı bekleniyor).
import { useState } from "react";

import { type FixColumn, ImportFixRowForm } from "@/components/import-fix-row-form";
import { StatusMessage } from "@/components/ui/status-message";
import type { FixableRow, FixRowInput } from "@/lib/import/fix-row";

import type { FixRowActionResult } from "./actions";

type FixableRowsProps = {
  rows: { row: FixableRow; columns: FixColumn[] }[];
  onFix: (input: FixRowInput) => Promise<FixRowActionResult>;
};

export function FixableRows({ rows, onFix }: FixableRowsProps) {
  const [warning, setWarning] = useState<string | null>(null);

  async function fix(input: FixRowInput) {
    const result = await onFix(input);
    if (result.ok) setWarning(result.resultsWarning);
    return result;
  }

  return (
    <section aria-labelledby="fixable-rows-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="fixable-rows-title">
          Sorunlu satırlar
        </h2>
        <p className="text-sm text-muted-foreground">
          Bu satırlar aktarılamadı. Eksik alanı doldurun ya da kişiyi listeden seç; satır yeniden kontrol
          edilir ve geçerliyse aktarılır.
        </p>
      </div>
      {warning && (
        <StatusMessage variant="error">
          {warning}
        </StatusMessage>
      )}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Düzeltilecek satır yok.</p>
      ) : (
        rows.map(({ row, columns }) => <ImportFixRowForm key={row.id} row={row} columns={columns} onFix={fix} />)
      )}
    </section>
  );
}
