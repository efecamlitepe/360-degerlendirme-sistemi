"use client";

// Bulk upload of inventory questions (same steps and look as the sprint question upload, US 1.2.6):
// choose a file, upload it, check the preview, save. The file is checked on the server only; the browser
// just sends it to Storage with the one-time address the Server Action gives. The iteration is chosen on
// the page (iteration picker) before this form is shown.
import {
  Check,
  Download,
  FileSpreadsheet,
  Info,
  Layers,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { ImportIssueList } from "@/components/import-issue-list";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Stepper } from "@/components/ui-kit/stepper";
import { LongText } from "@/components/ui-kit/long-text";

import { previewInventoryImportAction, saveInventoryImportAction, startInventoryUploadAction } from "./actions";
import type { InventoryPreviewView } from "./preview-view";
import type { InventorySaveSummary } from "./save";
import { buildInventoryTemplateCsv, INVENTORY_TEMPLATE_FILE_NAME } from "./template";
import { inventoryUploadSchema } from "./upload";

const UPLOAD_FAILED_MESSAGE = "Dosya yüklenemedi. Bağlantını kontrol edip yeniden dene.";
const SAVE_FAILED_MESSAGE = "Sorular kaydedilemedi. Bağlantını kontrol edip yeniden dene.";

/** What the next steps need to know about the uploaded file. */
type UploadedFile = { importId: string; fileName: string };

type Step =
  | { kind: "choose" }
  | { kind: "preview"; file: UploadedFile; view: InventoryPreviewView }
  | { kind: "done"; file: UploadedFile; summary: InventorySaveSummary };

type InventoryImportFormProps = {
  iterationId: number;
  iterationName: string;
  /** The inventory tab with this iteration open. */
  returnPath: string;
};

export function InventoryImportForm({ iterationId, iterationName, returnPath }: InventoryImportFormProps) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const restart = () => setStep({ kind: "choose" });

  const activeStepIndex = step.kind === "choose" ? 1 : step.kind === "preview" ? 2 : 3;

  return (
    <div className="flex flex-col gap-6">
      <Stepper
        steps={["Dosya seç", "Önizleme ve kontrol", "Tamamlandı"]}
        currentStep={activeStepIndex}
        label="Yükleme adımları"
      />

      {step.kind === "preview" ? (
        <PreviewStep
          iterationId={iterationId}
          iterationName={iterationName}
          file={step.file}
          view={step.view}
          onRestart={restart}
          onSaved={(summary) => setStep({ kind: "done", file: step.file, summary })}
        />
      ) : step.kind === "done" ? (
        <DoneStep
          iterationName={iterationName}
          returnPath={returnPath}
          file={step.file}
          summary={step.summary}
          onRestart={restart}
        />
      ) : (
        <ChooseStep
          iterationId={iterationId}
          iterationName={iterationName}
          onPreview={(file, view) => setStep({ kind: "preview", file, view })}
        />
      )}
    </div>
  );
}

// ---- Messages (design rules §6: icon + what happened + what to do) ----

type Tone = "success" | "info" | "warning" | "error";

function Message({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <StatusMessage variant={tone} className="font-medium">
      {children}
    </StatusMessage>
  );
}

// ---- Step 1: choose the file ----

type ChooseStepProps = {
  iterationId: number;
  iterationName: string;
  onPreview: (file: UploadedFile, view: InventoryPreviewView) => void;
};

