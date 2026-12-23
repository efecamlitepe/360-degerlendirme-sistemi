import { describe, expect, it, vi } from "vitest";

import {
  findSelectedTeam,
  loadTeamResults,
  type LoadTeamResultsDeps,
  parseSprintParam,
  TEAM_RESULTS_MESSAGES,
} from "./load-team-results";

function makeDeps(overrides: Partial<LoadTeamResultsDeps> = {}): LoadTeamResultsDeps {
  return {
    authorize: vi.fn(async () => ({ ok: true as const })),
    listPublishedPeriods: vi.fn(async (): Promise<unknown> => [
      { id: "p-old-a", published_at: null, source: "system", sprint_id: 1, team_id: 10, result_status: "published" },
      { id: "p-new-a", published_at: null, source: "system", sprint_id: 2, team_id: 10, result_status: "published" },
      { id: "p-new-b", published_at: null, source: "system", sprint_id: 2, team_id: 20, result_status: "published" },
      { id: "p-approved", published_at: null, source: "system", sprint_id: 3, team_id: 10, result_status: "approved" },
      { id: "p-import", published_at: null, source: "system", sprint_id: null, team_id: null, result_status: "published" },
    ]),
    listSprints: vi.fn(async (): Promise<unknown> => [
      { id: 1, name: "Sprint 1", starts_on: "2026-11-02" },
      { id: 2, name: "Sprint 2", starts_on: "2026-11-16" },
    ]),
    listTeams: vi.fn(async (): Promise<unknown> => [
      { id: 10, name: "Squad Alfa" },
      { id: 20, name: "Squad Beta" },
    ]),
    listPeriodResults: vi.fn(async (): Promise<unknown> => [
      { period_id: "p-new-a", average_score: "3.80" },
      { period_id: "p-new-b", average_score: null },
    ]),
    listParticipantResults: vi.fn(async (): Promise<unknown> => [
      {
        period_id: "p-new-a",
        participant_id: "u1",
        competency_id: "c1",
        rater_type: "self",
        rater_id: null,
        avg_score: "4.00",
        rater_count: 1,
        hidden_by_threshold: false,
      },
    ]),
    listCompetencies: vi.fn(async (): Promise<unknown> => [{ id: "c1", name: "İletişim" }]),
    listSprintPeriods: vi.fn(async (): Promise<unknown> => [
      { id: "p-new-a", source: "system", team_id: 10, result_status: "published", published_at: "2026-11-28T10:00:00Z" },
      { id: "p-new-b", source: "system", team_id: 20, result_status: "published", published_at: "2026-11-28T10:00:00Z" },
      { id: "p-new-c", source: "system", team_id: 30, result_status: "pending", published_at: null },
      { id: "p-inv", source: "baseline_inventory", team_id: 40, result_status: "published", published_at: null },
    ]),
    listPeriodTotals: vi.fn(async (): Promise<unknown> => [
      { period_id: "p-new-a", total_score: "4.00", scored_count: 1 },
      { period_id: "p-new-b", total_score: "2.00", scored_count: 1 },
    ]),
    listProgramParticipantResults: vi.fn(async (): Promise<unknown> => [
      {
        period_id: "p-new-a",
        participant_id: "u1",
        competency_id: "c1",
        rater_type: null,
        rater_id: null,
        avg_score: "3.50",
        rater_count: 5,
        hidden_by_threshold: false,
      },
      {
        period_id: "p-new-b",
        participant_id: "u2",
        competency_id: "c1",
        rater_type: null,
        rater_id: null,
        avg_score: "4.50",
        rater_count: 5,
        // Eski dönemden kalan bayrak: artık okunmaz, puan sayılır (PO, 22 Aralık 2026).
        hidden_by_threshold: true,
      },
    ]),
    logError: vi.fn(),
    ...overrides,
  };
}

describe("parseSprintParam", () => {
  it("yalnızca pozitif tam sayıyı kabul eder", () => {
    expect(parseSprintParam("12")).toBe(12);
    expect(parseSprintParam("0")).toBeNull();
    expect(parseSprintParam("-1")).toBeNull();
    expect(parseSprintParam("1.5")).toBeNull();
    expect(parseSprintParam("abc")).toBeNull();
    expect(parseSprintParam(["1", "2"])).toBeNull();
    expect(parseSprintParam(undefined)).toBeNull();
  });
});

