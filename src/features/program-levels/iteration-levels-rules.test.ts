import { describe, expect, it } from "vitest";

import {
  findGaps,
  findOverlaps,
  iterationLevelsSchema,
  mapIterationLevelsDbError,
  pickIterationLevel,
  roundScore,
} from "./iteration-levels-rules";

const DEFAULTS = [
  { label: "Başlangıç", minScore: 1, maxScore: 1.99 },
  { label: "Gelişmekte", minScore: 2, maxScore: 2.99 },
  { label: "Yetkin", minScore: 3, maxScore: 3.99 },
  { label: "İleri", minScore: 4, maxScore: 5 },
];

describe("pickIterationLevel (Efe, 21 Ara)", () => {
  it("puanı 2 ondalığa yuvarlar, alt ≤ puan ≤ üst olan seviyeyi seçer", () => {
    expect(pickIterationLevel(3.5134, DEFAULTS)).toMatchObject({ status: "ok", score: 3.51, index: 2 });
    // 1,995 → 2,00: varsayılan listede 1,99 ile 2,00 arası boşluk sayılmaz.
    expect(pickIterationLevel(1.995, DEFAULTS)).toMatchObject({ status: "ok", score: 2, index: 1 });
    expect(pickIterationLevel(3.994, DEFAULTS)).toMatchObject({ status: "ok", score: 3.99, index: 2 });
    expect(pickIterationLevel(5, DEFAULTS)).toMatchObject({ status: "ok", index: 3 });
  });

  it("boşluğa düşen puan aralık dışında; puan ya da liste yoksa ayrı durum", () => {
    const gapped = [
      { label: "A", minScore: 1, maxScore: 2.49 },
      { label: "B", minScore: 3, maxScore: 5 },
    ];
    expect(pickIterationLevel(2.7, gapped)).toEqual({ status: "out-of-range", score: 2.7 });
    expect(pickIterationLevel(null, DEFAULTS)).toEqual({ status: "no-score" });
    expect(pickIterationLevel(3.2, [])).toEqual({ status: "no-levels", score: 3.2 });
  });
});

describe("iterationLevelsSchema", () => {
  it("varsayılan listeyi kabul eder", () => {
    expect(iterationLevelsSchema.safeParse(DEFAULTS).success).toBe(true);
  });

  it("uçta da olsa çakışan aralığı, aynı adı, ters sınırı ve 2 ondalıktan fazlasını reddeder", () => {
    const messages = (input: unknown) =>
      iterationLevelsSchema.safeParse(input).error?.issues.map((issue) => issue.message) ?? [];

    expect(messages([{ label: "A", minScore: 1, maxScore: 3 }, { label: "B", minScore: 3, maxScore: 5 }])[0]).toContain(
      "Seviye aralıkları çakışamaz.",
    );
    expect(messages([{ label: "Yetkin", minScore: 1, maxScore: 2 }, { label: " yetkin", minScore: 3, maxScore: 5 }])).toContain(
      "Aynı adla iki seviye olamaz.",
    );
    expect(messages([{ label: "A", minScore: 4, maxScore: 3 }])).toContain("Üst sınır alt sınırdan küçük olamaz.");
    expect(messages([{ label: "A", minScore: 1.005, maxScore: 3 }])).toContain("Alt sınır en fazla 2 ondalık olabilir.");
    expect(messages([{ label: "A", minScore: 1, maxScore: 100000 }])).toContain("Üst sınır en fazla 99.999,99 olabilir.");
    expect(messages([{ label: "", minScore: 1, maxScore: 3 }])).toContain("Seviye adı boş olamaz.");
    expect(messages([])).toContain("En az bir seviye gerekir.");
  });

  it("sabit 1–5 aralığı aramaz: 1'den küçük, negatif ve 5'ten büyük sınır geçerlidir (Efe, 22 Ara)", () => {
    expect(
      iterationLevelsSchema.safeParse([
        { label: "A", minScore: -2.5, maxScore: 0.99 },
        { label: "B", minScore: 1, maxScore: 120.75 },
      ]).success,
    ).toBe(true);
  });
});

describe("findOverlaps / findGaps", () => {
  it("kesişen çiftleri ve kapsanmayan 2 ondalıklı aralıkları bulur", () => {
    expect(findOverlaps(DEFAULTS)).toEqual([]);
    expect(findGaps(DEFAULTS)).toEqual([]);
    expect(
      findGaps([
        { label: "B", minScore: 2.5, maxScore: 4 },
        { label: "A", minScore: 1, maxScore: 1.99 },
      ]),
    ).toEqual([{ from: 2, to: 2.49 }]);
    // 1–5 sınırı yok: en düşük alt sınırın altı ve en yüksek üst sınırın üstü boşluk değildir.
    expect(findGaps([{ label: "A", minScore: 3, maxScore: 4 }])).toEqual([]);
    // Boş sınırlı satır (NaN) hesaba girmez; kalan satırların arası denetlenir.
    expect(
      findGaps([
        { label: "A", minScore: 1, maxScore: Number.NaN },
        { label: "B", minScore: 2, maxScore: 2.99 },
        { label: "C", minScore: 3, maxScore: 5 },
      ]),
    ).toEqual([]);
  });
});

describe("roundScore / mapIterationLevelsDbError", () => {
  it("yuvarlar ve veritabanı kodlarını mesaja çevirir", () => {
    expect(roundScore(3.4144)).toBe(3.41);
    expect(roundScore(1.005)).toBe(1.01);
    expect(mapIterationLevelsDbError("23514")).toBe("Seviye aralıkları çakışamaz.");
    expect(mapIterationLevelsDbError("40001")).toContain("başka bir oturumda");
    expect(mapIterationLevelsDbError(undefined)).toBe("Seviyeler kaydedilemedi. Lütfen tekrar dene.");
  });
});
