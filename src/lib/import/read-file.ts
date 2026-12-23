// Reads an uploaded CSV/XLSX file into an ImportTable (ADR-0012).
// Server only: files are never parsed in the browser.
// Libraries chosen by the Tech Lead: papaparse (CSV), read-excel-file (XLSX).
import "server-only";

import Papa from "papaparse";
import { readSheet } from "read-excel-file/node";

import { fileIssue, gridToTable, type RawCell } from "./table";
import type { ImportFile, ImportLimits, ReadImportResult } from "./types";

export const SUPPORTED_EXTENSIONS = [".csv", ".xlsx"] as const;

export async function readImportFile(
  file: ImportFile,
  limits: ImportLimits,
): Promise<ReadImportResult> {
  const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);

  if (bytes.byteLength === 0) {
    return { ok: false, issues: [fileIssue("Dosya boş.")] };
  }
  if (bytes.byteLength > limits.maxFileSizeBytes) {
    return {
      ok: false,
      issues: [fileIssue(`Dosya en fazla ${formatSize(limits.maxFileSizeBytes)} olabilir.`)],
    };
  }

  const extension = getExtension(file.name);
  if (extension === ".csv") return readCsv(bytes, limits);
  if (extension === ".xlsx") return readXlsx(bytes, limits);

  return {
    ok: false,
    issues: [fileIssue("Yalnızca .csv ve .xlsx dosyaları yüklenebilir.")],
  };
}

export function readCsv(bytes: Uint8Array, limits: ImportLimits): ReadImportResult {
  const text = decodeText(bytes);
  const parsed = Papa.parse<string[]>(text, {
    delimiter: detectDelimiter(text),
    skipEmptyLines: false,
  });

  if (parsed.errors.length > 0) {
    return {
      ok: false,
      issues: parsed.errors.map((error) => ({
        rowNumber: error.row === undefined ? null : error.row + 1,
        column: null,
        message: "Satır okunamadı: tırnak işaretleri ya da ayraçlar hatalı.",
        severity: "error" as const,
      })),
    };
  }

  return gridToTable(parsed.data, limits);
}

async function readXlsx(bytes: Uint8Array, limits: ImportLimits): Promise<ReadImportResult> {
  let grid: RawCell[][];
  try {
    // Only the first sheet is read; others (e.g. instructions) are ignored.
    grid = await readSheet(bytes);
  } catch (error) {
    // Technical detail goes to the server log, not to the user (ADR-0013).
    console.error("XLSX read failed", error);
    return {
      ok: false,
      issues: [fileIssue("Excel dosyası okunamadı. Dosyanın bozuk olmadığından emin ol.")],
    };
  }
  return gridToTable(grid, limits);
}

/**
 * Excel in Turkish saves CSV with ";", other tools with ",". Papa's own
 * detection fails on small files, so pick the one used most in the header.
 */
function detectDelimiter(text: string): string {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  const candidates = [";", ",", "\t"];
  const counts = candidates.map((candidate) => header.split(candidate).length - 1);
  const best = counts.indexOf(Math.max(...counts));
  return counts[best] > 0 ? candidates[best] : ",";
}

/** UTF-8 first; Excel on Turkish Windows may save CSV as Windows-1254. */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1254").decode(bytes);
  }
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot).toLowerCase();
}

function formatSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) return `${Math.round(megabytes * 10) / 10} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
