"use client";

// Akran inceleme yetkisi ekranı (US 6.3.2, T6.3.2-02, CU-z8r3feba6a).
// Kendine yetki verme düğmesi gösterilmez (AC6, arayüz tarafı); sunucu ve veritabanı ayrıca reddeder.
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Clock, Eye, EyeOff, Globe, Lock, Search, Users } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { MeterBar } from "@/components/ui-kit/meter-bar";
import type { ActionResult } from "@/lib/action-result";

import type { PeerReviewGrantsPageData, PeerReviewMemberRow } from "./load-peer-review-grants";
import { PEER_REVIEW_GRANT_MESSAGES, REVOKE_REASON_MAX_LENGTH } from "./rules";
import { type RevokePeerReviewData, type RevokePeerReviewInput, revokePeerReviewSchema } from "./schemas";
import { buildGrantAuditTimeline } from "./timeline";

type GrantAction = (input: unknown) => Promise<ActionResult<{ userId: string }>>;

type Feedback = { type: "success" | "error"; message: string };


type PeerReviewGrantsViewProps = {
  data: PeerReviewGrantsPageData;
  onGrant: GrantAction;
  onRevoke: GrantAction;
};

const dateTimeFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Istanbul",
});

function formatDateTime(value: string): string {
  return dateTimeFormat.format(new Date(value));
}

function getInitials(name: string): string {
  if (name === "—") return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase("tr");
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase("tr");
}

/** Profilde ad soyad yok (084 G2: yerine başka bir bilgi gösterilmez). */
function isNameMissing(member: PeerReviewMemberRow): boolean {
  return member.fullName === "—";
}

function displayLabel(member: PeerReviewMemberRow): string {
  return isNameMissing(member) ? "İsim eksik" : member.fullName;
}

