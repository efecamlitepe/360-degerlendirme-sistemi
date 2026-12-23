// Bildirim paneli, Bildirimler ve Ayarlar sayfalarının saf kuralları (CU-z8r3fedk9n, plan §1.2, §1.3).
// Veritabanına bağlanmaz. Karar #83: karanlık mod yok (S3), bildirim yalnız uygulama içi (S4).
import { z } from "zod";

import type { NotificationRow } from "./rpc-types";

export const NOTIFICATION_MESSAGES = {
  loadFailed: "Bildirimler yüklenemedi. Lütfen sayfayı yenile.",
  markFailed: "Bildirim güncellenemedi. Lütfen tekrar dene.",
  invalidId: "Geçersiz bildirim.",
  allRead: "Tüm bildirimler okundu olarak işaretlendi.",
  preferencesLoadFailed: "Ayarlar yüklenemedi. Lütfen sayfayı yenile.",
  preferencesSaveFailed: "Ayarlar kaydedilemedi. Lütfen tekrar dene.",
  preferencesSaved: "Bildirim tercihlerin kaydedildi.",
} as const;

/** Paneldeki son bildirim sayısı (plan §1.3: son 8). */
export const BELL_LIMIT = 8;
/** Bildirimler sayfasında okunan en çok bildirim (RPC sınırı 1–200). */
export const PAGE_LIMIT = 100;

export type NotificationCategory = "reminder" | "period" | "results" | "access";

export type NotificationItem = {
  id: string;
  kind: string;
  category: NotificationCategory | null;
  title: string;
  detail: string | null;
  /** Tıklanınca gidilecek sayfa; yoksa null. */
  href: string | null;
  createdAt: string;
  unread: boolean;
  /** İlgili dönem; dönemle ilgisi olmayan bildirimde boş (katılımcı görünümü aynı dönemi birleştirir). */
  periodId?: string | null;
  periodTitle?: string | null;
};

const notificationRowSchema = z.object({
  id: z.string(),
  kind: z.string(),
  period_id: z.string().nullable(),
  period_title: z.string().nullable(),
  remaining_count: z.number().nullable(),
  payload: z.unknown().optional(),
  created_at: z.string(),
  read_at: z.string().nullable(),
});

export const notificationRowsSchema = z.array(notificationRowSchema);

const CATEGORY_BY_KIND: Record<string, NotificationCategory> = {
  reminder: "reminder",
  period_created: "period",
  period_started: "period",
  period_extended: "period",
  period_closed: "period",
  results_published: "results",
  access_requested: "access",
  access_decided: "access",
};

const TITLE_BY_KIND: Record<string, string> = {
  reminder: "Değerlendirme hatırlatması",
  period_created: "Yeni dönem oluşturuldu",
  period_started: "Değerlendirme dönemi başladı",
  period_extended: "Dönem süresi uzatıldı",
  period_closed: "Değerlendirme dönemi kapandı",
  results_published: "Sonuçların yayımlandı",
  access_requested: "Yeni hesap yetkisi talebi",
};

/** Satıra tıklayınca gidilen sayfa (plan §1.3). Sayfalar kendi yetki kontrolünü yapar. */
const HREF_BY_KIND: Record<string, string> = {
  reminder: "/degerlendirmelerim",
  period_created: "/degerlendirmelerim",
  period_started: "/degerlendirmelerim",
  period_extended: "/degerlendirmelerim",
  period_closed: "/degerlendirmelerim",
  results_published: "/sonuclarim",
  access_requested: "/akran-inceleme-yetkisi",
  access_decided: "/akran-inceleme-yetkisi",
};

function payloadApproved(payload: unknown): boolean | null {
  if (typeof payload !== "object" || payload === null || !("approved" in payload)) return null;
  const { approved } = payload as { approved?: unknown };
  return typeof approved === "boolean" ? approved : null;
}

function titleOf(row: NotificationRow): string {
  if (row.kind === "access_decided") {
    const approved = payloadApproved(row.payload);
    if (approved === true) return "Yetki talebin onaylandı";
    if (approved === false) return "Yetki talebin reddedildi";
    return "Yetki talebin sonuçlandı";
  }
  return TITLE_BY_KIND[row.kind] ?? "Bildirim";
}

function detailOf(row: NotificationRow): string | null {
  const period = row.period_title?.trim() || null;
  if (row.kind === "reminder" && row.remaining_count !== null && row.remaining_count > 0) {
    const remaining = `${row.remaining_count} görev bekliyor`;
    return period ? `${period} · ${remaining}` : remaining;
  }
  if (row.kind === "access_requested") return "Akran değerlendirme kayıtlarını görmek için yetki istendi.";
  return period;
}