describe("findSelectedTeam (birden çok değerlendirme)", () => {
  const teams = [
    { periodId: "a1", teamId: 10, round: 1 },
    { periodId: "a2", teamId: 10, round: 2 },
    { periodId: "b1", teamId: 20, round: 1 },
  ];

  it("ekip ve sıra eşleşen satırı seçer; sıra yoksa ekibin ilkini, ekip yoksa listenin ilkini", () => {
    expect(findSelectedTeam(teams, 10, 2)?.periodId).toBe("a2");
    expect(findSelectedTeam(teams, 10, null)?.periodId).toBe("a1");
    expect(findSelectedTeam(teams, 10, 9)?.periodId).toBe("a1");
    expect(findSelectedTeam(teams, 99, 2)?.periodId).toBe("a1");
    expect(findSelectedTeam([], 10, 1)).toBeUndefined();
  });

});

describe("loadTeamResults kapsamı: dönem → sprint → ekip (Efe, 22 Ara)", () => {
  it("ekip seçiliyse satırlar, Program geneli ve sprint karşılaştırması yalnız o ekipten; seçici bütün ekipleri listeler", async () => {
    const deps = makeDeps();
    const result = await loadTeamResults(2, deps, { teamId: 20 });
    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedSprint?.id).toBe(2);
    expect(result.data.teamOptions).toEqual([
      { id: 10, name: "Squad Alfa" },
      { id: 20, name: "Squad Beta" },
    ]);
    expect(result.data.selectedTeamId).toBe(20);
    expect(result.data.teams.map((t) => t.periodId)).toEqual(["p-new-b"]);
    expect(deps.listPeriodResults).toHaveBeenCalledWith(["p-new-b"]);
    expect(deps.listProgramParticipantResults).toHaveBeenCalledWith(["p-new-b"]);
    expect(deps.listPeriodTotals).toHaveBeenCalledWith(["p-new-b"]);
    expect(result.data.programOverview?.overall.average).toBe(2);
    expect(result.data.sprintComparison?.rows.map((r) => [r.sprintId, r.average])).toEqual([
      [1, null],
      [2, 2],
    ]);
  });

  it("sprintte olmayan ekip Tüm ekipler olur", async () => {
    const result = await loadTeamResults(2, makeDeps(), { teamId: 99 });
    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedTeamId).toBeNull();
    expect(result.data.teams.map((t) => t.periodId).toSorted()).toEqual(["p-new-a", "p-new-b"]);
  });

  it("ekip yalnız adresteki sprint seçildiyse uygulanır: sprint yok ya da dönemde değilse (eski bağlantı) gizli filtre yok", async () => {
    // ?sprint= yok: sayfa en son sprinte düşer, ekip seçici görünmez.
    const noSprint = await loadTeamResults(null, makeDeps(), { teamId: 20 });
    if (!noSprint.ok) throw new Error(noSprint.message);
    expect(noSprint.data.selectedSprint?.id).toBe(2);
    expect(noSprint.data.selectedTeamId).toBeNull();
    expect(noSprint.data.teams.map((t) => t.periodId).toSorted()).toEqual(["p-new-a", "p-new-b"]);

    // Eski bağlantı: sprint 2 seçili dönemde (7) değil; sayfa dönemin sprintine (1) düşer, ekip 10 uygulanmaz.
    const listSprints = vi.fn(async (): Promise<unknown> => [
      { id: 1, name: "Sprint 1", starts_on: "2026-11-02", iteration_id: 7 },
      { id: 2, name: "Sprint 2", starts_on: "2026-11-16", iteration_id: 8 },
    ]);
    const listSprintPeriods = vi.fn(async (): Promise<unknown> => [
      { id: "p-old-a", source: "system", team_id: 10, result_status: "published", published_at: null },
      { id: "p-old-b", source: "system", team_id: 20, result_status: "published", published_at: null },
    ]);
    const deps = makeDeps({ listSprints, listSprintPeriods });
    const stale = await loadTeamResults(2, deps, { iterationId: 7, teamId: 10 });
    if (!stale.ok) throw new Error(stale.message);
    expect(stale.data.selectedSprint?.id).toBe(1);
    expect(stale.data.selectedTeamId).toBeNull();
    // Program geneli sprintin bütün ekiplerinden (ekip 10'la süzülmedi).
    expect(deps.listPeriodTotals).toHaveBeenCalledWith(["p-old-a", "p-old-b"]);
  });

  it("dönem seçiliyse yalnız o iterasyonun sprintleri; sprinti olmayan dönem boş döner", async () => {
    const listSprints = vi.fn(async (): Promise<unknown> => [
      { id: 1, name: "Sprint 1", starts_on: "2026-11-02", iteration_id: 7 },
      { id: 2, name: "Sprint 2", starts_on: "2026-11-16", iteration_id: 8 },
    ]);
    const inSeven = await loadTeamResults(2, makeDeps({ listSprints }), { iterationId: 7 });
    if (!inSeven.ok) throw new Error(inSeven.message);
    expect(inSeven.data.sprints.map((s) => s.id)).toEqual([1]);
    expect(inSeven.data.selectedSprint?.id).toBe(1);
    expect(inSeven.data.iterationId).toBe(7);

    const empty = await loadTeamResults(null, makeDeps({ listSprints }), { iterationId: 9 });
    expect(empty.ok && empty.data.selectedSprint).toBeNull();
    expect(empty.ok && empty.data.sprints).toEqual([]);
  });
});