export function PeerReviewGrantsView({ data, onGrant, onRevoke }: PeerReviewGrantsViewProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [grantTarget, setGrantTarget] = useState<PeerReviewMemberRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PeerReviewMemberRow | null>(null);
  const [query, setQuery] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);

  const grantedMembers = data.members.filter((m) => m.activeGrant !== null);
  const totalCount = data.members.length;
  const grantedPct = totalCount > 0 ? Math.round((grantedMembers.length / totalCount) * 100) : 0;
  const auditEvents = buildGrantAuditTimeline(data);

  const normalizedQuery = query.trim().toLocaleLowerCase("tr");
  // Efe (23 Ara): no Tümü / Yetkili / Yetkisiz filter; the list always has everyone, the search narrows it.
  const visibleMembers = normalizedQuery
    ? data.members.filter((m) => m.fullName.toLocaleLowerCase("tr").includes(normalizedQuery))
    : data.members;

  return (
    <div className="flex flex-col gap-6">
      {feedback && <FeedbackMessage feedback={feedback} />}

      {/* Top info + KPI summary row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[2fr_1fr]">
        <Card className="py-0">
          <CardContent className="flex flex-col gap-4 p-[22px]">
            <h2 className="text-h3">Bu yetki ne sağlar?</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3.5">
                <span className="flex size-8 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <Eye aria-hidden="true" className="size-4" />
                </span>
                <p className="text-xs text-[var(--text-primary)]">
                  <b className="block font-semibold">Ne görebilir?</b>
                  Kimin kimi değerlendirdiğini ve soru bazındaki yanıtları.
                </p>
              </div>
              <div className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3.5">
                <span className="flex size-8 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <Globe aria-hidden="true" className="size-4" />
                </span>
                <p className="text-xs text-[var(--text-primary)]">
                  <b className="block font-semibold">Kapsam</b>
                  Yetki bütün programı kapsar.
                </p>
              </div>
              <div className="flex flex-col gap-2 rounded-[var(--radius-card)] bg-[var(--bg-card)] p-3.5">
                <span className="flex size-8 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                  <EyeOff aria-hidden="true" className="size-4" />
                </span>
                <p className="text-xs text-[var(--text-primary)]">
                  <b className="block font-semibold">Anonimlik</b>
                  Sonuç ekranlarındaki anonimlik kuralları değişmez.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-[var(--border-card)] py-0">
          <CardContent className="flex h-full flex-col justify-between gap-3 p-[22px]">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">Yetkili kişiler</p>
              <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                <span className="font-heading text-display font-semibold text-[var(--text-primary)]">
                  {grantedMembers.length}
                </span>
                <span className="text-base text-[var(--text-secondary)]">/ {totalCount}</span>
              </div>
            </div>
            {grantedMembers.length > 0 ? (
              <div className="flex items-center gap-2.5">
                <div className="flex -space-x-2">
                  {grantedMembers.slice(0, 4).map((m) => (
                    <span
                      key={m.userId}
                      title={displayLabel(m)}
                      className="flex size-8 items-center justify-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--bg-muted)] text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {getInitials(m.fullName)}
                    </span>
                  ))}
                </div>
                <p className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
                  {grantedMembers.map((m) => displayLabel(m)).join(", ")}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Henüz yetkili kişi yok.</p>
            )}
            <MeterBar percent={grantedPct} label="Yetkili program ekibi oranı" size="md" />
          </CardContent>
        </Card>
      </div>

      {/* Search + Members table */}
      <section aria-labelledby="peer-review-members" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="peer-review-members" className="sr-only">
            Program ekibi
          </h2>
          <div className="relative w-full sm:w-[300px]">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[var(--text-secondary)]"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="İsim ara…"
              aria-label="İsim ara"
              className="h-[42px] w-full rounded-[var(--radius-field)] border border-[var(--border-card)] bg-[var(--bg-surface)] pr-3 pl-9 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-default)] focus:outline-none"
            />
          </div>
        </div>

        {data.members.length === 0 ? (
          <EmptyState
            icon={<Users />}
            titleAs="h3"
            title="Program ekibi üyesi yok"
            description="Yetki verilebilecek program ekibi üyesi bulunamadı."
          />
        ) : visibleMembers.length === 0 ? (
          <EmptyState
            icon={<Users />}
            titleAs="h3"
            title="Eşleşen üye yok"
            description="Aramayı değiştirin."
          />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <Table>
              <TableCaption className="sr-only">Program ekibi üyeleri ve hesap yetkileri</TableCaption>
              <TableHeader>
                <TableRow className="bg-[var(--bg-card)] hover:bg-[var(--bg-card)]">
                  <TableHead scope="col">Kişi</TableHead>
                  <TableHead scope="col">Yetkiyi veren</TableHead>
                  <TableHead scope="col">Verilme tarihi</TableHead>
                  <TableHead scope="col" className="text-right">
                    Yetki
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleMembers.map((member) => {
                  const hasGrant = member.activeGrant !== null;
                  const missingName = isNameMissing(member);
                  return (
                    <TableRow
                      key={member.userId}
                      className={hasGrant ? "bg-[var(--accent-subtle)]" : undefined}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                              missingName
                                ? "bg-[var(--bg-card)] text-[var(--text-secondary)]"
                                : "bg-[var(--bg-muted)] text-[var(--text-primary)]"
                            }`}
                          >
                            {getInitials(member.fullName)}
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={
                                  missingName
                                    ? "font-medium text-[var(--text-secondary)]"
                                    : "font-semibold text-[var(--text-primary)]"
                                }
                              >
                                {displayLabel(member)}
                              </span>
                              {member.isSelf && (
                                <span className="inline-flex rounded-[var(--radius-button)] bg-[var(--bg-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                                  siz
                                </span>
                              )}
                              {missingName && (
                                <Badge
                                  variant="neutral"
                                  title="Profilde ad soyad tanımlı değil"
                                >
                                  Profil eksik
                                </Badge>
                              )}
                            </div>
                            {!member.isProgramTeam && (
                              <span className="text-xs text-[var(--text-secondary)]">
                                Artık program ekibinde değil
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {member.activeGrant ? (
                          <span className="inline-flex items-center gap-2 text-sm">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-card)] text-[11px] font-semibold text-[var(--text-primary)]">
                              {getInitials(member.activeGrant.grantedByName)}
                            </span>
                            <span>{member.activeGrant.grantedByName}</span>
                          </span>
                        ) : (
                          <span className="text-sm text-[var(--text-secondary)]">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {member.activeGrant ? (
                          <time dateTime={member.activeGrant.grantedAt} className="text-sm tabular-nums">
                            {formatDateTime(member.activeGrant.grantedAt)}
                          </time>
                        ) : (
                          <span className="text-sm text-[var(--text-secondary)]">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <MemberToggle
                          member={member}
                          onGrant={() => {
                            setFeedback(null);
                            setGrantTarget(member);
                          }}
                          onRevoke={() => {
                            setFeedback(null);
                            setRevokeTarget(member);
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* Collapsible audit timeline */}
      <Card>
        <CardContent className="p-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            aria-expanded={historyOpen}
            className="flex w-full items-center gap-3 p-5 text-left"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-[var(--bg-card)] text-[var(--text-secondary)]">
              <Clock aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-[var(--text-primary)]">
                Yetki geçmişi
              </span>
              <span className="block text-xs text-[var(--text-secondary)] tabular-nums">
                Verilen ve geri alınan yetkilerin kaydı · {auditEvents.length} olay
              </span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`size-5 text-[var(--text-secondary)] transition-transform ${
                historyOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {historyOpen && (
            <div className="border-t border-[var(--border-default)] p-5">
              {auditEvents.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">Henüz yetki kaydı yok.</p>
              ) : (
                <ol className="relative flex flex-col gap-4 pl-6 before:absolute before:top-1.5 before:bottom-1.5 before:left-[7px] before:w-0.5 before:bg-[var(--border-default)]">
                  {auditEvents.map((event) => (
                    <li key={event.id} className="relative text-sm">
                      <span
                        aria-hidden="true"
                        className={`absolute top-1 -left-[22px] size-3 rounded-full border-[3px] bg-[var(--bg-surface)] ${
                          event.kind === "granted"
                            ? "border-[var(--accent-default)]"
                            : "border-[var(--border-strong)]"
                        }`}
                      />
                      <time dateTime={event.at} className="block text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatDateTime(event.at)}
                      </time>
                      <p className="text-[var(--text-primary)]">
                        <b className="font-semibold">{event.actorName}</b>,{" "}
                        <b className="font-semibold">{event.targetName}</b>{" "}
                        {event.kind === "granted"
                          ? "kişisine yetki verdi"
                          : "kişisinden yetkiyi geri aldı"}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <GrantDialog
        member={grantTarget}
        onClose={() => setGrantTarget(null)}
        onGrant={onGrant}
        onDone={setFeedback}
      />
      <RevokeDialog
        member={revokeTarget}
        onClose={() => setRevokeTarget(null)}
        onRevoke={onRevoke}
        onDone={setFeedback}
      />
    </div>
  );
}

function MemberToggle({
  member,
  onGrant,
  onRevoke,
}: {
  member: PeerReviewMemberRow;
  onGrant: () => void;
  onRevoke: () => void;
}) {
  const hasGrant = member.activeGrant !== null;
  const label = displayLabel(member);

  if (!hasGrant && member.isSelf) {
    return (
      <div
        className="inline-flex items-center justify-end gap-2.5"
        title="Kendinize yetki veremezsiniz"
      >
        <Lock aria-hidden="true" className="size-3.5 text-[var(--text-secondary)]" />
        <button
          type="button"
          role="switch"
          aria-checked={false}
          aria-label="Kendinize yetki veremezsiniz"
          disabled
          className="relative h-[26px] w-[44px] shrink-0 cursor-not-allowed rounded-full bg-[var(--bg-muted)] opacity-50"
        >
          <span className="absolute top-[3px] left-[3px] size-5 rounded-full bg-[var(--bg-surface)] shadow-xs" />
        </button>
      </div>
    );
  }

  if (!hasGrant && !member.isProgramTeam) {
    return <span className="text-xs text-[var(--text-secondary)]">Kapalı</span>;
  }

  return (
    <div className="inline-flex items-center justify-end gap-2.5">
      <span
        className={`text-xs font-semibold ${
          hasGrant ? "text-[var(--accent-text)]" : "text-[var(--text-secondary)]"
        }`}
      >
        {hasGrant ? "Yetkili" : "Kapalı"}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={hasGrant}
        aria-label={hasGrant ? `${label} için yetkiyi geri al` : `${label} için yetki ver`}
        onClick={hasGrant ? onRevoke : onGrant}
        className={`relative h-[26px] w-[44px] shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-default)] ${
          hasGrant ? "bg-[var(--accent-default)]" : "bg-[var(--bg-muted)]"
        }`}
      >
        <span
          className={`absolute top-[3px] size-5 rounded-full bg-[var(--bg-surface)] shadow-xs transition-all ${
            hasGrant ? "left-[21px]" : "left-[3px]"
          }`}
        />
      </button>
    </div>
  );
}

function FeedbackMessage({ feedback }: { feedback: Feedback }) {
  return (
    <StatusMessage variant={feedback.type === "error" ? "error" : "success"} className="text-base">
      {feedback.message}
    </StatusMessage>
  );
}

function GrantDialog({
  member,
  onClose,
  onGrant,
  onDone,
}: {
  member: PeerReviewMemberRow | null;
  onClose: () => void;
  onGrant: GrantAction;
  onDone: (feedback: Feedback) => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    if (!member) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await onGrant({ userId: member.userId });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        onDone({ type: "success", message: `${PEER_REVIEW_GRANT_MESSAGES.granted} (${displayLabel(member)})` });
        onClose();
      } catch {
        setError(PEER_REVIEW_GRANT_MESSAGES.grantFailed);
      }
    });
  }

  return (
    <AlertDialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) {
          setError(null);
          onClose();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Hesap yetkisi verilsin mi?</AlertDialogTitle>
          <AlertDialogDescription>
            {member ? displayLabel(member) : ""}, akran değerlendirmelerinde kimin kimi değerlendirdiğini ve
            soru bazındaki yanıtları görebilecek. Yetkiyi istediğiniz zaman geri alabilirsiniz.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <FieldError>{error}</FieldError>}
        <AlertDialogFooter>
          <AlertDialogCancel variant="ghost" disabled={isPending}>
            Vazgeç
          </AlertDialogCancel>
          <AlertDialogAction type="button" onClick={confirm} disabled={isPending}>
            {isPending ? "Veriliyor…" : "Yetki ver"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RevokeDialog({
  member,
  onClose,
  onRevoke,
  onDone,
}: {
  member: PeerReviewMemberRow | null;
  onClose: () => void;
  onRevoke: GrantAction;
  onDone: (feedback: Feedback) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RevokePeerReviewInput, unknown, RevokePeerReviewData>({
    resolver: zodResolver(revokePeerReviewSchema),
    values: { userId: member?.userId ?? "", reason: "" },
  });

  function close() {
    setError(null);
    reset();
    onClose();
  }

  async function onSubmit(values: RevokePeerReviewData) {
    if (!member) return;
    setError(null);
    try {
      const result = await onRevoke(values);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onDone({ type: "success", message: `${PEER_REVIEW_GRANT_MESSAGES.revoked} (${displayLabel(member)})` });
      close();
    } catch {
      setError(PEER_REVIEW_GRANT_MESSAGES.revokeFailed);
    }
  }

  const reasonId = "peer-review-revoke-reason";

  return (
    <AlertDialog
      open={member !== null}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) close();
      }}
    >
      <AlertDialogContent>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
          <AlertDialogHeader>
            <AlertDialogTitle>Yetki geri alınsın mı?</AlertDialogTitle>
            <AlertDialogDescription>
              {member?.isSelf
                ? "Akran değerlendirmelerine ve değerlendirici kimliklerine erişiminiz kalkacak. Yetkiyi size yalnızca başka bir program ekibi üyesi yeniden verebilir."
                : `${member ? displayLabel(member) : ""} artık akran değerlendirmelerine ve değerlendirici kimliklerine erişemeyecek.`}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <Field>
            <FieldLabel htmlFor={reasonId}>Gerekçe (isteğe bağlı)</FieldLabel>
            <Textarea
              id={reasonId}
              maxLength={REVOKE_REASON_MAX_LENGTH}
              disabled={isSubmitting}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={errors.reason ? `${reasonId}-error` : `${reasonId}-help`}
              {...register("reason")}
            />
            {errors.reason?.message ? (
              <FieldError id={`${reasonId}-error`}>{errors.reason.message}</FieldError>
            ) : (
              <FieldDescription id={`${reasonId}-help`}>Gerekçe işlem kaydına yazılır.</FieldDescription>
            )}
          </Field>

          {error && <FieldError>{error}</FieldError>}

          <AlertDialogFooter>
            <AlertDialogCancel variant="ghost" disabled={isSubmitting}>
              Vazgeç
            </AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive" disabled={isSubmitting}>
              {isSubmitting ? "Geri alınıyor…" : "Yetkiyi geri al"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
