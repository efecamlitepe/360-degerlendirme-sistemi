"use client";

// T2.1.1-2: envanter yükleme ekranı. Önce dönem seçilir (her sprint ve squad'ın
// kendi envanter dönemi vardır); şablon o dönemin sorularıyla indirilir. Dosya önce Storage'daki özel
// bucket'a yüklenir (ADR-0012): sunucu yolu ve tek kullanımlık anahtarı verir,
// tarayıcı yalnızca o yola yükler. Sonra önizleme Server Action'ı o dosyayı okur;
// ekran sonuç sayılarını ve sorunları gösterir.
import {
  Calendar,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Info,
  Mail,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useId, useRef, useState } from "react";

import { ImportIssueList } from "@/components/import-issue-list";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusMessage } from "@/components/ui/status-message";
import { Donut } from "@/components/ui-kit/donut";
import { PageHeader } from "@/components/ui-kit/page-header";
import { Stepper } from "@/components/ui-kit/stepper";
import { IMPORT_BUCKET, importUploadSchema } from "@/lib/import/schemas";
import { createClient } from "@/lib/supabase/browser";

import {
  prepareBaselineInventoryUploadAction,
  prepareEndInventoryUploadAction,
  previewBaselineInventoryAction,
  previewEndInventoryAction,
  saveBaselineInventoryAction,
  saveEndInventoryAction,
} from "./actions";
import { type InventoryPeriodOption } from "./inventory-periods";
import type { RecentInventoryImport } from "./load-context";
import type { InventoryPreviewState, UploadTarget } from "./preview";
import type { InventorySaveState } from "./save";
import { INVENTORY_CONFIG, type InventoryKind, NO_PERIOD } from "./schemas";

const ACTIONS_BY_KIND: Record<
  InventoryKind,
  {
    prepare: (input: { fileName: unknown; sizeBytes: unknown }) => Promise<UploadTarget>;
    preview: (previous: InventoryPreviewState, formData: FormData) => Promise<InventoryPreviewState>;
    save: (previous: InventorySaveState, formData: FormData) => Promise<InventorySaveState>;
  }
> = {
  baseline_inventory: {
    prepare: prepareBaselineInventoryUploadAction,
    preview: previewBaselineInventoryAction,
    save: saveBaselineInventoryAction,
  },
  end_inventory: {
    prepare: prepareEndInventoryUploadAction,
    preview: previewEndInventoryAction,
    save: saveEndInventoryAction,
  },
};

const IMPORT_STATUS_BADGE: Record<
  RecentInventoryImport["status"],
  { label: string; variant: "success" | "error" | "warning" | "neutral" }
> = {
  done: { label: "Tamamlandı", variant: "success" },
  failed: { label: "Hatalı", variant: "error" },
  processing: { label: "İşleniyor", variant: "warning" },
  uploaded: { label: "Yüklendi", variant: "neutral" },
};

const shortDateFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "2-digit",
  month: "short",
  timeZone: "Europe/Istanbul",
});

function parseInventoryLabel(label: string): {
  title: string;
  subtitle: string | null;
  status: string | null;
  statusVariant: "warning" | "info" | "neutral" | "success";
} {
  const parts = label.split(" · ").map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) {
    return { title: label, subtitle: null, status: null, statusVariant: "neutral" };
  }
  const status = parts[parts.length - 1] ?? null;
  const rest = parts.slice(0, -1);
  const title = rest[0] ?? label;
  const subtitle = rest.length > 1 ? rest.slice(1).join(" · ") : null;
  const statusVariant =
    status === "Taslak"
      ? "warning"
      : status === "Açık"
        ? "info"
        : status === "Yayımlandı"
          ? "success"
          : "neutral";
  return { title, subtitle, status, statusVariant };
}

const UPLOAD_ERROR = "Dosya yüklenemedi. Lütfen tekrar deneyin.";
const NO_FILE = "Yüklenecek CSV ya da XLSX dosyasını seçin.";

/**
 * Dosyayı sunucunun verdiği yola yükler ve önizleme için yolu döndürür.
 * Tarayıcı istemcisi burada yalnızca imzalı yükleme yapar; veri okumaz.
 */
async function uploadFile(
  file: File,
  prepareAction: (input: { fileName: unknown; sizeBytes: unknown }) => Promise<UploadTarget>,
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const target = await prepareAction({ fileName: file.name, sizeBytes: file.size });
  if (!target.ok) return target;

  const { error } = await createClient()
    .storage.from(IMPORT_BUCKET)
    .uploadToSignedUrl(target.path, target.token, file);
  if (error) return { ok: false, message: UPLOAD_ERROR };
  return { ok: true, path: target.path };
}

