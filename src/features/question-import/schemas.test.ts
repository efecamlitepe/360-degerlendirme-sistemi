import { describe, expect, it } from "vitest";

import { createQuestionRowSchema, parseOptions, RATER_TYPE_BY_LABEL } from "./schemas";

const schema = createQuestionRowSchema([
  { id: "c-iletisim", name: "İletişim" },
  { id: "c-sorumluluk", name: "Sorumluluk" },
]);

const base = {
  body: "Geri bildirim verir.",
  questionType: "Ölçek",
  competency: "İletişim",
  raterTypes: "Öz",
};

function messages(input: Record<string, string | undefined>) {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => [issue.path[0], issue.message]);
}

describe("question row schema", () => {
  it("turns template labels into database values", () => {
    const result = schema.parse({
      body: "  Toplantılarda   fikrini paylaşır  ",
      questionType: "çoktan SEÇMELİ",
      competency: " iletişim ",
      raterTypes: "akran; Mentor → Üye ; üye->program yürütücüsü; Akran",
      options: "Her zaman=5; Bazen=3",
    });

    expect(result).toEqual({
      body: "Toplantılarda fikrini paylaşır",
      questionType: "multiple_choice",
      competencyId: "c-iletisim",
      raterTypes: ["teammate", "mentor", "member_to_program_team"],
      options: [
        { label: "Her zaman", score: 5 },
        { label: "Bazen", score: 3 },
      ],
    });
  });

  it("reads the new Program ekibi labels and still the older Program yürütücüsü wording (Efe rev28)", () => {
    const parse = (raterTypes: string) =>
      schema.parse({ body: "Soru", questionType: "çoktan seçmeli", competency: "iletişim", raterTypes, options: "Evet=5; Hayır=1" })
        .raterTypes;

    expect(parse("Program ekibi → Üye; Üye -> Program ekibi")).toEqual(["program_team", "member_to_program_team"]);
    expect(parse("Program yürütücüsü → Üye")).toEqual(["program_team"]);
  });

  it("writes only the six database rater types", () => {
    expect(Object.values(RATER_TYPE_BY_LABEL).sort()).toEqual([
      "member_to_mentor",
      "member_to_program_team",
      "mentor",
      "program_team",
      "self",
      "teammate",
    ]);
  });

  it("accepts a scale question without options", () => {
    expect(schema.parse(base).options).toEqual([]);
  });

  it("requires the main columns", () => {
    expect(messages({})).toEqual([
      ["body", "Soru metni zorunludur."],
      ["questionType", "Soru türü zorunludur."],
      ["competency", "Yetkinlik zorunludur."],
      ["raterTypes", "En az bir ilişki seçilmelidir."],
    ]);
  });

  it("rejects unknown question types, competencies and raterTypes", () => {
    expect(
      messages({ ...base, questionType: "Doğru/Yanlış", competency: "Liderlik", raterTypes: "Öz; Yönetici" }),
    ).toEqual([
      ["questionType", 'Soru türü şunlardan biri olmalıdır: "Ölçek", "Çoktan seçmeli", "Açık uçlu".'],
      ["competency", "'Liderlik' adında bir yetkinlik yok."],
      [
        "raterTypes",
        'Tanınmayan ilişki: "Yönetici". Geçerli ilişkiler: "Öz", "Akran", "Mentor → Üye", "Üye → Mentor", "Program ekibi → Üye", "Üye → Program ekibi" ("→" yerine "->" yazılabilir).',
      ],
    ]);
  });

  it("rejects a raterTypes cell with only separators", () => {
    expect(messages({ ...base, raterTypes: " ; ;" })).toEqual([
      ["raterTypes", "En az bir ilişki seçilmelidir."],
    ]);
  });

  it("needs at least two options for multiple choice", () => {
    expect(messages({ ...base, questionType: "Çoktan seçmeli" })).toEqual([
      ["options", "Çoktan seçmeli soruda en az 2 seçenek olmalıdır."],
    ]);
    expect(messages({ ...base, questionType: "Çoktan seçmeli", options: "Evet=5" })).toEqual([
      ["options", "Çoktan seçmeli soruda en az 2 seçenek olmalıdır."],
    ]);
  });

  it("rejects options on scale and open-ended questions", () => {
    expect(messages({ ...base, options: "A=1; B=2" })).toEqual([
      ["options", "Ölçek sorusunda seçenek yazılmaz; puanlar her zaman 1–5'tir."],
    ]);
    expect(messages({ ...base, questionType: "Açık uçlu", options: "A=1; B=2" })).toEqual([
      ["options", "Açık uçlu soruda seçenek yazılmaz."],
    ]);
  });
});

describe("parseOptions", () => {
  it("keeps '=' inside the label", () => {
    expect(parseOptions("2+2=4 der=5; Bilmiyor=1")).toEqual([
      { label: "2+2=4 der", score: 5 },
      { label: "Bilmiyor", score: 1 },
    ]);
  });

  it.each([
    ["Her zaman", '"Her zaman" seçeneğinin puanı 1 ile 5 arasında bir tam sayı olmalıdır. Biçim: Seçenek=Puan.'],
    ["Her zaman=6", '"Her zaman" seçeneğinin puanı 1 ile 5 arasında bir tam sayı olmalıdır. Biçim: Seçenek=Puan.'],
    ["Her zaman=4.5", '"Her zaman" seçeneğinin puanı 1 ile 5 arasında bir tam sayı olmalıdır. Biçim: Seçenek=Puan.'],
    ["=5", '"=5" seçeneğinin adı boş. Biçim: Seçenek=Puan.'],
    ["Evet=5; evet =4", '"evet" seçeneği birden fazla kez yazılmış.'],
    ["Evet=5; Değerlendiremiyorum=1", '"Değerlendiremiyorum" seçeneği otomatik eklenir, dosyaya yazma.'],
  ])("rejects %s", (input, message) => {
    expect(parseOptions(input)).toBe(message);
  });
});
