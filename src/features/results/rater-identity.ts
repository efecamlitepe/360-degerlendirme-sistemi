// Anonymity rules, rater identity stripping, and deterministic comment shuffling (US 3.2.1).
// Pure functions only: no database or Next.js imports.

import { RATER_TYPES, type RaterType } from "@/lib/rater-types";

import { IDENTIFIED_RELATIONS } from "./calculate-results";

export { IDENTIFIED_RELATIONS };

/**
 * Returns true only for relations where the evaluator's identity is shown (`mentor`, `program_team`).
 * Uses `IDENTIFIED_RELATIONS` from `calculate-results.ts` as the single source of truth.
 */
export function isIdentifiedRaterType(raterType: string | null | undefined): boolean {
  for (const relation of IDENTIFIED_RELATIONS) {
    if (relation === raterType) return true;
  }
  return false;
}

/**
 * Anonymous evaluation relations (AC1, AC2, AC4):
 * `teammate`, `member_to_mentor`, and `member_to_program_team`.
 * Derived from `RATER_TYPES` and `IDENTIFIED_RELATIONS` so relation rules stay in one place.
 */
export const ANONYMOUS_RATER_TYPES: readonly RaterType[] = RATER_TYPES.filter(
  (type) => type !== "self" && !isIdentifiedRaterType(type),
);

export function isAnonymousRaterType(raterType: RaterType): boolean {
  return raterType !== "self" && !isIdentifiedRaterType(raterType);
}

/**
 * Strips `raterId` for anonymous relations (`teammate`, `member_to_mentor`,
 * `member_to_program_team`) and `self` (AC1–AC4).
 * Preserves a non-empty `raterId` only for `IDENTIFIED_RELATIONS` (`mentor`, `program_team`).
 */
export function stripAnonymousRaterId(
  raterType: string | null | undefined,
  raterId: string | null | undefined,
): string | null {
  if (!isIdentifiedRaterType(raterType)) return null;
  const trimmed = raterId?.trim();
  return trimmed ? trimmed : null;
}

/** 32-bit FNV-1a hash used to order comments deterministically without a PRNG. */
function hashText(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Trims, drops blank entries, and orders comments by `hash(seed + text)` with a
 * lexicographical tie-breaker on the comment text itself (AC6).
 * Deterministic across renders and invariant to the input submission/import order.
 */
export function shuffleComments(texts: readonly string[], seed: string): string[] {
  return texts
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .map((text) => ({ text, hash: hashText(`${seed}\u0000${text}`) }))
    .sort((a, b) => a.hash - b.hash || compareCodeUnits(a.text, b.text))
    .map((entry) => entry.text);
}
