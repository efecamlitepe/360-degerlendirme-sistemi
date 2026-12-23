import { describe, expect, it } from "vitest";

import {
  averagePercent,
  formatAverage,
  isTwoWayType,
  parseTypeDirection,
  partnerCards,
  questionAverages,
  rateeRows,
  suggestionTexts,
  toTypeScoreRow,
  typeDirectionHref,
  typeDirectionLabels,
  typeFormHref,
  typePageSubtitle,
  typePageTabs,
  type TypeQuestion,
  type TypeScoreRow,
} from "./evaluation-type-page";

function task(raterType: string, raterId: string | null, rateeId: string, rateeName: string, status = "completed") {
  return { raterType, raterId, rateeId, rateeName, status };
}

function score(participantId: string, raterType: string, questionId: string, value: number, raterKey = "k"): TypeScoreRow {
  return { participantId, raterType, raterKey, questionId, score: value };
}

const questions: TypeQuestion[] = [
  { id: "q2", body: "İkinci", position: 2, questionType: "scale", raterTypes: ["progress_survey"] },
  { id: "q1", body: "Birinci", position: 1, questionType: "scale", raterTypes: ["progress_survey", "member_to_lead"] },
  { id: "q3", body: "Önerin", position: 3, questionType: "open_ended", raterTypes: ["progress_survey"] },
];

describe("parseTypeDirection / typeDirectionHref", () => {
  it("defaults to the participants side", () => {
    expect(parseTypeDirection(undefined)).toBe("hak");
    expect(parseTypeDirection("x")).toBe("hak");
    expect(parseTypeDirection(["den"])).toBe("den");
  });

  it("adds ?yon=den only for the other side", () => {
    expect(typeDirectionHref("p1", "lead", "hak")).toBe("/donemler/p1/tur/lead");
    expect(typeDirectionHref("p1", "lead", "den")).toBe("/donemler/p1/tur/lead?yon=den");
  });

  it("names the segment after the type", () => {
    expect(typeDirectionLabels("mentor")).toEqual({ hak: "Katılımcılar hakkında", den: "Mentor hakkında" });
  });

  it("knows the two-way types", () => {
    expect(isTwoWayType("lead")).toBe(true);
    expect(isTwoWayType("technical")).toBe(true);
    expect(isTwoWayType("teammate")).toBe(false);
    expect(isTwoWayType("progress_survey")).toBe(false);
  });
});

describe("typePageTabs", () => {
  it("always lists the six types in prototype order, never program team", () => {
    const tabs = typePageTabs([
      task("mentor", "m1", "u1", "Ali"),
      task("progress_survey", "u1", "u1", "Ali"),
      task("program_team", "p1", "u1", "Ali"),
      task("member_to_technical_lead", "u1", "t1", "Tuna", "pending"),
    ]);
    expect(tabs.map((tab) => tab.label)).toEqual(["İlerleme anketi", "Öz", "Akran", "Lead", "Teknik", "Mentor"]);
    expect(tabs.find((tab) => tab.key === "technical")).toMatchObject({ completed: 0, assigned: 1 });
    expect(tabs.find((tab) => tab.key === "progress_survey")).toMatchObject({ completed: 1, assigned: 1 });
    expect(tabs.find((tab) => tab.key === "self")).toMatchObject({ completed: 0, assigned: 0 });
  });

  it("shows all six tabs even without any task", () => {
    expect(typePageTabs([])).toHaveLength(6);
  });
});

describe("typePageSubtitle / typeFormHref", () => {
  it("joins code, squad and completion", () => {
    expect(
      typePageSubtitle(
        { teamId: 1, teamName: "Divizyon Günlüğü", sprintName: "Sprint 1", title: null },
        { completed: 14, assigned: 14 },
      ),
    ).toBe("SPR-01 · Divizyon Günlüğü · 14 / 14 tamamlandı");
  });

  it("opens the questions, or the answers of an inventory period", () => {
    expect(typeFormHref({ id: "p1", source: "system" })).toBe("/donemler/p1/sorular");
    expect(typeFormHref({ id: "p1", source: "baseline_inventory" })).toBe("/donemler/p1/cevaplar");
  });
});

describe("formatAverage / averagePercent", () => {
  it("uses a comma and one decimal", () => {
    expect(formatAverage(4.06)).toBe("4,1");
    expect(formatAverage(null)).toBe("–");
  });

  it("maps 0–5 to 0–100", () => {
    expect(averagePercent(2.5)).toBe(50);
    expect(averagePercent(null)).toBe(0);
    expect(averagePercent(7)).toBe(100);
  });
});

describe("questionAverages", () => {
  it("lists closed questions of the relation in form order with their mean", () => {
    const result = questionAverages(
      questions,
      [score("u1", "progress_survey", "q1", 4), score("u2", "progress_survey", "q1", 5), score("u1", "self", "q2", 1)],
      "progress_survey",
    );
    expect(result).toEqual([
      { questionId: "q1", body: "Birinci", average: 4.5 },
      { questionId: "q2", body: "İkinci", average: null },
    ]);
  });
});

describe("suggestionTexts", () => {
  it("flattens, trims and sorts the relation's texts", () => {
    expect(
      suggestionTexts(
        [
          { raterType: "progress_survey", texts: ["  Zaman ", "Çok iyi", ""] },
          { raterType: "progress_survey", texts: ["Az toplantı"] },
          { raterType: "self", texts: ["Gizli"] },
        ],
        "progress_survey",
      ),
    ).toEqual(["Az toplantı", "Çok iyi", "Zaman"]);
  });
});

