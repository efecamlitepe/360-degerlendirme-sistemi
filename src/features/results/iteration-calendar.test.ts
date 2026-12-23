import { describe, expect, it } from "vitest";

import { addDays, computeIterationMilestones, istanbulDay, istanbulEndDay } from "./iteration-calendar";
import { buildTimeline } from "./period-milestones";

/** The local 2026 Güz program period: 1 Ara – 10 Oca, four squad sprints 3–17 Ara. */
const GUZ = {
  iteration: { startsOn: "2026-12-01", endsOn: "2027-01-10" },
  sprints: Array.from({ length: 4 }, () => ({ startsOn: "2026-12-03", endsOn: "2026-12-17" })),
  periods: Array.from({ length: 4 }, () => ({ startsAt: "2026-11-30T21:00:00+00:00", endsAt: "2027-01-10T20:59:00+00:00" })),
};

const brief = (source: Parameters<typeof computeIterationMilestones>[0]) =>
  computeIterationMilestones(source).map((stage) => [stage.title, stage.subtitle, stage.startsOn, stage.endsOn]);

describe("computeIterationMilestones (Efe, 21 Ara)", () => {
  it("builds the six stages in Efe's order from the program period, sprints and evaluations", () => {
    expect(brief(GUZ)).toEqual([
      ["Ana envanter", "Program başı", "2026-12-01", null],
      ["1. iterasyon", null, "2026-12-01", "2026-12-03"],
      ["Sprint geliştirme", null, "2026-12-03", "2026-12-17"],
      ["Showcase", null, "2026-12-18", null],
      ["Değerlendirmeler", null, "2026-12-01", "2027-01-10"],
      ["Ana envanter", "Program sonu", "2027-01-10", null],
    ]);
    expect(computeIterationMilestones(GUZ).map((stage) => stage.sortOrder)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("reads evaluation timestamps as Turkey days (UTC 21:00 the day before is the next day)", () => {
    expect(istanbulDay("2026-11-30T21:00:00+00:00")).toBe("2026-12-01");
    expect(istanbulDay("2026-11-30T20:59:00+00:00")).toBe("2026-11-30");
    expect(istanbulDay("2027-01-10T20:59:00+00:00")).toBe("2027-01-10");
    expect(istanbulDay("2027-01-10T21:00:00+00:00")).toBe("2027-01-11");
    expect(istanbulDay("bozuk")).toBeNull();
  });

  it("reads an end at exactly 00:00 Turkey time as the end of the day before (inceleme K-6)", () => {
    expect(istanbulEndDay("2027-01-10T21:00:00+00:00")).toBe("2027-01-10"); // 11.01 00:00
    expect(istanbulEndDay("2027-01-10T20:59:00+00:00")).toBe("2027-01-10"); // 10.01 23:59
    expect(istanbulEndDay("2027-01-11T06:00:00+00:00")).toBe("2027-01-11"); // 11.01 09:00
    expect(istanbulEndDay("2026-12-31T21:00:00+00:00")).toBe("2026-12-31"); // 01.01 00:00
    expect(istanbulEndDay("bozuk")).toBeNull();

    const midnightEnd = { ...GUZ, periods: [{ startsAt: "2026-11-30T21:00:00+00:00", endsAt: "2027-01-10T21:00:00+00:00" }] };
    expect(brief(midnightEnd).find(([title]) => title === "Değerlendirmeler")).toEqual([
      "Değerlendirmeler",
      null,
      "2026-12-01",
      "2027-01-10",
    ]);
  });

  it("adds calendar days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });

  it("without sprints leaves out 1. iterasyon, Sprint geliştirme and Showcase", () => {
    expect(brief({ ...GUZ, sprints: [] }).map(([title]) => title)).toEqual([
      "Ana envanter",
      "Değerlendirmeler",
      "Ana envanter",
    ]);
  });

  it("with one sprint uses its dates; Showcase is the next day", () => {
    const stages = brief({ ...GUZ, sprints: [{ startsOn: "2026-12-07", endsOn: "2026-12-11" }] });
    expect(stages[1]).toEqual(["1. iterasyon", null, "2026-12-01", "2026-12-07"]);
    expect(stages[2]).toEqual(["Sprint geliştirme", null, "2026-12-07", "2026-12-11"]);
    expect(stages[3]).toEqual(["Showcase", null, "2026-12-12", null]);
  });

  it("spans overlapping sprints from the earliest start to the latest end", () => {
    const stages = brief({
      ...GUZ,
      sprints: [
        { startsOn: "2026-12-10", endsOn: "2026-12-20" },
        { startsOn: "2026-12-05", endsOn: "2026-12-12" },
        { startsOn: "2026-12-15", endsOn: null },
      ],
    });
    expect(stages[2]).toEqual(["Sprint geliştirme", null, "2026-12-05", "2026-12-20"]);
    expect(stages[3]).toEqual(["Showcase", null, "2026-12-21", null]);
  });

  it("leaves out 1. iterasyon when the first sprint starts on or before the program period", () => {
    for (const startsOn of ["2026-12-01", "2026-11-28"]) {
      const titles = brief({ ...GUZ, sprints: [{ startsOn, endsOn: "2026-12-17" }] }).map(([title]) => title);
      expect(titles).not.toContain("1. iterasyon");
    }
  });

  it("follows a changed sprint date without any stored stage", () => {
    const moved = brief({ ...GUZ, sprints: [{ startsOn: "2026-12-03", endsOn: "2026-12-24" }] });
    expect(moved[3]).toEqual(["Showcase", null, "2026-12-25", null]);
  });

  it("gives no stages without dates, so the card stays hidden", () => {
    expect(computeIterationMilestones({ iteration: { startsOn: null, endsOn: null }, sprints: [], periods: [] })).toEqual([]);
  });

  it("keeps stages that end or start after today out of past (test raporu E2, 21 Ara)", () => {
    const source = { ...GUZ, sprints: [...GUZ.sprints, { startsOn: "2026-12-18", endsOn: "2027-01-10" }] };
    const states = Object.fromEntries(
      buildTimeline(computeIterationMilestones(source), "2026-12-21").map((step) => [step.title, step.state]),
    );
    expect(states["Sprint geliştirme"]).toBe("current");
    expect(states["Showcase"]).toBe("future");
    expect(states["Değerlendirmeler"]).toBe("current");
    expect(states["1. iterasyon"]).toBe("past");
  });

  it("still marks today's stage in the strip", () => {
    const steps = buildTimeline(computeIterationMilestones(GUZ), "2026-12-10");
    // Overlapping stages: the sprints and the evaluation window are both under way.
    expect(steps.filter((step) => step.state === "current").map((step) => step.title)).toEqual([
      "Sprint geliştirme",
      "Değerlendirmeler",
    ]);
    expect(buildTimeline(computeIterationMilestones(GUZ), "2027-01-10").at(-1)?.state).toBe("current");
  });
});