const initialState: InventoryPreviewState = { status: "idle" };
const initialSaveState: InventorySaveState = { status: "idle" };

/** Önizlenen yükleme: kaydetme aynı dönemi, dosyayı ve seçimi kullanır. */
type PreviewedUpload = { periodId: string; path: string; fileName: string; mode: string };

export function InventoryUploadForm({
  kind,
  periods,
  selectedPeriodId,
  recentImports = [],
}: {
  kind: InventoryKind;
  periods: InventoryPeriodOption[];
  /** Açılışta seçili gelecek dönem; boşsa kullanıcı seçer. */
  selectedPeriodId: string;
  recentImports?: RecentInventoryImport[];
}) {
  const actions = ACTIONS_BY_KIND[kind];
  const config = INVENTORY_CONFIG[kind];
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [state, formAction, pending] = useActionState(actions.preview, initialState);
  const [periodId, setPeriodId] = useState(selectedPeriodId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [previewed, setPreviewed] = useState<PreviewedUpload | null>(null);
  const [saveState, saveAction, saving] = useActionState(actions.save, initialSaveState);
  /** Kayıt sonucu yalnızca kaydedilen dosya hâlâ ekrandaysa gösterilir. */
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const busy = uploading || pending || saving;

  const selectedPeriod = periods.find((p) => p.id === periodId) ?? null;
  const parsedSelected = selectedPeriod ? parseInventoryLabel(selectedPeriod.label) : null;
  const isSaved = previewed !== null && savedPath === previewed.path && saveState.status === "saved";
  const isChecked = previewed !== null && !pending && state.status === "done";
  const currentStep = isSaved ? 4 : isChecked ? 3 : selectedFile ? 2 : 1;

  const canSave =
    previewed !== null &&
    previewed.periodId === periodId &&
    state.status === "done" &&
    state.duplicateMessage === null &&
    state.summary.created + state.summary.updated > 0 &&
    // Hata olursa aynı dosya yeniden kaydedilebilir (import_responses tek işlemdir).
    (savedPath !== previewed.path || saveState.status === "error");

  function pickFile(file: File | null) {
    setSelectedFile(file);
    setPreviewed(null);
    setUploadError(null);
    if (fileInputRef.current && file) {
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInputRef.current.files = dt.files;
    } else if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function save() {
    if (previewed === null) return;
    const request = new FormData();
    request.set("periodId", previewed.periodId);
    request.set("path", previewed.path);
    request.set("fileName", previewed.fileName);
    request.set("mode", previewed.mode);
    setSavedPath(previewed.path);
    startTransition(() => saveAction(request));
  }

  const checkedRowCount = isChecked && state.status === "done" ? state.summary.totalRows : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={config.title}
        description="Tek katılımcının ya da birden çok katılımcının cevaplarını CSV veya XLSX dosyasıyla yükleyin. Satırlar katılımcıyla e-posta adresinden eşleşir."
      />

      <Stepper
        steps={["Dönem seç", "Dosya yükle", "Kontrol", "İçe aktar"]}
        currentStep={currentStep}
        label="Aktarım adımları"
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <Card className="w-full">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const file = selectedFile ?? fileInputRef.current?.files?.[0] ?? null;
              setPreviewed(null);
              if (periodId === "") {
                setUploadError(NO_PERIOD);
                return;
              }
              if (!(file instanceof File)) {
                setUploadError(NO_FILE);
                return;
              }
              // Sunucudaki şemanın aynısı (ad, uzantı, boyut); sunucu yine ayrıca denetler.
              const checked = importUploadSchema.safeParse({
                kind,
                fileName: file.name,
                sizeBytes: file.size,
              });
              if (!checked.success) {
                setUploadError(checked.error.issues[0]?.message ?? NO_FILE);
                return;
              }

              setUploadError(null);
              setUploading(true);
              try {
                const upload = await uploadFile(file, actions.prepare);
                if (!upload.ok) {
                  setUploadError(upload.message);
                  return;
                }
                const request = new FormData();
                request.set("periodId", periodId);
                request.set("path", upload.path);
                request.set("mode", mode);
                setPreviewed({ periodId, path: upload.path, fileName: file.name, mode });
                startTransition(() => formAction(request));
              } catch {
                setUploadError(UPLOAD_ERROR);
              } finally {
                setUploading(false);
              }
            }}
          >
            <CardContent className="flex flex-col gap-5 pt-6">
              {/* Rich Period Picker (prototype .picker) */}
              <div className="relative flex flex-col gap-1.5">
                <span id="inventory-period-label" className="text-sm font-semibold text-[var(--text-primary)]">
                  Dönem
                </span>
                <button
                  type="button"
                  aria-labelledby="inventory-period-label"
                  aria-expanded={pickerOpen}
                  disabled={busy}
                  onClick={() => setPickerOpen((open) => !open)}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-field)] border border-[var(--border-card)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-default)]"
                >
                  <Calendar aria-hidden="true" className="size-4 shrink-0 text-[var(--text-secondary)]" />
                  {parsedSelected ? (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                          {parsedSelected.title}
                        </span>
                        {parsedSelected.subtitle && (
                          <span className="block truncate text-xs text-[var(--text-secondary)] tabular-nums">
                            {parsedSelected.subtitle}
                          </span>
                        )}
                      </span>
                      {parsedSelected.status && (
                        <Badge variant={parsedSelected.statusVariant}>{parsedSelected.status}</Badge>
                      )}
                    </>
                  ) : (
                    <span className="flex-1 text-sm text-[var(--text-secondary)]">Dönem seçin</span>
                  )}
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-4 shrink-0 text-[var(--text-secondary)] transition-transform ${
                      pickerOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {pickerOpen && (
                  <div
                    role="listbox"
                    aria-labelledby="inventory-period-label"
                    className="absolute top-[calc(100%+6px)] right-0 left-0 z-30 max-h-64 overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border-card)] bg-[var(--bg-surface)] p-1.5 shadow-lg"
                  >
                    {periods.map((period) => {
                      const active = period.id === periodId;
                      const parsed = parseInventoryLabel(period.label);
                      return (
                        <button
                          key={period.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setPeriodId(period.id);
                            setPreviewed(null);
                            setUploadError(null);
                            setPickerOpen(false);
                          }}
                          className={`flex w-full items-center gap-3 rounded-[var(--radius-button)] px-3 py-2 text-left transition-colors ${
                            active ? "bg-[var(--accent-subtle)]" : "hover:bg-[var(--bg-card)]"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                              {parsed.title}
                            </span>
                            {parsed.subtitle && (
                              <span className="block truncate text-xs text-[var(--text-secondary)] tabular-nums">
                                {parsed.subtitle}
                              </span>
                            )}
                          </span>
                          {parsed.status && <Badge variant={parsed.statusVariant}>{parsed.status}</Badge>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">Dönemin şablonu</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {["eposta", "soru_1…n"].map((col) => (
                      <code
                        key={col}
                        className="rounded-[var(--radius-button)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--text-primary)]"
                      >
                        {col}
                      </code>
                    ))}
                  </div>
                </div>
                {periodId === "" ? (
                  <Button type="button" variant="outline" size="sm" disabled>
                    <Download aria-hidden="true" className="size-3.5" />
                    Şablonu indir
                  </Button>
                ) : (
                  <a
                    href={`${config.templateUrl}?periodId=${encodeURIComponent(periodId)}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <Download aria-hidden="true" className="size-3.5" />
                    Şablonu indir
                  </a>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={fileInputId} className="text-sm font-semibold text-[var(--text-primary)]">
                  Dosya
                </label>
                <input
                  id={fileInputId}
                  ref={fileInputRef}
                  name="file"
                  type="file"
                  accept=".csv,.xlsx"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setSelectedFile(file);
                    setPreviewed(null);
                    setUploadError(null);
                  }}
                />
                {selectedFile ? (
                  <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[color-mix(in_srgb,var(--status-success-fg)_35%,transparent)] bg-[color-mix(in_srgb,var(--status-success-fg)_7%,transparent)] p-4">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--status-success-fg)]">
                      <FileSpreadsheet aria-hidden="true" className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                        {checkedRowCount !== null ? ` · ${checkedRowCount} satır` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Seçili dosyayı kaldır"
                      disabled={busy}
                      onClick={() => pickFile(null)}
                      className="inline-flex size-8 items-center justify-center rounded-[var(--radius-button)] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                ) : (
                  <label
                    htmlFor={fileInputId}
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
                    style={
                      dragOver
                        ? undefined
                        : {
                            backgroundImage:
                              "repeating-linear-gradient(135deg, var(--bg-surface) 0 12px, var(--bg-card) 12px 24px)",
                          }
                    }
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-card)] border-2 border-dashed p-8 text-center transition-colors ${
                      dragOver
                        ? "border-[var(--accent-default)] bg-[var(--accent-subtle)]"
                        : "border-[var(--border-card)] hover:border-[var(--accent-default)]"
                    }`}
                  >
                    <span className="mb-3 flex size-14 items-center justify-center rounded-[var(--radius-card)] bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-xs">
                      <Upload aria-hidden="true" className="size-6" />
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      Dosyayı buraya sürükle ya da{" "}
                      <span className="text-[var(--accent-text)] underline">seç</span>
                    </span>
                    <span className="mt-1 text-xs text-[var(--text-secondary)]">
                      CSV · XLSX · en fazla 10 MB
                    </span>
                  </label>
                )}
              </div>

              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold text-[var(--text-primary)]">
                  Envanteri zaten kayıtlı katılımcılar için
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    {
                      value: "skip" as const,
                      title: "Mevcut kaydı koru",
                      desc: "Eşleşen satırlar atlanır, var olan yanıtlar değişmez.",
                    },
                    {
                      value: "update" as const,
                      title: "Mevcut kaydı güncelle",
                      desc: "Eşleşen satırlardaki yanıtlar dosyadakiyle değiştirilir.",
                    },
                  ].map((opt) => {
                    const selected = mode === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer items-start gap-3 rounded-[var(--radius-card)] border p-3.5 transition-colors ${
                          selected
                            ? "border-[var(--accent-default)] bg-[var(--accent-subtle)]"
                            : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-card)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name="mode"
                          value={opt.value}
                          checked={selected}
                          onChange={() => {
                            setMode(opt.value);
                            setPreviewed(null);
                          }}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            selected ? "border-[var(--accent-text)]" : "border-[var(--border-strong)]"
                          }`}
                        >
                          {selected && <span className="size-2 rounded-full bg-[var(--accent-text)]" />}
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-[var(--text-primary)]">
                            {opt.title}
                          </span>
                          <span className="block text-xs text-[var(--text-secondary)]">{opt.desc}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {uploadError !== null && <StatusMessage variant="error">{uploadError}</StatusMessage>}
              {/* Yeni yükleme başarısız olursa önceki dosyanın önizlemesi gösterilmez. */}
              {previewed !== null && !pending && <PreviewResult state={state} />}
              {previewed !== null && savedPath === previewed.path && <SaveResult state={saveState} />}
            </CardContent>

            <CardFooter className="flex flex-wrap items-center gap-3 border-t border-[var(--border-default)] pt-4">
              {!canSave && (
                <span className="text-xs text-[var(--text-secondary)]">
                  {selectedFile
                    ? periodId
                      ? "Dosya hazır, kontrol edebilirsin."
                      : "Kontrol için önce dönem seç."
                    : "Önce bir dosya yükle."}
                </span>
              )}
              <Button
                type="submit"
                variant={canSave ? "outline" : "default"}
                disabled={busy || !selectedFile || periodId === ""}
                className={canSave ? undefined : "ml-auto"}
              >
                {canSave ? (
                  <RefreshCw aria-hidden="true" className="size-4" />
                ) : (
                  <Check aria-hidden="true" className="size-4" />
                )}
                {uploading
                  ? "Yükleniyor…"
                  : pending
                    ? "İşleniyor…"
                    : canSave
                      ? "Yeniden kontrol et"
                      : "Dosyayı kontrol et"}
              </Button>
              {canSave && (
                <Button type="button" onClick={save} disabled={busy} className="ml-auto">
                  {saving
                    ? "Kaydediliyor…"
                    : `${state.status === "done" ? state.summary.created + state.summary.updated : ""} satırı içe aktar`}
                </Button>
              )}
            </CardFooter>
          </form>
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="w-full">
            <CardHeader>
              <CardTitle className="text-base">Nasıl çalışır?</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <FileSpreadsheet aria-hidden="true" className="size-4" />
                </span>
                <span>
                  Her satır <b>bir katılımcının envanteridir</b>.
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <Mail aria-hidden="true" className="size-4" />
                </span>
                <span>
                  Katılımcılar <b>e-posta adresinden</b> eşleşir.
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <Info aria-hidden="true" className="size-4" />
                </span>
                <span>
                  Hatalı aktarılan satırları kayıt sonrası <b>Aktarım detayı</b> ekranından düzeltebilirsin.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="w-full">
            <CardHeader>
              <CardTitle className="text-base">Son aktarımlar</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col">
              {recentImports.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">Henüz aktarım yok.</p>
              ) : (
                recentImports.map((item, idx) => {
                  const badge = IMPORT_STATUS_BADGE[item.status];
                  return (
                    <Link
                      key={item.id}
                      href={`/aktarim/${item.id}`}
                      className={`flex items-center gap-3 py-2.5 transition-colors hover:bg-[var(--accent-subtle)] ${
                        idx > 0 ? "border-t border-[var(--border-default)]" : ""
                      }`}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-muted)] text-[var(--text-secondary)]">
                        <FileSpreadsheet aria-hidden="true" className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                          {item.fileName}
                        </span>
                        <span className="block text-xs text-[var(--text-secondary)] tabular-nums">
                          {shortDateFormat.format(new Date(item.createdAt))} ·{" "}
                          {item.rowCount !== null ? `${item.rowCount} satır` : "—"}
                        </span>
                      </span>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

const ISSUES_FILE_NAME = "envanter-sorunlari.csv";

function PreviewResult({ state }: { state: InventoryPreviewState }) {
  if (state.status === "idle") return null;

  if (state.status === "error") {
    return (
      <div className="flex flex-col gap-3">
        <StatusMessage variant="error">{state.message}</StatusMessage>
        {state.issueList !== null && <ImportIssueList data={state.issueList} fileName={ISSUES_FILE_NAME} />}
      </div>
    );
  }

  const { summary } = state;
  const matched = summary.created + summary.updated;
  const segments = [
    { label: "Eşleşen", value: matched, color: "var(--status-success-fg)" },
    { label: "Atlanan", value: summary.skipped, color: "var(--chart-single)" },
    { label: "Hatalı", value: summary.failed, color: "var(--status-error-fg)" },
  ].filter((s) => s.value > 0);

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-4" aria-live="polite">
      {state.duplicateMessage !== null && (
        <StatusMessage variant="error">{state.duplicateMessage}</StatusMessage>
      )}
      <div className="flex flex-wrap items-center gap-5">
        <Donut segments={segments} size={116} strokeWidth={15} label="Satır kontrol özeti">
          <div>
            <div className="font-heading text-h2 leading-none font-semibold text-[var(--text-primary)] tabular-nums">
              {summary.totalRows}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">satır</div>
          </div>
        </Donut>
        <div className="min-w-0 flex-1">
          <div className="mb-2.5 flex flex-wrap gap-2">
            <Badge variant="success">{matched} eşleşti</Badge>
            <Badge variant="warning">{summary.skipped} atlandı</Badge>
            <Badge variant="error">{summary.failed} hata</Badge>
          </div>
          <p className="mb-2 text-xs text-[var(--text-secondary)]">
            Önizleme: dosya kontrol edildi, henüz hiçbir kayıt yazılmadı.
          </p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <Count label="Toplam satır" value={summary.totalRows} />
            <Count label="Eklenecek" value={summary.created} />
            <Count label="Güncellenecek" value={summary.updated} />
            <Count label="Başarılı" value={summary.created + summary.updated} />
            <Count label="Atlanan" value={summary.skipped} />
            <Count label="Hatalı" value={summary.failed} />
          </dl>
        </div>
      </div>
      <ImportIssueList data={state.issueList} fileName={ISSUES_FILE_NAME} />
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd className="font-semibold text-[var(--text-primary)] tabular-nums">{value}</dd>
    </div>
  );
}

function SaveResult({ state }: { state: InventorySaveState }) {
  if (state.status === "idle") return null;

  if (state.status === "error") {
    return (
      <div className="flex flex-col gap-3">
        <StatusMessage variant="error">{state.message}</StatusMessage>
        {state.issueList !== null && <ImportIssueList data={state.issueList} fileName={ISSUES_FILE_NAME} />}
      </div>
    );
  }

  const { responses } = state;
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <StatusMessage variant="success">
        Kaydedildi: {state.savedRows} katılımcının envanteri yazıldı.
      </StatusMessage>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
        <Count label="Yeni cevap" value={responses.inserted} />
        <Count label="Güncellenen cevap" value={responses.updated} />
        <Count label="Atlanan cevap" value={responses.skipped} />
      </dl>
      {/* US 2.4.5: hatalı aktarılmış cevaplar aktarımın detay ekranından düzeltilir. */}
      <Link href={`/aktarim/${state.importId}`} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
        Aktarım detayı ve düzeltme
      </Link>
    </div>
  );
}