describe("rateeRows", () => {
  it("shows Tamamlandı / Bekliyor for a single task", () => {
    const rows = rateeRows(
      [task("self", "u1", "u1", "Ali"), task("self", "u2", "u2", "Ece", "pending")],
      [score("u1", "self", "q1", 4)],
      "self",
    );
    expect(rows).toEqual([
      expect.objectContaining({ name: "Ali", responseLabel: "Tamamlandı", average: 4 }),
      expect.objectContaining({ name: "Ece", responseLabel: "Bekliyor", average: null }),
    ]);
    expect(rows[0]).not.toHaveProperty("belowThreshold");
  });

  // PO, 22 Aralık 2026: en az 3 yanıt şartı kalktı; akran ortalaması ilk yanıttan itibaren görünür.
  it("shows a peer average from two answers", () => {
    const tasks = [
      task("teammate", "u2", "u1", "Ali"),
      task("teammate", "u3", "u1", "Ali"),
      task("teammate", "u4", "u1", "Ali", "pending"),
    ];
    const [row] = rateeRows(tasks, [score("u1", "teammate", "q1", 5), score("u1", "teammate", "q1", 3)], "teammate");
    expect(row).toMatchObject({ responseLabel: "2 / 3", average: 4 });
  });

  it("shows a peer average from a single answer", () => {
    const tasks = [task("teammate", "u2", "u1", "Ali"), task("teammate", "u3", "u1", "Ali", "pending")];
    const [row] = rateeRows(tasks, [score("u1", "teammate", "q1", 2)], "teammate");
    expect(row).toMatchObject({ responseLabel: "1 / 2", average: 2 });
  });

  it("shows no peer average (not 0) without any answer", () => {
    const tasks = [task("teammate", "u2", "u1", "Ali", "pending")];
    expect(rateeRows(tasks, [], "teammate")[0]).toMatchObject({ responseLabel: "0 / 1", average: null });
  });

  it("never puts a rater id or name of a peer into the row", () => {
    const tasks = [task("teammate", "peer-secret", "u1", "Ali")];
    const [row] = rateeRows(tasks, [score("u1", "teammate", "q1", 4, "key-1")], "teammate");
    expect(JSON.stringify(row)).not.toContain("peer-secret");
  });

  it("shows a peer average from three answers", () => {
    const tasks = ["u2", "u3", "u4"].map((id) => task("teammate", id, "u1", "Ali"));
    const scores = [3, 4, 5].map((value, index) => score("u1", "teammate", "q1", value, `k${index}`));
    expect(rateeRows(tasks, scores, "teammate")[0]).toMatchObject({ responseLabel: "3 / 3", average: 4 });
  });

  it("uses only the forward direction of a two-way type", () => {
    const rows = rateeRows(
      [task("lead", "l1", "u1", "Ali"), task("member_to_lead", "u1", "l1", "Lale")],
      [score("u1", "lead", "q1", 2)],
      "lead",
    );
    expect(rows.map((row) => row.name)).toEqual(["Ali"]);
    expect(rows[0]?.average).toBe(2);
  });
});

describe("partnerCards", () => {
  // PO, 22 Aralık 2026: en az 3 yanıt şartı kalktı; ortalama ilk yanıttan itibaren görünür.
  it("shows averages from a single answer", () => {
    const tasks = [
      task("member_to_lead", "u1", "l1", "Lale"),
      task("member_to_lead", "u2", "l1", "Lale", "pending"),
    ];
    expect(partnerCards(tasks, [score("l1", "member_to_lead", "q1", 5)], questions, "member_to_lead")).toEqual([
      { partnerId: "l1", name: "Lale", answered: 1, total: 2, criteria: [{ questionId: "q1", body: "Birinci", average: 5 }] },
    ]);
  });

  it("shows averages from two answers and never names who answered", () => {
    const tasks = [task("member_to_lead", "u1-secret", "l1", "Lale"), task("member_to_lead", "u2-secret", "l1", "Lale")];
    const scores = [score("l1", "member_to_lead", "q1", 2, "k1"), score("l1", "member_to_lead", "q1", 4, "k2")];
    const [card] = partnerCards(tasks, scores, questions, "member_to_lead");
    expect(card).toMatchObject({ answered: 2, total: 2, criteria: [{ questionId: "q1", average: 3 }] });
    expect(JSON.stringify(card)).not.toMatch(/u[12]-secret/);
  });

  it("gives an empty list (not null, not 0) when nobody answered yet", () => {
    const tasks = [task("member_to_lead", "u1", "l1", "Lale", "pending")];
    expect(partnerCards(tasks, [], questions, "member_to_lead")).toEqual([
      { partnerId: "l1", name: "Lale", answered: 0, total: 1, criteria: [] },
    ]);
  });

  it("averages each criterion from three answers", () => {
    const tasks = ["u1", "u2", "u3"].map((id) => task("member_to_lead", id, "l1", "Lale"));
    const scores = [3, 4, 5].map((value, index) => score("l1", "member_to_lead", "q1", value, `k${index}`));
    expect(partnerCards(tasks, scores, questions, "member_to_lead")[0]).toMatchObject({
      answered: 3,
      total: 3,
      criteria: [{ questionId: "q1", body: "Birinci", average: 4 }],
    });
  });
});

describe("toTypeScoreRow", () => {
  it("keeps the key and drops the rater id", () => {
    expect(
      toTypeScoreRow({
        participant_id: "u1",
        rater_type: "teammate",
        rater_key: "abc",
        period_question_id: "q1",
        score: "4.00",
      }),
    ).toEqual({ participantId: "u1", raterType: "teammate", raterKey: "abc", questionId: "q1", score: 4 });
  });
});