function ChooseStep({ iterationId, iterationName, onPreview }: ChooseStepProps) {
  const ids = { file: useId(), fileHint: useId(), fileError: useId() };
  const fileInput = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"uploading" | "checking" | null>(null);

  function pickFile(file: File | null) {
    setSelectedFile(file);
    setFileError(null);
    if (fileInput.current && file) {
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.current.files = dt.files;
    } else if (fileInput.current) {
      fileInput.current.value = "";
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFileError(null);
    setFormError(null);

    const file = selectedFile ?? fileInput.current?.files?.[0] ?? null;
    const request = { iterationId, fileName: file?.name ?? "", fileSize: file?.size ?? 0 };

    // Same schema as the server; here it only saves a useless upload.
    const checked = inventoryUploadSchema.safeParse(request);
    if (!checked.success || !file) {
      const issue = checked.success ? undefined : checked.error.issues[0];
      if (issue?.path[0] === "iterationId") setFormError(issue.message);
      else setFileError(issue?.message ?? "Bir dosya seç.");
      return;
    }

    try {
      setBusy("uploading");
      const ticket = await startInventoryUploadAction(request);
      if (!ticket.ok) {
        setFormError(ticket.message);
        return;
      }

      const upload = await fetch(ticket.data.uploadUrl, {
        method: "PUT",
        headers: { "content-type": ticket.data.contentType, "x-upsert": "false" },
        body: file,
      });
      if (!upload.ok) {
        setFormError(UPLOAD_FAILED_MESSAGE);
        return;
      }

      setBusy("checking");
      const preview = await previewInventoryImportAction({
        importId: ticket.data.importId,
        iterationId,
        fileName: file.name,
      });
      if (!preview.ok) {
        setFormError(preview.message);
        return;
      }

      onPreview({ importId: ticket.data.importId, fileName: file.name }, preview.data);
    } catch {
      setFormError(UPLOAD_FAILED_MESSAGE);
    } finally {
      setBusy(null);
    }
  }

  function downloadTemplate() {
    const csv = buildInventoryTemplateCsv();
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = INVENTORY_TEMPLATE_FILE_NAME;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <Card className="w-full">
        <form onSubmit={onSubmit} noValidate aria-busy={busy !== null}>
          <CardContent className="flex flex-col gap-5 pt-6">
            <p className="text-sm text-[var(--text-secondary)]">
              Sorular <span className="font-semibold text-[var(--text-primary)]">{iterationName}</span> envanter
              setinin sonuna eklenir.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3.5">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">Örnek şablon</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Sütun başlıklarını görmek için CSV şablonunu indir.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
                <Download aria-hidden="true" className="size-3.5" />
                Şablonu indir
              </Button>
            </div>

            <Field>
              <FieldLabel htmlFor={ids.file}>Dosya</FieldLabel>
              <input
                id={ids.file}
                ref={fileInput}
                type="file"
                accept=".csv,.xlsx"
                className="sr-only"
                aria-invalid={fileError !== null}
                aria-describedby={fileError ? `${ids.fileHint} ${ids.fileError}` : ids.fileHint}
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  setFileError(null);
                }}
              />
              {selectedFile ? (
                <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--accent-subtle)] p-4">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--status-success-fg)]">
                    <FileSpreadsheet aria-hidden="true" className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                      {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Seçili dosyayı kaldır"
                    onClick={() => pickFile(null)}
                    className="inline-flex size-8 items-center justify-center rounded-[var(--radius-button)] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor={ids.file}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOver(false);
                    const file = event.dataTransfer.files?.[0] ?? null;
                    if (file) pickFile(file);
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-card)] border-2 border-dashed p-8 text-center transition-colors ${
                    dragOver
                      ? "border-[var(--accent-default)] bg-[var(--accent-subtle)]"
                      : "border-[var(--border-card)] bg-[var(--bg-page)] hover:border-[var(--accent-default)] hover:bg-[var(--accent-subtle)]"
                  }`}
                >
                  <span className="mb-3 flex size-12 items-center justify-center rounded-[var(--radius-card)] bg-[var(--bg-card)] text-[var(--accent-text)]">
                    <Upload aria-hidden="true" className="size-6" />
                  </span>
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Dosyayı buraya sürükle ya da{" "}
                    <span className="text-[var(--accent-text)] underline">seç</span>
                  </span>
                  <span id={ids.fileHint} className="mt-1 text-xs text-[var(--text-secondary)]">
                    CSV · XLSX · en fazla 5 MB
                  </span>
                </label>
              )}
              <FieldError id={ids.fileError}>{fileError}</FieldError>
            </Field>

            {formError && <Message tone="error">{formError}</Message>}
            {busy && (
              <Message tone="info">
                {busy === "uploading" ? "Dosya yükleniyor…" : "Dosya kontrol ediliyor…"}
              </Message>
            )}
          </CardContent>

          <CardFooter className="border-t border-[var(--border-default)] pt-4">
            <Button type="submit" disabled={busy !== null} className="ml-auto">
              <Check aria-hidden="true" className="size-4" />
              Dosyayı kontrol et
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-base">Nasıl çalışır?</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
            <FileSpreadsheet aria-hidden="true" className="size-4 shrink-0 text-[var(--accent-text)]" />
            <span>Her satır bir sorudur; bölüm, cevap türü ve seçenekler sütunlarla belirlenir.</span>
          </div>
          <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
            <Layers aria-hidden="true" className="size-4 shrink-0 text-[var(--accent-text)]" />
            <span>Puanlı seçenekler “Seçenek=Puan; …”, puansız seçenekler “Seçenek; …” diye yazılır.</span>
          </div>
          <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
            <Info aria-hidden="true" className="size-4 shrink-0 text-[var(--accent-text)]" />
            <span>Kaydetmeden önce tüm satırlar kontrol edilir ve önizleme gösterilir.</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ---- Step 2: preview, then save ----

type PreviewStepProps = {
  iterationId: number;
  iterationName: string;
  file: UploadedFile;
  view: InventoryPreviewView;
  onRestart: () => void;
  onSaved: (summary: InventorySaveSummary) => void;
};

function PreviewStep({ iterationId, iterationName, file, view, onRestart, onSaved }: PreviewStepProps) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const summary: [string, number][] = [
    ["Dosyadaki satır", view.totalRows],
    ["Eklenecek soru", view.addCount],
    ["Hatalı satır", view.errorRowCount],
    ["Tekrar olduğu için atlanan", view.skippedCount],
  ];

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const result = await saveInventoryImportAction({
        importId: file.importId,
        iterationId,
        fileName: file.fileName,
      });
      if (result.ok) onSaved(result.data);
      else setSaveError(result.message);
    } catch {
      setSaveError(SAVE_FAILED_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle as="h2">Önizleme</CardTitle>
        <CardDescription>
          {file.fileName} · {iterationName}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {summary.map(([label, value]) => (
            <div
              key={label}
              className="rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-card)] p-3"
            >
              <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        {view.addCount === 0 ? (
          <Message tone="error">
            Eklenebilecek soru yok. Aşağıdaki sorunları dosyada düzeltip yeniden yükle.
          </Message>
        ) : view.issues.totalCount > 0 ? (
          <Message tone="warning">
            {view.addCount} soru eklenebilir. Sorunlu satırlar eklenmez; istersen dosyayı düzeltip yeniden
            yükle.
          </Message>
        ) : (
          <Message tone="success">Dosyada sorun yok. {view.addCount} soru eklenmeye hazır.</Message>
        )}

        {view.issues.totalCount > 0 && (
          <section className="flex flex-col gap-2">
            <h3>Sorunlar</h3>
            <ImportIssueList data={view.issues} fileName="envanter-soru-sorunlari.csv" />
          </section>
        )}

        {view.rows.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3>Eklenecek sorular</h3>
            {view.addCount > view.rows.length && (
              <p className="text-sm text-[var(--text-secondary)]">
                {view.addCount} sorunun ilk {view.rows.length} tanesi gösteriliyor.
              </p>
            )}
            <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border-default)]">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[var(--bg-card)] hover:bg-[var(--bg-card)]">
                    <TableHead scope="col">Satır</TableHead>
                    <TableHead scope="col">Bölüm</TableHead>
                    <TableHead scope="col">Soru</TableHead>
                    <TableHead scope="col">Cevap türü</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.rows.map((row) => (
                    <TableRow key={row.rowNumber} className="align-top">
                      <TableCell className="tabular-nums">{row.rowNumber}</TableCell>
                      <TableCell>{row.section}</TableCell>
                      <TableCell className="min-w-64 whitespace-normal">
                        <LongText text={row.body} />
                        {row.options.length > 0 && (
                          <span className="block text-sm wrap-anywhere text-[var(--text-secondary)]">
                            {row.options.join(" · ")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{row.kind}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {saveError && <Message tone="error">{saveError}</Message>}
        {saving && <Message tone="info">Sorular kaydediliyor…</Message>}
      </CardContent>

      <CardFooter className="flex flex-wrap gap-3 border-t border-[var(--border-default)] pt-4">
        <Button type="button" variant="outline" onClick={onRestart} disabled={saving}>
          Başka dosya yükle
        </Button>
        <Button type="button" onClick={save} disabled={saving || view.addCount === 0} className="ml-auto">
          {view.addCount > 0 ? `${view.addCount} soruyu ekle` : "Soruları ekle"}
        </Button>
      </CardFooter>
    </Card>
  );
}

// ---- Step 3: result ----

type DoneStepProps = {
  iterationName: string;
  returnPath: string;
  file: UploadedFile;
  summary: InventorySaveSummary;
  onRestart: () => void;
};

function DoneStep({ iterationName, returnPath, file, summary, onRestart }: DoneStepProps) {
  const notAdded = summary.failedRows + summary.skippedRows;

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle as="h2">Sorular eklendi</CardTitle>
        <CardDescription>
          {file.fileName} · {iterationName}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Message tone="success">{summary.added} soru envanter setine eklendi.</Message>
        {notAdded > 0 && (
          <Message tone="info">
            {notAdded} satır eklenmedi ({summary.failedRows} hatalı, {summary.skippedRows} tekrar). Düzeltip
            yalnızca o satırları yeniden yükleyebilirsin.
          </Message>
        )}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-3 border-t border-[var(--border-default)] pt-4">
        <Link href={returnPath} className={buttonVariants()}>
          Envanter sorularına git
        </Link>
        <Button type="button" variant="outline" onClick={onRestart}>
          Başka dosya yükle
        </Button>
      </CardFooter>
    </Card>
  );
}
