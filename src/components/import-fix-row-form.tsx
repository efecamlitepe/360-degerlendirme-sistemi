"use client";

// Shared form for fixing one import row by hand (US 2.4.4, T2.4.4-1): fill in an empty
// field or pick the person from a list, then save. Every import's fix screen uses it with
// its own columns; the check and the write happen on the server (fixImportRow), so this
// form only sends the cells. The look is the shadcn default until the design rules are decided.
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectClassName } from "@/features/period/form-styles";
import type { ActionResult } from "@/lib/action-result";
import type { FixableRow, FixRowInput, FixRowResult } from "@/lib/import/fix-row";

export type FixColumn = {
  /** The column header, as in the import template. */
  header: string;
  /** When set, the value is picked from this list (e.g. participants by e-mail). */
  options?: { value: string; label: string }[];
};

type ImportFixRowFormProps = {
  row: FixableRow;
  columns: FixColumn[];
  onFix: (input: FixRowInput) => Promise<FixRowResult | Extract<ActionResult<never>, { ok: false }>>;
};

type Feedback = { message: string; issues: { column: string | null; message: string }[] };

export function ImportFixRowForm({ row, columns, onFix }: ImportFixRowFormProps) {
  const router = useRouter();
  const formId = useId();
  const [cells, setCells] = useState<Record<string, string>>(() =>
    Object.fromEntries(columns.map((column) => [column.header, row.cells[column.header] ?? ""])),
  );
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isPending, startTransition] = useTransition();

  // Before saving, the stored issues are shown; after a failed save, the new ones.
  const issues = feedback?.issues ?? row.issues;
  const issueFor = (header: string) =>
    issues.filter((issue) => issue.column === header).map((issue) => issue.message).join(" ");
  const rowIssues = issues.filter((issue) => issue.column === null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await onFix({ importRowId: row.id, cells, note });
      if (result.ok) {
        setFeedback(null);
        // The fixed row leaves the list (AC2); unresolved rows stay (AC4).
        router.refresh();
        return;
      }
      setFeedback({ message: result.message, issues: "issues" in result ? result.issues : [] });
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Satır {row.rowNumber}</CardTitle>
      </CardHeader>
      <form onSubmit={submit} noValidate>
        <CardContent className="flex flex-col gap-4">
          {feedback && <FieldError>{feedback.message}</FieldError>}
          {rowIssues.map((issue, index) => (
            <FieldError key={index}>{issue.message}</FieldError>
          ))}

          {columns.map((column, index) => {
            const id = `${formId}-${index}`;
            const error = issueFor(column.header);
            const value = cells[column.header] ?? "";
            const setValue = (next: string) => setCells((current) => ({ ...current, [column.header]: next }));
            return (
              <Field key={column.header}>
                <FieldLabel htmlFor={id}>{column.header}</FieldLabel>
                {column.options ? (
                  <select
                    id={id}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    className={selectClassName}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                  >
                    {/* The file's value stays selectable until a person is picked. */}
                    {!column.options.some((option) => option.value === value) && (
                      <option value={value}>{value === "" ? "Seç" : `${value} (dosyadaki değer)`}</option>
                    )}
                    {column.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id={id}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                  />
                )}
                <FieldError id={`${id}-error`}>{error}</FieldError>
              </Field>
            );
          })}

          <Field>
            <FieldLabel htmlFor={`${formId}-note`}>Not (isteğe bağlı)</FieldLabel>
            <Textarea
              id={`${formId}-note`}
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Kaydediliyor…" : "Düzelt ve aktar"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
