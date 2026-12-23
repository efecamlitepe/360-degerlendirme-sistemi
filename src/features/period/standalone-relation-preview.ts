// "Değerlendirme ilişkisi" card of the standalone create screen (056): the option
// texts and the preview on the right (who evaluates whom, task count, tags).
// Pure: no database. The values are the screen's `Subject` values, unchanged.

import { isAnonymousRaterType } from "@/features/results/rater-identity";
import type { RaterType } from "@/lib/rater-types";

import { buildAssignments, type AssignmentMember } from "./assignments";
import { DEFAULT_PEER_COUNT } from "./schemas";
import {
  audienceIds,
  SUBJECTS,
  toggleSubject,
  type StandaloneCreateData,
  type StandaloneState,
  type Subject,
} from "./standalone-create";

export const RELATION_OPTIONS: Record<Subject, { title: string; description: string }> = {
  self: { title: "Öz değerlendirme", description: "Herkes kendini değerlendirir" },
  each_other: { title: "Akran değerlendirmesi", description: `Aynı ekipten en fazla ${DEFAULT_PEER_COUNT} kişi` },
  person: { title: "Belirli bir kişi", description: "Seçtiğin kişi hakkında yanıt toplanır" },
  program: { title: "Program ya da etkinlik", description: "Bir kişi değil, deneyim değerlendirilir" },
};

export const RELATION_ORDER = SUBJECTS;

export const RELATION_CARD_TEXT = {
  title: "Değerlendirme ilişkisi",
  subtitle: "Kim kimi değerlendirecek?",
  previewLabel: "Önizleme",
  empty: "Bir ilişki seçince kimin kimi değerlendireceği burada görünür.",
} as const;

export const RELATION_TAGS = {
  anonymous: "Anonim",
  notAnonymous: "Anonim değil",
} as const;

/** Clicking a relation turns it on or off (077); taking "Belirli bir kişi" off clears its person. */
export function relationPatch(
  state: Pick<StandaloneState, "subjects" | "subjectPersonId">,
  subject: Subject,
): Pick<StandaloneState, "subjects" | "subjectPersonId"> {
  return toggleSubject(state, subject);
}

/** Initials for an avatar: "Ayşe Nur Yılmaz" → "AY", "ilker" → "İ", "" → "?". */
export function personInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((part) => part.charAt(0).toLocaleUpperCase("tr")).join("") || "?";
}

export type PreviewPerson = { id: string; name: string; initials: string };

/** One side of the diagram. No people: a generic person (or the building for "program"). */
export type PreviewSide = { people: PreviewPerson[]; label: string; program?: boolean };

export type SentencePart = { text: string; strong?: boolean };

export type RelationPreview = {
  subject: Subject;
  from: PreviewSide;
  to: PreviewSide;
  sentence: SentencePart[];
  taskCount: number;
  tags: string[];
};

/** At most this many avatars are drawn on one side (the rest only counted). */
export const PREVIEW_MAX_AVATARS = 4;

function lookupPeople(data: StandaloneCreateData): Map<string, PreviewPerson> {
  const byId = new Map<string, PreviewPerson>();
  for (const person of [...data.people, ...data.mentors]) {
    if (!byId.has(person.id)) byId.set(person.id, { id: person.id, name: person.name, initials: personInitials(person.name) });
  }
  return byId;
}

/**
 * Peer tasks among the people filling the form in, grouped by their squad, with the
 * period's own rule (buildAssignments: all-to-all up to 5 people, else 4 each).
 * People in no squad (mentors) have no peers.
 */
function peerAssignments(ids: readonly string[], data: StandaloneCreateData) {
  const squadOf = new Map<string, string>();
  for (const squad of data.squads) {
    for (const memberId of squad.memberIds) if (!squadOf.has(memberId)) squadOf.set(memberId, String(squad.id));
  }
  const members: AssignmentMember[] = ids.flatMap((id) => {
    const teamId = squadOf.get(id);
    return teamId === undefined ? [] : [{ id, teamId }];
  });
  return buildAssignments({
    periodId: "preview",
    members,
    teamMentors: {},
    settings: {
      self: false,
      peer: true,
      mentorToMember: false,
      memberToMentor: false,
      directorateToMember: false,
      memberToDirectorate: false,
      peerCount: DEFAULT_PEER_COUNT,
    },
  });
}

/**
 * The rater_type a "Belirli bir kişi" evaluation matches (068-C), from who fills it in
 * ("Mentorlar" or participants) and the chosen person's role:
 * participants → a mentor = member_to_mentor, mentors → a participant = mentor.
 * Any other pair (participant → participant, mentor → mentor) or no chosen person
 * has no relation in AGENTS.md §6: null, so no anonymity tag is shown (PO decision pending).
 */
export function personRelationRaterType(
  state: Pick<StandaloneState, "audienceMode" | "subjectPersonId">,
  data: Pick<StandaloneCreateData, "people" | "mentors">,
): RaterType | null {
  const targetId = state.subjectPersonId;
  if (targetId === null) return null;
  const targetIsMentor = data.mentors.some((mentor) => mentor.id === targetId);
  const targetIsParticipant = data.people.some((person) => person.id === targetId);
  const ratersAreMentors = state.audienceMode === "mentors";
  if (!ratersAreMentors && targetIsMentor) return "member_to_mentor";
  if (ratersAreMentors && targetIsParticipant) return "mentor";
  return null;
}

/**
 * The anonymity tag of a relation: anonymous relations (isAnonymousRaterType) say
 * "Anonim", the others "Anonim değil". Null: none. Peers have no 3-person threshold
 * tag any more (PO, 22 Ara): the raters stay hidden, with no minimum count.
 */
