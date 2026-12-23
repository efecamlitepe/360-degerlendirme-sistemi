import { describe, expect, it } from "vitest";

import { buildPeerTemplateCsv } from "./template";

describe("buildPeerTemplateCsv", () => {
  it("has the fixed columns, one column per question and a known and an anonymous example row", () => {
    const csv = buildPeerTemplateCsv([
      { code: "Sorumluluk alır.", competencyId: "c", scored: true },
      { code: "Ne kadar katıldın?", competencyId: "c", scored: false, choices: [{ label: "Tamamen", score: 5 }] },
      { code: "Yorum", competencyId: "c", scored: false },
    ]);

    expect(csv.split("\r\n")).toEqual([
      "﻿Zaman damgası;Değerlendirilen (e-posta);Değerlendiren (e-posta);Sorumluluk alır.;Ne kadar katıldın?;Yorum",
      "12.12.2026 14:05;ornek.katilimci@example.com;ornek.degerlendiren@example.com;4;Tamamen;",
      "12.12.2026 14:20;ornek.katilimci@example.com;;4;Tamamen;",
    ]);
  });
});
