import { describe, expect, it } from "vitest";

import { processQuestionFile } from "./process";

const competencies = [
  { id: "c-iletisim", name: "İletişim" },
  { id: "c-sorumluluk", name: "Sorumluluk" },
];

function csvFile(lines: string[], name = "sorular.csv") {
  return { name, bytes: new TextEncoder().encode(lines.join("\r\n")) };
}

const header = "Soru metni;Soru türü;Yetkinlik;İlişkiler;Seçenekler";

describe("processQuestionFile", () => {
  it("returns valid rows, row errors and duplicate warnings together", async () => {
    const result = await processQuestionFile(
      csvFile([
        header,
        "Geri bildirim verir;Ölçek;İletişim;\"Öz; Akran\";",
        "Takıma yardım eder;Ölçek;Sorumluluk;Öz;",
        "Toplantıya hazırlıklı gelir;Ölçek;Liderlik;Öz;",
        "geri bildirim verir.;Ölçek;İletişim;Akran;",
        "Sunum yapar;Çoktan seçmeli;İletişim;Mentor -> Üye;\"Her zaman=5; Bazen=3\"",
      ]),
      { competencies, existing: [{ body: "Takıma yardım eder", competencyId: "c-sorumluluk" }] },
    );

    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.totalRows).toBe(5);
    expect(result.rows.map((row) => row.rowNumber)).toEqual([2, 6]);
    expect(result.errors).toEqual([
      {
        rowNumber: 4,
        column: "Yetkinlik",
        message: "'Liderlik' adında bir yetkinlik yok.",
        severity: "error",
        problem: "unmatched",
      },
    ]);
    expect(result.warnings.map((warning) => warning.rowNumber)).toEqual([3, 5]);
  });

  it("stops at file problems without checking rows", async () => {
    const result = await processQuestionFile(csvFile([header], "sorular.txt"), {
      competencies,
      existing: [],
    });

    expect(result).toEqual({
      ok: false,
      errors: [
        {
          rowNumber: null,
          column: null,
          message: "Yalnızca .csv ve .xlsx dosyaları yüklenebilir.",
          severity: "error",
        },
      ],
    });
  });

  it("reports a missing column once instead of an error on every row", async () => {
    const result = await processQuestionFile(
      csvFile(["Soru metni;Soru türü;Yetkinlik", "Geri bildirim verir;Ölçek;İletişim"]),
      { competencies, existing: [] },
    );

    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.rows).toEqual([]);
    expect(result.errors.map((error) => error.message)).toEqual([
      '"İlişkiler" sütunu dosyada yok. Şablondaki başlıkları değiştirme.',
    ]);
  });
});