describe("loadTeamResults", () => {
  it("yetki yoksa veri okumadan reddeder (AC1)", async () => {
    const deps = makeDeps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkin yok." })) });

    const result = await loadTeamResults(null, deps);

    expect(result).toEqual({ ok: false, message: "Yetkin yok." });
    expect(deps.listPublishedPeriods).not.toHaveBeenCalled();
  });

  it("yalnızca yayımlanmış, sprinti ve ekibi olan dönemlerin sprintlerini yeniden eskiye listeler (AC1, AC2)", async () => {
    const deps = makeDeps();

    const result = await loadTeamResults(null, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.sprints).toMatchObject([
      { id: 2, name: "Sprint 2" },
      { id: 1, name: "Sprint 1" },
    ]);
    expect(deps.listSprints).toHaveBeenCalledWith([1, 2]);
  });

  it("sprint seçilmediyse en yeni sprintin ekiplerini gösterir", async () => {
    const deps = makeDeps();

    const result = await loadTeamResults(null, deps);

    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedSprint).toMatchObject({ id: 2, name: "Sprint 2" });
    expect(deps.listPeriodResults).toHaveBeenCalledWith(["p-new-a", "p-new-b"]);
    expect(result.data.teams.map((t) => [t.teamName, t.overall])).toEqual([
      ["Squad Alfa", 3.8],
      ["Squad Beta", null],
    ]);
    expect(result.data.teams[0]?.competencies[0]?.relations[0]).toEqual({
      relation: "self",
      score: 4,
      participantCount: 1,
    });
  });

  it("seçilen sprintin ekiplerini gösterir (AC2)", async () => {
    const deps = makeDeps();

    const result = await loadTeamResults(1, deps);

    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedSprint).toMatchObject({ id: 1, name: "Sprint 1" });
    expect(deps.listParticipantResults).toHaveBeenCalledWith(["p-old-a"]);
  });

  it("envanter dönemlerini sprinti ve ekibi olsa da ekip sonuçlarına almaz", async () => {
    const deps = makeDeps({
      listPublishedPeriods: vi.fn(async (): Promise<unknown> => [
        { id: "p-sys", published_at: null, source: "system", sprint_id: 2, team_id: 10, result_status: "published" },
        { id: "p-inv", published_at: null, source: "baseline_inventory", sprint_id: 2, team_id: 20, result_status: "published" },
        { id: "p-end", published_at: null, source: "end_inventory", sprint_id: 2, team_id: 20, result_status: "published" },
      ]),
    });

    const result = await loadTeamResults(null, deps);

    if (!result.ok) throw new Error(result.message);
    expect(result.data.teams.map((t) => t.periodId)).toEqual(["p-sys"]);
  });

  it("aynı ekip sprintte iki kez değerlendirildiyse ikisini de sırasıyla ayrı gösterir (Efe, 21 Ara)", async () => {
    const deps = makeDeps({
      listPublishedPeriods: vi.fn(async (): Promise<unknown> => [
        { id: "p-a2", published_at: "2026-12-10T09:00:00Z", source: "system", sprint_id: 2, team_id: 10, result_status: "published", round: 2 },
        { id: "p-a1", published_at: "2026-12-01T09:00:00Z", source: "system", sprint_id: 2, team_id: 10, result_status: "published", round: 1 },
        { id: "p-b", published_at: "2026-12-02T09:00:00Z", source: "system", sprint_id: 2, team_id: 20, result_status: "published" },
      ]),
    });

    const result = await loadTeamResults(null, deps);

    if (!result.ok) throw new Error(result.message);
    expect(result.data.teams.map((t) => [t.periodId, t.teamName, t.round])).toEqual([
      ["p-a1", "Squad Alfa · 1. değerlendirme", 1],
      ["p-a2", "Squad Alfa · 2. değerlendirme", 2],
      ["p-b", "Squad Beta", 1],
    ]);
    expect(deps.listPeriodResults).toHaveBeenCalledWith(["p-a2", "p-a1", "p-b"]);
    expect(deps.listParticipantResults).toHaveBeenCalledWith(["p-a2", "p-a1", "p-b"]);
  });

  it("yayımlanmış sonucu olmayan sprint seçilirse en yeni sprinte döner", async () => {
    const deps = makeDeps();

    const result = await loadTeamResults(3, deps);

    if (!result.ok) throw new Error(result.message);
    expect(result.data.selectedSprint?.id).toBe(2);
  });

  it("yayımlanmış dönem yoksa boş liste döner", async () => {
    const deps = makeDeps({ listPublishedPeriods: vi.fn(async (): Promise<unknown> => []) });

    const result = await loadTeamResults(null, deps);

    expect(result).toEqual({ ok: true, data: { sprints: [], selectedSprint: null, teams: [], programOverview: null } });
    expect(deps.listSprints).not.toHaveBeenCalled();
  });

  it("yetkinlik yoksa yetkinlik adlarını sorgulamaz", async () => {
    const deps = makeDeps({
      listParticipantResults: vi.fn(async (): Promise<unknown> => []),
      listProgramParticipantResults: vi.fn(async (): Promise<unknown> => []),
    });

    const result = await loadTeamResults(null, deps);

    expect(result.ok).toBe(true);
    expect(deps.listCompetencies).not.toHaveBeenCalled();
  });

  it("okuma hatasında kaydeder ve Türkçe mesaj döner", async () => {
    const error = new Error("db down");
    const deps = makeDeps({ listPeriodResults: vi.fn(async () => Promise.reject(error)) });

    const result = await loadTeamResults(null, deps);

    expect(result).toEqual({ ok: false, message: TEAM_RESULTS_MESSAGES.loadFailed });
    expect(deps.logError).toHaveBeenCalledWith(error);
  });

  it("adds the Program Geneli section for the selected sprint (T6.3.1-02)", async () => {
    const deps = makeDeps();

    const result = await loadTeamResults(2, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(deps.listSprintPeriods).toHaveBeenCalledWith(2);
    // Envanter dönemi sayılmaz; yayımlanmamış ekip sayıya girer ama okunmaz.
    expect(deps.listPeriodTotals).toHaveBeenCalledWith(["p-new-a", "p-new-b"]);
    expect(result.data.programOverview).toEqual({
      teamCount: 3,
      publishedTeamCount: 2,
      overall: { average: 3, count: 2 },
      // (3,5 + 4,5) / 2: eski hidden_by_threshold = true satırı da ortalamaya girer.
      competencies: [{ competencyId: "c1", name: "İletişim", average: 4, count: 2 }],
    });
  });

  it("counts an old peer row marked hidden_by_threshold with 1 rater in the team competency score", async () => {
    const deps = makeDeps({
      listParticipantResults: vi.fn(async (): Promise<unknown> => [
        {
          period_id: "p-new-a",
          participant_id: "u1",
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: null,
          avg_score: "2.00",
          rater_count: 1,
          hidden_by_threshold: true,
        },
        {
          period_id: "p-new-a",
          participant_id: "u2",
          competency_id: "c1",
          rater_type: "teammate",
          rater_id: null,
          avg_score: "4.00",
          rater_count: 2,
          hidden_by_threshold: false,
        },
      ]),
    });

    const result = await loadTeamResults(2, deps);

    if (!result.ok) throw new Error(result.message);
    const alfa = result.data.teams.find((t) => t.teamName === "Squad Alfa");
    expect(alfa?.competencies[0]?.relations.find((r) => r.relation === "teammate")).toEqual({
      relation: "teammate",
      score: 3,
      participantCount: 2,
    });
  });

  it("does not read scores when the sprint has no published team period", async () => {
    const deps = makeDeps({
      listSprintPeriods: vi.fn(async (): Promise<unknown> => [
        { id: "p-new-c", source: "system", team_id: 30, result_status: "approved", published_at: null },
      ]),
    });

    const result = await loadTeamResults(2, deps);

    // Program Geneli bu sprintin yayımlanmamış dönemini okumaz (sprint trendi yalnız yayımlanmış dönemleri okur).
    expect(deps.listPeriodTotals).not.toHaveBeenCalledWith(expect.arrayContaining(["p-new-c"]));
    expect(result.ok && result.data.programOverview).toEqual({
      teamCount: 1,
      publishedTeamCount: 0,
      overall: { average: null, count: 0 },
      competencies: [],
    });
  });

  it("seçili sprint dönemlerinin görevlerinden ekip katılımını türetir", async () => {
    const listPeriodAssignments = vi.fn(async (): Promise<unknown> => [
      { period_id: "p-new-a", rater_id: "u1", status: "completed", removed_at: null },
      { period_id: "p-new-a", rater_id: "u2", status: "pending", removed_at: null },
    ]);
    const result = await loadTeamResults(2, makeDeps({ listPeriodAssignments }));

    expect(listPeriodAssignments).toHaveBeenCalledWith(["p-new-a", "p-new-b"]);
    expect(result.ok && result.data.participationByPeriod).toEqual({ "p-new-a": { raterCount: 1, percent: 50 } });
  });

  it("görev okuyucusu verilmezse katılım alanını eklemez", async () => {
    const result = await loadTeamResults(2, makeDeps());
    expect(result.ok && "participationByPeriod" in result.data).toBe(false);
  });

  it("direktörde görevler boşken get_team_participation RPC verisinden katılım yüzdesini üretir", async () => {
    const listPeriodAssignments = vi.fn(async (): Promise<unknown> => []);
    const listTeamParticipation = vi.fn(async (): Promise<unknown> => [
      { period_id: "p-new-a", team_id: 10, assigned_count: 20, completed_count: 12, participation_rate: 60 },
      { period_id: "p-other", team_id: 99, assigned_count: 10, completed_count: 10, participation_rate: 100 },
    ]);
    const result = await loadTeamResults(2, makeDeps({ listPeriodAssignments, listTeamParticipation }));

    expect(listTeamParticipation).toHaveBeenCalledTimes(1);
    expect(result.ok && result.data.participationByPeriod).toEqual({
      "p-new-a": { raterCount: null, percent: 60 },
    });
  });
});

