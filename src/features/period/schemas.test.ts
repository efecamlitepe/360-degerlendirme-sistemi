import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  createPeriodFormSchema,
  DEFAULT_PEER_COUNT,
  needsSmallTeamPeerWarning,
  peerCountExceedsTeam,
  PERIOD_RELATION_GROUPS,
  periodIdSchema,
  raterTypesToRelationGroups,
  relationGroupsToRaterTypes,
} from "./schemas";

// Fixed "now": 5 December 2026, 12:00 Turkey time.
const NOW = new Date("2026-12-05T09:00:00Z");
const schema = createPeriodFormSchema(() => NOW);

const validInput = {
  sprintId: "1",
  teamId: "2",
  startsAt: "2026-12-07T09:00",
  endsAt: "2026-12-10T23:59",
};

function fieldErrors(input: unknown) {
  const result = schema.safeParse(input);
  expect(result.success).toBe(false);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
}

describe("createPeriodFormSchema", () => {
  describe("import period (US 2.2.1)", () => {
    const importInput = {
      source: "peer_import",
      title: "2025 Güz akran değerlendirmesi",
      sprintId: "",
      teamId: "",
      startsAt: "2026-12-07T09:00",
      endsAt: "2026-12-10T23:59",
    };

    it("needs no sprint or team", () => {
      expect(schema.safeParse(importInput).success).toBe(true);
    });

    it("asks for a title instead", () => {
      expect(fieldErrors({ ...importInput, title: "  " })).toEqual({ title: ["Dönem adı zorunludur."] });
    });

    it("limits the title to 120 characters", () => {
      expect(fieldErrors({ ...importInput, title: "a".repeat(121) })).toEqual({
        title: ["Dönem adı en fazla 120 karakter olabilir."],
      });
    });

    it("still asks for sprint and team when the source is system", () => {
      expect(fieldErrors({ ...importInput, source: "system" })).toEqual({
        sprintId: ["Sprint seçimi zorunludur."],
        teamId: ["Ekip seçimi zorunludur."],
      });
    });

    it("rejects an unknown source", () => {
      expect(fieldErrors({ ...importInput, source: "technical" })).toHaveProperty("source");
    });
  });

  describe("inventory period (CU-z8r3fece71)", () => {
    it.each(["baseline_inventory", "end_inventory"])("needs sprint and team, not relations: %s", (source) => {
      const input = { ...validInput, source, relationGroups: [], peerCount: "" };
      expect(schema.safeParse(input).success).toBe(true);
      expect(fieldErrors({ ...input, sprintId: "", teamId: "" })).toEqual({
        sprintId: ["Sprint seçimi zorunludur."],
        teamId: ["Ekip seçimi zorunludur."],
      });
    });
  });

  it("passes for valid input", () => {
    const result = schema.safeParse(validInput);
    expect(result.success).toBe(true);
    if (result.success) {
      // Left out source and title mean a system period.
      expect(result.data).toEqual({
        ...validInput,
        source: "system",
        title: "",
        relationGroups: [...PERIOD_RELATION_GROUPS],
        peerCount: String(DEFAULT_PEER_COUNT),
      });
    }
  });

  it("requires at least one relation group for system periods", () => {
    const errors = fieldErrors({ ...validInput, relationGroups: [] });
    expect(errors.relationGroups).toEqual(["En az bir değerlendirme ilişkisi seç."]);
  });

  it.each([
    ["", "Akran sayısı zorunludur."],
    ["0", "Akran sayısı en az 1 olmalıdır."],
    ["-2", "Akran sayısı en az 1 olmalıdır."],
    ["21", "Akran sayısı en fazla 20 olabilir."],
    ["3.5", "Akran sayısı tam sayı olmalıdır."],
    ["abc", "Akran sayısı tam sayı olmalıdır."],
  ])("validates peerCount %j when peer relation is selected", (peerCount, message) => {
    const errors = fieldErrors({ ...validInput, peerCount });
    expect(errors.peerCount).toEqual([message]);
  });

  it("skips peerCount validation when peer relation is unselected", () => {
    const result = schema.safeParse({
      ...validInput,
      relationGroups: ["self"],
      peerCount: "1",
    });
    expect(result.success).toBe(true);
  });

  it("skips relationGroups and peerCount validation for peer_import periods", () => {
    const result = schema.safeParse({
      source: "peer_import",
      title: "2025 Güz akran değerlendirmesi",
      sprintId: "",
      teamId: "",
      relationGroups: [],
      peerCount: "1",
      startsAt: "2026-12-07T09:00",
      endsAt: "2026-12-10T23:59",
    });
    expect(result.success).toBe(true);
  });

  it("fails with Turkish messages when all fields are empty", () => {
    expect(
      fieldErrors({ sprintId: "", teamId: "", startsAt: "", endsAt: "" })
    ).toEqual({
      sprintId: ["Sprint seçimi zorunludur."],
      teamId: ["Ekip seçimi zorunludur."],
      startsAt: ["Başlangıç tarihi zorunludur."],
      endsAt: ["Bitiş tarihi zorunludur."],
    });
  });

  it("fails with required messages when fields are missing", () => {
    expect(fieldErrors({})).toEqual({
      sprintId: ["Sprint seçimi zorunludur."],
      teamId: ["Ekip seçimi zorunludur."],
      startsAt: ["Başlangıç tarihi zorunludur."],
      endsAt: ["Bitiş tarihi zorunludur."],
    });
  });

  it("treats whitespace-only sprint and team as empty", () => {
    const errors = fieldErrors({ ...validInput, sprintId: "  ", teamId: " " });
    expect(errors.sprintId).toEqual(["Sprint seçimi zorunludur."]);
    expect(errors.teamId).toEqual(["Ekip seçimi zorunludur."]);
  });

  it.each(["abc", "12a", "0", "007", "-3", "1.5", "1e3", "9007199254740993"])(
    "fails with 'valid' messages for sprint and team id %j",
    (id) => {
      const errors = fieldErrors({ ...validInput, sprintId: id, teamId: id });
      expect(errors.sprintId).toEqual(["Geçerli bir sprint seç."]);
      expect(errors.teamId).toEqual(["Geçerli bir ekip seç."]);
    }
  );

  it("shows only the required message for an empty sprint or team", () => {
    const errors = fieldErrors({ ...validInput, sprintId: "", teamId: "" });
    expect(errors).toEqual({
      sprintId: ["Sprint seçimi zorunludur."],
      teamId: ["Ekip seçimi zorunludur."],
    });
  });

  it("keeps sprint and team ids as trimmed text", () => {
    const result = schema.safeParse({ ...validInput, sprintId: " 12 ", teamId: "345" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.sprintId).toBe("12");
      expect(result.data.teamId).toBe("345");
    }
  });

  it("fails for a date that does not exist", () => {
    const errors = fieldErrors({ ...validInput, startsAt: "2026-02-30T10:00" });
    expect(errors.startsAt).toEqual(["Geçerli bir tarih ve saat gir."]);
  });

  it("fails when the end is before the start", () => {
    const errors = fieldErrors({
      ...validInput,
      startsAt: "2026-12-10T09:00",
      endsAt: "2026-12-08T09:00",
    });
    expect(errors.endsAt).toEqual(["Bitiş, başlangıçtan sonra olmalıdır."]);
  });

  it("fails when the end is at the same moment as the start", () => {
    const errors = fieldErrors({
      ...validInput,
      startsAt: "2026-12-08T09:00",
      endsAt: "2026-12-08T09:00",
    });
    expect(errors.endsAt).toEqual(["Bitiş, başlangıçtan sonra olmalıdır."]);
  });

  it("passes when the end is later on the same day as the start", () => {
    const result = schema.safeParse({
      ...validInput,
      startsAt: "2026-12-08T09:00",
      endsAt: "2026-12-08T18:00",
    });
    expect(result.success).toBe(true);
  });

  it("fails when the end is in the past", () => {
    const errors = fieldErrors({
      ...validInput,
      startsAt: "2026-12-01T09:00",
      endsAt: "2026-12-04T23:59",
    });
    expect(errors.endsAt).toEqual(["Bitiş tarihi geçmişte olamaz."]);
  });

  it("fails when the end is exactly now (same minute)", () => {
    // NOW is 12:00 Turkey time on 5 December 2026.
    const errors = fieldErrors({
      ...validInput,
      startsAt: "2026-12-05T09:00",
      endsAt: "2026-12-05T12:00",
    });
    expect(errors.endsAt).toEqual(["Bitiş tarihi geçmişte olamaz."]);
  });

  it("passes when the start is in the past but the end is in the future", () => {
    const result = schema.safeParse({
      ...validInput,
      startsAt: "2026-12-03T09:00",
      endsAt: "2026-12-08T23:59",
    });
    expect(result.success).toBe(true);
  });

  it("checks the date range even when sprint and team are empty", () => {
    const errors = fieldErrors({
      sprintId: "",
      teamId: "",
      startsAt: "2026-12-10T09:00",
      endsAt: "2026-12-08T09:00",
    });
    expect(errors.sprintId).toEqual(["Sprint seçimi zorunludur."]);
    expect(errors.endsAt).toEqual(["Bitiş, başlangıçtan sonra olmalıdır."]);
  });
});