export function anonymityTags(raterType: RaterType | null): string[] {
  if (raterType === null) return [];
  return [isAnonymousRaterType(raterType) ? RELATION_TAGS.anonymous : RELATION_TAGS.notAnonymous];
}

/** Tasks that would be created for the chosen people and one relation. */
export function relationTaskCount(state: StandaloneState, data: StandaloneCreateData, subject: Subject): number {
  const ids = audienceIds(state, data);
  switch (subject) {
    case "self":
    case "program":
      return ids.length;
    case "each_other":
      return peerAssignments(ids, data).length;
    case "person":
      // Nobody evaluates themself here: the chosen person does not fill it in.
      return ids.filter((id) => id !== state.subjectPersonId).length;
  }
}

export function taskCountLabel(count: number): string {
  return `${count} görev`;
}

/** The previews of the chosen relations, in SUBJECTS order (077); empty until one is chosen. */
export function relationPreviews(state: StandaloneState, data: StandaloneCreateData): RelationPreview[] {
  return SUBJECTS.filter((subject) => state.subjects.includes(subject)).map((subject) =>
    relationPreview(state, data, subject),
  );
}

/** "Toplam 30 görev": the tasks of every chosen relation together (077). */
export function totalTaskLabel(previews: readonly Pick<RelationPreview, "taskCount">[]): string {
  return `Toplam ${previews.reduce((sum, preview) => sum + preview.taskCount, 0)} görev`;
}

/** The preview of one relation, counted as if it were the only one chosen. */
export function relationPreview(state: StandaloneState, data: StandaloneCreateData, subject: Subject): RelationPreview {
  const people = lookupPeople(data);
  const ids = audienceIds(state, data);
  const known = (list: readonly string[]) => list.flatMap((id) => people.get(id) ?? []);
  const first = known(ids)[0] ?? null;
  const taskCount = relationTaskCount(state, data, subject);
  const countTag = taskCountLabel(taskCount);

  switch (subject) {
    case "self":
      return {
        subject,
        from: { people: first ? [first] : [], label: first?.name ?? "Herkes" },
        to: { people: first ? [first] : [], label: first?.name ?? "Herkes" },
        sentence: first
          ? [{ text: first.name, strong: true }, { text: " kendini değerlendirir. Herkes kendini değerlendirir." }]
          : [{ text: "Herkes kendini değerlendirir." }],
        taskCount,
        tags: [countTag, ...anonymityTags("self")],
      };

    case "each_other": {
      const tags = [countTag, ...anonymityTags("teammate")];
      if (!first) {
        return {
          subject,
          from: { people: [], label: "Herkes" },
          to: { people: [], label: "Ekip arkadaşları" },
          sentence: [
            { text: "Herkes ekibinden " },
            { text: `en fazla ${DEFAULT_PEER_COUNT} kişiyi`, strong: true },
            { text: ` değerlendirir. Onu da en fazla ${DEFAULT_PEER_COUNT} kişi değerlendirir.` },
          ],
          taskCount,
          tags,
        };
      }
      const pairs = peerAssignments(ids, data);
      const peerIds = pairs.filter((pair) => pair.evaluatorId === first.id).map((pair) => pair.evaluateeId);
      const given = peerIds.length;
      const received = pairs.filter((pair) => pair.evaluateeId === first.id).length;
      return {
        subject,
        from: { people: [first], label: first.name },
        to: { people: known(peerIds).slice(0, PREVIEW_MAX_AVATARS), label: `${given} ekip arkadaşı` },
        sentence:
          given === 0 && received === 0
            ? [{ text: first.name, strong: true }, { text: " için ekipte değerlendirecek başka kişi yok." }]
            : [
                { text: first.name, strong: true },
                { text: ", ekibinden " },
                { text: `${given} kişiyi`, strong: true },
                { text: ` değerlendirir. Onu da ${received} kişi değerlendirir.` },
              ],
        taskCount,
        tags,
      };
    }

    case "person": {
      const target = state.subjectPersonId ? people.get(state.subjectPersonId) ?? null : null;
      const raters = known(ids.filter((id) => id !== state.subjectPersonId));
      const ratersText = raters.length > 0 ? `${raters.length} kişi` : "Seçilen kişiler";
      return {
        subject,
        from: { people: raters.slice(0, PREVIEW_MAX_AVATARS), label: ratersText },
        to: { people: target ? [target] : [], label: target?.name ?? "Seçtiğin kişi" },
        sentence: [
          { text: ratersText, strong: raters.length > 0 },
          { text: ", " },
          target ? { text: target.name, strong: true } : { text: "seçtiğin kişi" },
          { text: " hakkında yanıt verir." },
        ],
        taskCount,
        tags: [countTag, ...anonymityTags(personRelationRaterType(state, data))],
      };
    }

    case "program": {
      const raters = known(ids);
      const ratersText = raters.length > 0 ? `${raters.length} kişi` : "Seçilen kişiler";
      return {
        subject,
        from: { people: raters.slice(0, PREVIEW_MAX_AVATARS), label: ratersText },
        to: { people: [], label: "Program ya da etkinlik", program: true },
        sentence: [
          { text: ratersText, strong: raters.length > 0 },
          { text: " programı ya da etkinliği değerlendirir. Bir kişi değil, deneyim değerlendirilir." },
        ],
        taskCount,
        tags: [countTag],
      };
    }
  }
}

/** The sentence as plain text (screen reader label, tests). */
export function sentenceText(parts: readonly SentencePart[]): string {
  return parts.map((part) => part.text).join("");
}
