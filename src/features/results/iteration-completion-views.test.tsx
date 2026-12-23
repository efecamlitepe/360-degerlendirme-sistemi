import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ilerleme",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import type { OverallCompletionData } from "./completion";
import { loadIterationCompletion, type RawScopedPeriodRow } from "./iteration-completion";
import { OverallCompletionView } from "./overall-completion-view";
import { findTeamDetail, teamDetailPath } from "./team-detail";
import { TeamOverviewView } from "./team-overview-view";

const FALL = { id: 8, name: "Güz 2026 Dönemi", startsOn: "2026-09-01", endsOn: "2027-01-31" };
const SPRING = { id: 9, name: "Bahar 2027 Dönemi", startsOn: "2027-02-15", endsOn: "2027-06-30" };

const PERIODS: RawScopedPeriodRow[] = [
  { id: "sprint", iterationId: 8, status: "active", startsAt: "2026-12-10T09:00:00Z", endsAt: "2026-12-28T18:00:00Z" },
  { id: "old", iterationId: 8, status: "closed", startsAt: "2026-11-10T09:00:00Z", endsAt: "2026-11-28T18:00:00Z" },
];

async function load(requested: string): Promise<OverallCompletionData> {
  const result = await loadIterationCompletion(requested, {
    authorize: async () => ({ ok: true }),
    fetchIterations: async () => [FALL, SPRING],
    fetchPeriods: async () => PERIODS,
    fetchPeriodCompletionSnapshot: async (periodId) => ({
      assignments:
        periodId === "sprint"
          ? [
              { raterId: "u1", raterTeamId: 1, raterType: "self", status: "pending" },
              { raterId: "u2", raterTeamId: 1, raterType: "self", status: "completed" },
            ]
          : [{ raterId: "u1", raterTeamId: 1, raterType: "teammate", status: "completed" }],
      teamNamesById: new Map([[1, "Marketplace"]]),
      userNamesById: new Map([
        ["u1", "Ayşe Yılmaz"],
        ["u2", "Can Demir"],
      ]),
    }),
    now: () => new Date("2026-12-20T09:00:00Z"),
  });
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

describe("program period select (049 EK 1)", () => {
  it("Genel bakış lists program periods and sums their evaluations", async () => {
    const html = renderToStaticMarkup(<TeamOverviewView data={await load("8")} />);
    // Efe (23 Ara): the shared select (inline label, status under the name) instead of a native one.
    expect(html).not.toContain("<select");
    expect(html).toMatch(/<a href="\/genel-bakis\?donem=9"[^>]*>Bahar 2027 Dönemi · Açık<\/a>/);
    expect(html).toMatch(/<a href="\/genel-bakis\?donem=8" aria-current="page"[^>]*>Güz 2026 Dönemi · Açık<\/a>/);
    expect(html).not.toContain("Sprint 3");
    // 3 tasks from two evaluations; the team card keeps the program period in its link.
    expect(html).toContain("2/3 görev");
    expect(html).toContain('href="/ilerleme/ekip/1?donem=8"');
    expect(html).toContain("2 katılımcı");
  });

  it("Genel bakış has the sprint select beside the period select", async () => {
    const sprint = { id: "10", title: "Sprint 1", status: "closed" as const, statusLabel: "Geçmiş", startsAt: "2026-11-10T09:00:00Z", endsAt: "2026-11-28T18:00:00Z" };
    const html = renderToStaticMarkup(
      <TeamOverviewView data={{ ...(await load("8")), sprints: [sprint], selectedSprint: sprint }} />,
    );
    expect(html).not.toContain("Tüm sprintler");
    expect(html).toMatch(/<a href="\/genel-bakis\?donem=8&amp;sprint=10" aria-current="page"[^>]*>Sprint 1 · Geçmiş<\/a>/);
    // Efe (23 Ara): no "Dönem · Sprint" line under the title; the selects show the choice.
    expect(html).toContain('href="/ilerleme/ekip/1?donem=8&amp;sprint=10"');
  });

  it("Değerlendirme takibi: a Sprint select in the Sprint bazlı toolbar; name, dates and links follow the sprint", async () => {
    const one = { id: "10", title: "Sprint 1", status: "closed" as const, statusLabel: "Geçmiş", startsAt: "2026-11-10T09:00:00Z", endsAt: "2026-11-28T18:00:00Z" };
    const two = { ...one, id: "11", title: "Sprint 2", status: "active" as const, statusLabel: "Açık" };
    const data = { ...(await load("8")), sprints: [two, one], selectedSprint: one };
    const html = renderToStaticMarkup(<OverallCompletionView data={data} />);
    // Efe (23 Ara): the sprint is a select (inline label) with its status under each choice, not a button row.
    expect(html).toContain(">Sprint</span>");
    expect(html).not.toContain('role="group" aria-label="Sprint"');
    expect(html).toMatch(/<a href="\/ilerleme\?donem=8&amp;sprint=10" aria-current="page"[^>]*>Sprint 1 · Geçmiş<\/a>/);
    expect(html).toContain('href="/ilerleme?donem=8&amp;sprint=11"');
    expect(html).toContain("10 Kas – 28 Kas 2026, 21:00");
    expect(html).toContain("Değerlendirme tamamlandı");

    const detail = findTeamDetail(data, "1");
    expect(detail?.period).toMatchObject({ id: "8", title: "Güz 2026 Dönemi · Sprint 1", status: "closed" });
    expect(detail?.sprintId).toBe("10");
    expect(teamDetailPath("1", "8", "sure", "10")).toBe("/ilerleme/ekip/1?donem=8&sprint=10&sekme=sure");
  });

  it("Genel bakış: a program period without evaluations shows the empty state and the select", async () => {
    const html = renderToStaticMarkup(<TeamOverviewView data={await load("9")} />);
    expect(html).toContain("Bu dönemde henüz değerlendirme yok.");
    expect(html).toContain('href="/genel-bakis?donem=8"');
  });

  it("İlerleme: one list for the program periods, the view tabs in the header; the period-wide reminder", async () => {
    const html = renderToStaticMarkup(<OverallCompletionView data={await load("8")} />);
    expect(html).toContain("Güz 2026 Dönemi");
    expect(html).toContain("Bahar 2027 Dönemi");
    // Efe (21 Ara): no per-person reminder list (the Bekleyenler card left).
    expect(html).not.toContain("için hatırlatma gönder");
    expect(html).toContain("Hepsine hatırlat");
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('href="/ilerleme?donem=9"');
    // Tabs beside the reminder, the period list below them.
    // Efe (23 Ara): the view tabs at the top, then one toolbar: Dönem on the left, Hepsine hatırlat on the right.
    expect(html.indexOf("Sprint bazlı")).toBeLessThan(html.indexOf(">Dönem</span>"));
    expect(html.indexOf(">Dönem</span>")).toBeLessThan(html.indexOf("Hepsine hatırlat"));
    expect(html).not.toContain("anlık tamamlanma durumu");
    // Hepsine hatırlat: the primary (filled accent) button with a bell.
    expect(html).toMatch(/lucide-bell[\s\S]{0,400}Hepsine hatırlat/);
  });

  it("İlerleme: a program period without evaluations shows the empty state", async () => {
    const html = renderToStaticMarkup(<OverallCompletionView data={await load("9")} />);
    expect(html).toContain("Bu dönemde henüz değerlendirme yok.");
    expect(html).toContain('href="/ilerleme?donem=8"');
  });

  it("team detail links to the program period's evaluations", async () => {
    const detail = findTeamDetail(await load("8"), "1");
    expect(detail?.assignmentsLink).toEqual({
      href: "/donemler?donem=8",
      label: "Program döneminin değerlendirmeleri",
    });
    expect(teamDetailPath("1", "8")).toBe("/ilerleme/ekip/1?donem=8");
  });
});