export function toNotificationItem(row: NotificationRow): NotificationItem {
  return {
    id: row.id,
    kind: row.kind,
    category: CATEGORY_BY_KIND[row.kind] ?? null,
    title: titleOf(row),
    detail: detailOf(row),
    href: HREF_BY_KIND[row.kind] ?? null,
    createdAt: row.created_at,
    unread: row.read_at === null,
    periodId: row.period_id,
    periodTitle: row.period_title?.trim() || null,
  };
}

export function toNotificationItems(rows: unknown): NotificationItem[] {
  return notificationRowsSchema.parse(rows ?? []).map((row) => toNotificationItem({ ...row, payload: row.payload ?? null }));
}

// --- Filtre (Bildirimler sayfası) ---

export const NOTIFICATION_FILTERS = [
  { key: "all", label: "Tümü" },
  { key: "unread", label: "Okunmamış" },
  { key: "reminder", label: "Hatırlatma" },
  { key: "period", label: "Dönem" },
  { key: "results", label: "Sonuç" },
  { key: "access", label: "Yetki" },
] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]["key"];

export const FILTER_PARAM = "filtre";

const FILTER_PARAM_VALUES: Record<string, NotificationFilter> = {
  okunmamis: "unread",
  hatirlatma: "reminder",
  donem: "period",
  sonuc: "results",
  yetki: "access",
};

export const FILTER_PARAM_BY_KEY: Record<NotificationFilter, string | null> = {
  all: null,
  unread: "okunmamis",
  reminder: "hatirlatma",
  period: "donem",
  results: "sonuc",
  access: "yetki",
};

export function parseNotificationFilter(value: string | string[] | undefined): NotificationFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw && FILTER_PARAM_VALUES[raw]) || "all";
}

export function filterNotifications(items: readonly NotificationItem[], filter: NotificationFilter): NotificationItem[] {
  if (filter === "all") return [...items];
  if (filter === "unread") return items.filter((item) => item.unread);
  return items.filter((item) => item.category === filter);
}

export function countUnread(items: readonly NotificationItem[]): number {
  return items.filter((item) => item.unread).length;
}

/** Zil rozeti: 9'dan büyükse "9+". 0 ise rozet yok (null). */
export function unreadBadgeLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

// --- Zaman ---

const SHORT_DATE = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" });

/** "az önce", "5 dk önce", "2 saat önce", "dün", "3 gün önce"; bir haftadan eskiyse "18 Ara". */
export function relativeTimeLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const diffMs = now.getTime() - date.getTime();
  if (Number.isNaN(diffMs)) return "";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "az önce";
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "dün";
  if (days < 7) return `${days} gün önce`;
  return SHORT_DATE.format(date);
}

// --- Tercihler (Ayarlar sayfası) ---

export const PREFERENCE_FIELDS = [
  {
    key: "notifyReminder",
    label: "Değerlendirme hatırlatmaları",
    description: "Bekleyen değerlendirme görevlerin için hatırlatma. Program ekibinin gönderdiği hatırlatmalar da buna dahildir.",
  },
  {
    key: "notifyPeriod",
    label: "Dönem bildirimleri",
    description: "Değerlendirme dönemi açıldığında, uzatıldığında ya da kapandığında.",
  },
  {
    key: "notifyResults",
    label: "Sonuç yayımlandı",
    description: "Sonuçların yayımlandığında.",
  },
  {
    key: "notifyAccess",
    label: "Yetki talepleri",
    description: "Hesap yetkisi talepleri ve kararları.",
  },
] as const;

export type PreferenceKey = (typeof PREFERENCE_FIELDS)[number]["key"];

export type NotificationPreferences = Record<PreferenceKey, boolean>;

export const preferencesSchema = z.object({
  notifyReminder: z.boolean(),
  notifyPeriod: z.boolean(),
  notifyResults: z.boolean(),
  notifyAccess: z.boolean(),
});

const preferencesRowSchema = z.object({
  notify_reminder: z.boolean(),
  notify_period: z.boolean(),
  notify_results: z.boolean(),
  notify_access: z.boolean(),
});

/** get_my_preferences tek satır ya da tek satırlık dizi döner. */
export function toPreferences(data: unknown): NotificationPreferences {
  const row = preferencesRowSchema.parse(Array.isArray(data) ? data[0] : data);
  return {
    notifyReminder: row.notify_reminder,
    notifyPeriod: row.notify_period,
    notifyResults: row.notify_results,
    notifyAccess: row.notify_access,
  };
}

/** Tema gönderilmez (karar #83 S3: karanlık mod yok); veritabanındaki değer korunur. */
export function toPreferenceArgs(preferences: NotificationPreferences): {
  p_notify_reminder: boolean;
  p_notify_period: boolean;
  p_notify_results: boolean;
  p_notify_access: boolean;
} {
  return {
    p_notify_reminder: preferences.notifyReminder,
    p_notify_period: preferences.notifyPeriod,
    p_notify_results: preferences.notifyResults,
    p_notify_access: preferences.notifyAccess,
  };
}
