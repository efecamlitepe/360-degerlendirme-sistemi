import { describe, expect, it } from "vitest";

import {
  firstWizardStepWithError,
  parseInitialPeriodSource,
  periodTypeLabels,
  relationGroupDetail,
  WIZARD_STEP_LABELS,
  WIZARD_STEPS,
  wizardReviewRows,
  wizardStepErrors,
  wizardStepFields,
  wizardStepIndexOfField,
} from "./period-create-wizard-steps";
import { EMPTY_PERIOD_FORM_VALUES } from "./period-form-result";
import type { PeriodFormValues } from "./schemas";

const NOW = () => new Date("2026-12-20T09:00:00+03:00");

const filled: PeriodFormValues = {
  ...EMPTY_PERIOD_FORM_VALUES,
  sprintId: "7",
  teamId: "3",
  startsAt: "2026-12-21T09:00",
  endsAt: "2026-12-28T23:59",
};

describe("WIZARD_STEPS", () => {
  it("has the six prototype steps in order", () => {
    expect(WIZARD_STEP_LABELS).toEqual([
      "Sprint",
      "Türler",
      "Atamalar",
      "Formlar",
      "Takvim",
      "Kontrol",
    ]);
  });
});

describe("wizardStepFields", () => {
  it("puts source, sprint and team on the first step of a system period", () => {
    expect(wizardStepFields("sprint", "system")).toEqual(["source", "sprintId", "teamId"]);
    expect(wizardStepFields("types", "system")).toEqual(["relationGroups"]);
    expect(wizardStepFields("assignments", "system")).toEqual(["peerCount"]);
    expect(wizardStepFields("forms", "system")).toEqual([]);
    expect(wizardStepFields("schedule", "system")).toEqual(["startsAt", "endsAt"]);
    expect(wizardStepFields("review", "system")).toEqual([]);
  });

  it("moves the title of a peer import period to the schedule step and drops sprint and team", () => {
    expect(wizardStepFields("sprint", "peer_import")).toEqual(["source"]);
    expect(wizardStepFields("schedule", "peer_import")).toEqual(["title", "startsAt", "endsAt"]);
  });

  it("has no relation or peer fields for imported sources", () => {
    for (const source of ["baseline_inventory", "end_inventory", "peer_import"] as const) {
      expect(wizardStepFields("types", source)).toEqual([]);
      expect(wizardStepFields("assignments", source)).toEqual([]);
    }
  });
});

describe("wizardStepIndexOfField / firstWizardStepWithError", () => {
  it("finds the step of a field", () => {
    expect(wizardStepIndexOfField("teamId", "system")).toBe(0);
    expect(wizardStepIndexOfField("peerCount", "system")).toBe(2);
    expect(wizardStepIndexOfField("endsAt", "system")).toBe(4);
    expect(wizardStepIndexOfField("title", "peer_import")).toBe(4);
    expect(wizardStepIndexOfField("title", "system")).toBe(-1);
  });

  it("returns the earliest step among rejected fields", () => {
    expect(firstWizardStepWithError(["endsAt", "teamId"], "system")).toBe(0);
    expect(firstWizardStepWithError(["endsAt", "peerCount"], "system")).toBe(2);
  });

  it("returns null when no step shows the fields", () => {
    expect(firstWizardStepWithError([], "system")).toBeNull();
    expect(firstWizardStepWithError(["unknown"], "system")).toBeNull();
  });
});

describe("wizardStepErrors", () => {
  it("shows the sprint step's errors and ignores the empty dates of a later step", () => {
    const errors = wizardStepErrors(EMPTY_PERIOD_FORM_VALUES, "sprint", NOW);
    expect(errors).toEqual({
      sprintId: "Sprint seçimi zorunludur.",
      teamId: "Ekip seçimi zorunludur.",
    });
  });

  it("passes the sprint step once sprint and team are chosen", () => {
    expect(
      wizardStepErrors({ ...EMPTY_PERIOD_FORM_VALUES, sprintId: "7", teamId: "3" }, "sprint", NOW),
    ).toEqual({});
  });

  it("asks for at least one relation on the types step", () => {
    expect(wizardStepErrors({ ...filled, relationGroups: [] }, "types", NOW)).toEqual({
      relationGroups: "En az bir değerlendirme ilişkisi seç.",
    });
  });

  it("checks the peer count range on the assignments step", () => {
    expect(wizardStepErrors({ ...filled, peerCount: "21" }, "assignments", NOW)).toEqual({
      peerCount: "Akran sayısı en fazla 20 olabilir.",
    });
    // Efe (21 Ara): 1 and 2 are allowed now.
    expect(wizardStepErrors({ ...filled, peerCount: "2" }, "assignments", NOW)).toEqual({});
    // Peers not chosen: the count is not checked.
    expect(
      wizardStepErrors({ ...filled, relationGroups: ["self"], peerCount: "21" }, "assignments", NOW),
    ).toEqual({});
  });

  it("checks the date range on the schedule step", () => {
    expect(
      wizardStepErrors(
        { ...filled, startsAt: "2026-12-28T09:00", endsAt: "2026-12-21T09:00" },
        "schedule",
        NOW,
      ),
    ).toEqual({ endsAt: "Bitiş, başlangıçtan sonra olmalıdır." });
    expect(wizardStepErrors({ ...filled, endsAt: "2026-12-19T09:00", startsAt: "2026-12-18T09:00" }, "schedule", NOW)).toEqual({
      endsAt: "Bitiş tarihi geçmişte olamaz.",
    });
  });

  it("asks a peer import period for its title on the schedule step", () => {
    expect(
      wizardStepErrors(
        { ...filled, source: "peer_import", sprintId: "", teamId: "" },
        "schedule",
        NOW,
      ),
    ).toEqual({ title: "Dönem adı zorunludur." });
  });

  it("has no checks on the info steps", () => {
    expect(wizardStepErrors(EMPTY_PERIOD_FORM_VALUES, "forms", NOW)).toEqual({});
    expect(wizardStepErrors(EMPTY_PERIOD_FORM_VALUES, "review", NOW)).toEqual({});
  });
});

