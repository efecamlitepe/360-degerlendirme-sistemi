import { describe, expect, it } from "vitest";

import { RATER_TYPES, type RaterType } from "@/lib/rater-types";

import { IDENTIFIED_RELATIONS as SOURCE_IDENTIFIED_RELATIONS } from "./calculate-results";
import {
  ANONYMOUS_RATER_TYPES,
  IDENTIFIED_RELATIONS,
  isAnonymousRaterType,
  isIdentifiedRaterType,
  shuffleComments,
  stripAnonymousRaterId,
} from "./rater-identity";

const SELF_ID = "00000000-0000-4000-8000-000000000010";
const PEER_ID = "00000000-0000-4000-8000-000000000021";
const MEMBER_1_ID = "00000000-0000-4000-8000-000000000031";
const MEMBER_2_ID = "00000000-0000-4000-8000-000000000032";
const MENTOR_ID = "00000000-0000-4000-8000-000000000041";
const PROGRAM_TEAM_ID = "00000000-0000-4000-8000-000000000051";

describe("rater-identity rules", () => {
  it("re-exports IDENTIFIED_RELATIONS from calculate-results as the single source of truth", () => {
    expect(IDENTIFIED_RELATIONS).toBe(SOURCE_IDENTIFIED_RELATIONS);
    expect([...IDENTIFIED_RELATIONS].sort()).toEqual(["mentor", "program_team"]);
  });

  it("partitions all six database rater types into anonymous, identified, and self", () => {
    const covered = new Set<RaterType>([
      ...ANONYMOUS_RATER_TYPES,
      ...IDENTIFIED_RELATIONS,
      "self",
    ]);

    expect(covered.size).toBe(RATER_TYPES.length);
    expect([...covered].sort()).toEqual([...RATER_TYPES].sort());
    expect(ANONYMOUS_RATER_TYPES).toEqual([
      "teammate",
      "member_to_mentor",
      "member_to_program_team",
    ]);
  });

  it("marks teammate, member_to_mentor, and member_to_program_team as anonymous (AC1, AC2, AC4)", () => {
    expect(isAnonymousRaterType("teammate")).toBe(true);
    expect(isAnonymousRaterType("member_to_mentor")).toBe(true);
    expect(isAnonymousRaterType("member_to_program_team")).toBe(true);

    expect(isAnonymousRaterType("self")).toBe(false);
    expect(isAnonymousRaterType("mentor")).toBe(false);
    expect(isAnonymousRaterType("program_team")).toBe(false);
  });

  it("identifies only mentor and program_team as externally named evaluators (AC3)", () => {
    expect(isIdentifiedRaterType("mentor")).toBe(true);
    expect(isIdentifiedRaterType("program_team")).toBe(true);

    expect(isIdentifiedRaterType("self")).toBe(false);
    expect(isIdentifiedRaterType("teammate")).toBe(false);
    expect(isIdentifiedRaterType("member_to_mentor")).toBe(false);
    expect(isIdentifiedRaterType("member_to_program_team")).toBe(false);
    expect(isIdentifiedRaterType(null)).toBe(false);
    expect(isIdentifiedRaterType(undefined)).toBe(false);
    expect(isIdentifiedRaterType("unknown")).toBe(false);
  });

  it("strips raterId for anonymous types and self while preserving mentor and program_team (AC1–AC5)", () => {
    expect(stripAnonymousRaterId("teammate", PEER_ID)).toBeNull();
    expect(stripAnonymousRaterId("member_to_mentor", MEMBER_1_ID)).toBeNull();
    expect(stripAnonymousRaterId("member_to_program_team", MEMBER_2_ID)).toBeNull();
    expect(stripAnonymousRaterId("self", SELF_ID)).toBeNull();
    expect(stripAnonymousRaterId(null, PEER_ID)).toBeNull();
    expect(stripAnonymousRaterId(undefined, PEER_ID)).toBeNull();

    expect(stripAnonymousRaterId("mentor", ` ${MENTOR_ID} `)).toBe(MENTOR_ID);
    expect(stripAnonymousRaterId("program_team", PROGRAM_TEAM_ID)).toBe(PROGRAM_TEAM_ID);
    expect(stripAnonymousRaterId("mentor", "   ")).toBeNull();
    expect(stripAnonymousRaterId("mentor", null)).toBeNull();
  });
});

describe("shuffleComments (AC6)", () => {
  it("produces the exact same order regardless of chronological submission or import order", () => {
    const seed = "5eed3000-0000-4000-8000-0000000000a1:comp-1:teammate";
    const chronological = [
      "Zamanında teslim etti.",
      "Açık iletişim kurdu.",
      "Kod incelemelerinde yapıcıydı.",
      "Ekip toplantılarına hazırlıklı geldi.",
      "Belirsizlikleri hızlı netleştirdi.",
    ];
    const reverseChronological = [...chronological].reverse();
    const rotated = [...chronological.slice(2), ...chronological.slice(0, 2)];

    const first = shuffleComments(chronological, seed);
    expect(shuffleComments(reverseChronological, seed)).toEqual(first);
    expect(shuffleComments(rotated, seed)).toEqual(first);
    expect([...first].sort()).toEqual([...chronological].sort());
  });

  it("orders comments by hash(seed + text) in a mixed, non-alphabetical order and varies across seeds", () => {
    const alphabetical = [
      "Alfa yorumu",
      "Beta yorumu",
      "Delta yorumu",
      "Gama yorumu",
      "Omega yorumu",
      "Zeta yorumu",
    ];
    const reverseAlphabetical = [...alphabetical].reverse();

    const mixedA = shuffleComments(alphabetical, "period-1:comp-1:teammate");
    const mixedB = shuffleComments(alphabetical, "period-2:comp-2:teammate");

    expect(mixedA).not.toEqual(alphabetical);
    expect(mixedA).not.toEqual(reverseAlphabetical);
    expect(mixedA).not.toEqual(mixedB);
    expect(shuffleComments(alphabetical, "period-1:comp-1:teammate")).toEqual(mixedA);
  });

  it("keeps duplicate identical comments stable and trims or drops blank entries", () => {
    expect(
      shuffleComments(["  Net iletişim. ", "", "   ", "Net iletişim.", "Açık sözlü."], "seed-1"),
    ).toHaveLength(3);
    expect(shuffleComments(["   ", ""], "seed-1")).toEqual([]);
  });
});