describe("periodIdSchema", () => {
  it("accepts a valid uuid", () => {
    const id = "00000000-0000-4000-8000-000000000101";
    expect(periodIdSchema.safeParse(id)).toEqual({ success: true, data: id });
  });

  it.each(["", "123", "not-a-uuid", null, undefined])(
    "rejects a non-uuid value: %j",
    (value) => {
      expect(periodIdSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("relationGroups mapping & small team warning", () => {
  it("expands 4 form groups to the 6 database rater types in canonical order", () => {
    expect(relationGroupsToRaterTypes(["program_team", "self", "mentor", "peer"])).toEqual([
      "self",
      "teammate",
      "mentor",
      "member_to_mentor",
      "program_team",
      "member_to_program_team",
    ]);
  });

  it("treats partial single-direction DB rater types as open in the form", () => {
    expect(raterTypesToRelationGroups(["mentor", "member_to_program_team"])).toEqual([
      "mentor",
      "program_team",
    ]);
  });

  // Efe (21 Ara): warn when the peer count is larger than the other members of the team.
  it("flags a team whose size does not fit the peer count, only when peer relation is enabled", () => {
    expect(needsSmallTeamPeerWarning(4, true, 4)).toBe(true);
    expect(needsSmallTeamPeerWarning(5, true, 4)).toBe(false);
    expect(needsSmallTeamPeerWarning(3, true, 2)).toBe(false);
    expect(needsSmallTeamPeerWarning(0, true, 1)).toBe(true);
    expect(needsSmallTeamPeerWarning(2, false, 4)).toBe(false);
    expect(needsSmallTeamPeerWarning(null, true, 4)).toBe(false);
    expect(needsSmallTeamPeerWarning(3, true, null)).toBe(false);
  });

  it("peerCountExceedsTeam compares the count with the other members", () => {
    expect(peerCountExceedsTeam(6, 5)).toBe(false);
    expect(peerCountExceedsTeam(6, 6)).toBe(true);
    expect(peerCountExceedsTeam(1, 1)).toBe(true);
  });
});