describe("periodTypeLabels / relationGroupDetail", () => {
  it("lists the chosen relation groups of a system period in a fixed order", () => {
    expect(periodTypeLabels("system", ["program_team", "self"])).toEqual([
      "Öz",
      "Program ekibi ↔ Üye",
    ]);
  });

  it("shows the fixed type of an imported source", () => {
    expect(periodTypeLabels("baseline_inventory", [])).toEqual([
      "Öz (başlangıç envanteri, dosyadan aktarılır)",
    ]);
    expect(periodTypeLabels("peer_import", ["self"])).toEqual(["Akran (dosyadan aktarılır)"]);
  });

  it("names the relations behind a group", () => {
    expect(relationGroupDetail("mentor")).toBe("Mentor → Üye, Üye → Mentor");
    expect(relationGroupDetail("peer")).toBe("Akran");
  });
});

describe("wizardReviewRows", () => {
  const options = {
    sprints: [{ id: "7", name: "Sprint 7" }],
    teams: [{ id: "3", name: "Ekip Kuzey" }],
  };

  it("summarizes a system period", () => {
    expect(wizardReviewRows(filled, options)).toEqual([
      { label: "Kaynak", value: "Sistem dönemi" },
      { label: "Sprint", value: "Sprint 7" },
      { label: "Ekip", value: "Ekip Kuzey" },
      { label: "Türler", value: "Öz, Akran, Mentor ↔ Üye, Program ekibi ↔ Üye" },
      { label: "Akran sayısı", value: "4" },
      {
        label: "Tarih aralığı",
        value: "21.12.2026 09:00 – 28.12.2026 23:59 (Türkiye saati)",
      },
    ]);
  });

  it("says when peers are not evaluated and when a date is missing", () => {
    const rows = wizardReviewRows({ ...filled, relationGroups: ["self"], endsAt: "" }, options);
    expect(rows.find((row) => row.label === "Akran sayısı")?.value).toBe(
      "Akran değerlendirmesi yok",
    );
    expect(rows.find((row) => row.label === "Tarih aralığı")?.value).toBe(
      "21.12.2026 09:00 – — (Türkiye saati)",
    );
  });

  it("shows the title instead of sprint and team for a peer import period", () => {
    const rows = wizardReviewRows(
      { ...filled, source: "peer_import", title: "2025 bahar akran" },
      options,
    );
    expect(rows.map((row) => row.label)).toEqual([
      "Kaynak",
      "Dönem adı",
      "Türler",
      "Akran sayısı",
      "Tarih aralığı",
    ]);
    expect(rows[1]?.value).toBe("2025 bahar akran");
    expect(rows[3]?.value).toBe("Aktarımla belirlenir");
  });
});

describe("WIZARD_STEPS ids", () => {
  it("are unique", () => {
    const ids = WIZARD_STEPS.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("parseInitialPeriodSource (026 EK 4)", () => {
  it("turns ?kaynak=bagimsiz into the baseline inventory and ignores anything else", () => {
    expect(parseInitialPeriodSource("bagimsiz")).toBe("baseline_inventory");
    expect(parseInitialPeriodSource(["bagimsiz", "x"])).toBe("baseline_inventory");
    expect(parseInitialPeriodSource(undefined)).toBeUndefined();
    expect(parseInitialPeriodSource("system")).toBeUndefined();
    expect(parseInitialPeriodSource("toString")).toBeUndefined();
  });
});