describe("loadTeamResults özet verisi (086)", () => {
  // Sahte veri: Kasım (10) ve Aralık (11) dönemleri, her birinde "Sprint 1" (iki ekip).
  const overviewDeps = (overrides: Partial<LoadTeamResultsDeps> = {}) =>
    makeDeps({
      listPublishedPeriods: vi.fn(async (): Promise<unknown> => [
        { id: "k-a", published_at: null, source: "system", sprint_id: 1, team_id: 10, result_status: "published" },
        { id: "a-a", published_at: null, source: "system", sprint_id: 2, team_id: 10, result_status: "published" },
        { id: "a-b", published_at: null, source: "system", sprint_id: 2, team_id: 20, result_status: "published" },
      ]),
      listSprints: vi.fn(async (): Promise<unknown> => [
        { id: 1, name: "Sprint 1", starts_on: "2026-11-02", iteration_id: 10 },
        { id: 2, name: "Sprint 1", starts_on: "2026-12-01", iteration_id: 11 },
      ]),
      listPeriodTotals: vi.fn(async (): Promise<unknown> => [
        { period_id: "k-a", total_score: "8.00", scored_count: 2 },
        { period_id: "a-a", total_score: "4.50", scored_count: 1 },
        { period_id: "a-b", total_score: "4.00", scored_count: 1 },
      ]),
      listTeamParticipation: vi.fn(async (): Promise<unknown> => [
        { period_id: "a-a", team_id: 10, assigned_count: 4, completed_count: 3, participation_rate: 75 },
        { period_id: "a-b", team_id: 20, assigned_count: 4, completed_count: 4, participation_rate: 100 },
      ]),
      listIterations: vi.fn(async (): Promise<unknown> => [
        { id: 10, name: "Kasım 2026 dönemi" },
        { id: 11, name: "Aralık 2026 dönemi" },
      ]),
      listPeriodParticipants: vi.fn(async (): Promise<unknown> => [
        { period_id: "a-a", participant_id: "kisi-1" },
        { period_id: "a-b", participant_id: "kisi-2" },
        { period_id: "a-b", participant_id: "kisi-2" },
      ]),
      ...overrides,
    });

  it("gösterilen dönemin sprint satırlarını, önceki dönemi, formları ve kişi sayısını taşır", async () => {
    const deps = overviewDeps();
    const result = await loadTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);
    const overview = result.data.overview;
    expect(overview?.iterationId).toBe(11);
    expect(overview?.periods.map((p) => p.label)).toEqual(["Kasım", "Aralık"]);
    expect(overview?.rows).toEqual([
      { sprintId: 2, sprintName: "Sprint 1", iterationId: 10, average: 4, people: 2, distinctPeople: null, submitted: 0, expected: 0 },
      { sprintId: 2, sprintName: "Sprint 1", iterationId: 11, average: 4.25, people: 2, distinctPeople: 2, submitted: 7, expected: 8 },
    ]);
    expect(overview?.peopleCount).toBe(2);
    // Kişi satırları yalnız gösterilen dönemin dönemlerinden okunur.
    expect(deps.listPeriodParticipants).toHaveBeenCalledWith(["a-a", "a-b"]);
    expect(deps.listIterations).toHaveBeenCalledWith([10, 11]);
  });

  it("yetkinlik puanları gösterilen ve önceki dönemin dönemlerinden, birleşik satırlardan okunur", async () => {
    const listProgramParticipantResults = vi.fn(async (ids: string[]): Promise<unknown> => {
      const rows = [
        { period_id: "k-a", participant_id: "kisi-1", competency_id: "c1", rater_type: null, rater_id: null, avg_score: "4.00", rater_count: 3 },
        { period_id: "a-a", participant_id: "kisi-1", competency_id: "c1", rater_type: null, rater_id: null, avg_score: "4.40", rater_count: 3 },
        { period_id: "a-b", participant_id: "kisi-2", competency_id: "c1", rater_type: null, rater_id: null, avg_score: "4.20", rater_count: 3 },
        // İlişki satırı yetkinlik puanına girmez.
        { period_id: "a-b", participant_id: "kisi-2", competency_id: "c1", rater_type: "self", rater_id: null, avg_score: "1.00", rater_count: 1 },
      ];
      return rows.filter((row) => ids.includes(row.period_id));
    });
    const deps = overviewDeps({ listProgramParticipantResults });
    const result = await loadTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);
    expect(listProgramParticipantResults).toHaveBeenCalledWith(["k-a", "a-a", "a-b"]);
    const rows = result.data.overview?.competencyRows ?? [];
    expect(rows.map(({ competencyId, name, sprintId, iterationId }) => [competencyId, name, sprintId, iterationId])).toEqual([
      ["c1", "İletişim", 2, 10],
      ["c1", "İletişim", 2, 11],
    ]);
    expect(rows[0].average).toBe(4);
    expect(rows[1].average).toBeCloseTo(4.3);
  });

  it("yetkinlik okuması hata verirse özet yine kurulur, tablo verisi olmaz", async () => {
    let calls = 0;
    const deps = overviewDeps({
      listProgramParticipantResults: vi.fn(async (): Promise<unknown> => {
        calls += 1;
        // İlk çağrı Program geneli; ikinci çağrı özet yetkinlikleri.
        if (calls > 1) throw new Error("bağlantı koptu");
        return [];
      }),
    });
    const result = await loadTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);
    expect(result.data.overview?.rows).toHaveLength(2);
    expect(result.data.overview).not.toHaveProperty("competencyRows");
    expect(deps.logError).toHaveBeenCalled();
  });

  it("yetki yoksa özet verisi de okunmaz", async () => {
    const deps = overviewDeps({ authorize: vi.fn(async () => ({ ok: false as const, message: "Yetkiniz yok." })) });
    const result = await loadTeamResults(null, deps);
    expect(result.ok).toBe(false);
    expect(deps.listIterations).not.toHaveBeenCalled();
    expect(deps.listPeriodParticipants).not.toHaveBeenCalled();
  });

  it("23 Ara: ekip kartları (sprint + ekip); kişiler ve önceki dönem kişi puanları a/b/c tabanı için okunur", async () => {
    const listPeriodMembers = vi.fn(async (): Promise<unknown> => [
      { period_id: "a-a", participant_id: "kisi-1" },
      { period_id: "a-b", participant_id: "kisi-2" },
    ]);
    // kisi-2 Kasım'da ekip 10'un dönemindeydi; ekip 20'nin Kasım sonucu yok → üyelerin Kasım puanı (b).
    const listParticipantOverallScores = vi.fn(async (): Promise<unknown> => [
      { period_id: "k-a", participant_id: "kisi-1", score: "4.10" },
      { period_id: "k-a", participant_id: "kisi-2", score: "3.90" },
    ]);
    const deps = overviewDeps({ listPeriodMembers, listParticipantOverallScores });
    const result = await loadTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);

    expect(listPeriodMembers).toHaveBeenCalledWith(["a-a", "a-b"]);
    expect(listParticipantOverallScores).toHaveBeenCalledWith(["k-a"]);
    // Ekip adları seçili sprintin ve gösterilen dönemin ekiplerinden tek okumada.
    expect(deps.listTeams).toHaveBeenCalledWith([10, 20]);
    const teamRows = result.data.overview?.teamRows ?? [];
    expect(teamRows.map((row) => [row.key, row.teamName, row.average, row.submitted, row.expected])).toEqual([
      ["2-10", "Squad Alfa", 4.5, 3, 4],
      ["2-20", "Squad Beta", 4, 4, 4],
    ]);
    expect(teamRows.map((row) => row.history)).toEqual([
      [{ iterationId: 10, baseline: { value: 4, source: "team" } }],
      [{ iterationId: 10, baseline: { value: 3.9, source: "members" } }],
    ]);
  });

  it("23 Ara: önceki dönem yoksa kişi ve kişi puanı okunmaz, kartlar tabansız kurulur", async () => {
    const listPeriodMembers = vi.fn(async (): Promise<unknown> => []);
    const listParticipantOverallScores = vi.fn(async (): Promise<unknown> => []);
    const deps = overviewDeps({
      listPublishedPeriods: vi.fn(async (): Promise<unknown> => [
        { id: "a-a", published_at: null, source: "system", sprint_id: 2, team_id: 10, result_status: "published" },
      ]),
      listPeriodMembers,
      listParticipantOverallScores,
    });
    const result = await loadTeamResults(null, deps);
    if (!result.ok) throw new Error(result.message);
    expect(listPeriodMembers).not.toHaveBeenCalled();
    expect(listParticipantOverallScores).not.toHaveBeenCalled();
    expect(result.data.overview?.teamRows?.map((row) => [row.key, row.history])).toEqual([["2-10", []]]);
  });

  it("23 Ara: kişi puanı okuması hata verirse sayfa hata gösterir (yanlışlıkla 'Yeni ekip' yazılmaz)", async () => {
    const deps = overviewDeps({
      listPeriodMembers: vi.fn(async (): Promise<unknown> => []),
      listParticipantOverallScores: vi.fn(async (): Promise<unknown> => {
        throw new Error("bağlantı koptu");
      }),
    });
    const result = await loadTeamResults(null, deps);
    expect(result).toEqual({ ok: false, message: TEAM_RESULTS_MESSAGES.loadFailed });
  });

  it("dönem adı ve kişi okuyucusu yoksa özet yine kurulur, kişi sayısı null", async () => {
    const result = await loadTeamResults(null, overviewDeps({ listIterations: undefined, listPeriodParticipants: undefined }));
    if (!result.ok) throw new Error(result.message);
    expect(result.data.overview?.periods.map((p) => p.name)).toEqual(["Dönem 10", "Dönem 11"]);
    expect(result.data.overview?.peopleCount).toBeNull();
  });
});
