import { describe, expect, it } from "vitest";

import {
  formatIstanbulDateRange,
  formatIstanbulEdge,
  addIstanbulBusinessDays,
  defaultPeriodEndsAt,
  formatIstanbulDateTime,
  formatIstanbulLongDate,
  formatIstanbulLongDateTime,
  nextIstanbulMinuteLocal,
  parseIstanbulDateTime,
  toIstanbulDateTimeLocal,
} from "./date-time";

describe("parseIstanbulDateTime", () => {
  it("reads the value as Turkey time (UTC+3)", () => {
    const date = parseIstanbulDateTime("2026-12-07T09:30");
    expect(date?.toISOString()).toBe("2026-12-07T06:30:00.000Z");
  });

  it("handles 23:59 at the end of a day", () => {
    const date = parseIstanbulDateTime("2026-12-10T23:59");
    expect(date?.toISOString()).toBe("2026-12-10T20:59:00.000Z");
  });

  it.each(["", "2026-12-07", "2026-12-07 09:30", "07.12.2026 09:30", "abc"])(
    "returns null for a wrong format: %s",
    (value) => {
      expect(parseIstanbulDateTime(value)).toBeNull();
    }
  );

  it.each(["2026-02-30T10:00", "2026-13-01T10:00", "2026-12-07T24:00"])(
    "returns null for a date that does not exist: %s",
    (value) => {
      expect(parseIstanbulDateTime(value)).toBeNull();
    }
  );
});

describe("toIstanbulDateTimeLocal", () => {
  it("shows a UTC moment as Turkey time", () => {
    expect(toIstanbulDateTimeLocal(new Date("2026-12-07T21:30:00Z"))).toBe(
      "2026-12-08T00:30"
    );
  });

  it("is the reverse of parseIstanbulDateTime", () => {
    const value = "2026-12-07T09:30";
    const date = parseIstanbulDateTime(value);
    expect(date && toIstanbulDateTimeLocal(date)).toBe(value);
  });
});

describe("formatIstanbulDateTime", () => {
  it("shows a database timestamp as Turkey time", () => {
    expect(formatIstanbulDateTime("2026-12-05T11:00:00+00:00")).toBe(
      "05.12.2026 14:00",
    );
  });

  it("formats a Postgres timestamp with microseconds as Turkey time", () => {
    expect(formatIstanbulDateTime("2026-12-05T11:00:00.123456+00:00")).toBe(
      "05.12.2026 14:00",
    );
  });

  it("moves to the next day when Turkey time passes midnight", () => {
    expect(formatIstanbulDateTime("2026-12-10T21:30:00.000Z")).toBe(
      "11.12.2026 00:30",
    );
  });

  it("accepts a Date", () => {
    expect(formatIstanbulDateTime(new Date("2026-01-02T06:05:00Z"))).toBe(
      "02.01.2026 09:05",
    );
  });

  it("returns a dash for an invalid value", () => {
    expect(formatIstanbulDateTime("not a date")).toBe("—");
  });
});

describe("addIstanbulBusinessDays", () => {
  it("adds 2 business days within the same week (Monday → Wednesday, same time)", () => {
    const start = parseIstanbulDateTime("2026-12-07T14:30")!;
    const end = addIstanbulBusinessDays(start, 2);
    expect(toIstanbulDateTimeLocal(end)).toBe("2026-12-09T14:30");
  });

  it("skips Saturday and Sunday when crossing a weekend (Friday → Tuesday, same time)", () => {
    const friday = parseIstanbulDateTime("2026-12-11T18:00")!;
    const end = addIstanbulBusinessDays(friday, 2);
    expect(toIstanbulDateTimeLocal(end)).toBe("2026-12-15T18:00");
  });

  it("skips Saturday and Sunday when starting on Thursday (Thursday → Monday)", () => {
    const thursday = parseIstanbulDateTime("2026-12-10T23:59")!;
    const end = addIstanbulBusinessDays(thursday, 2);
    expect(toIstanbulDateTimeLocal(end)).toBe("2026-12-14T23:59");
  });

  it("counts Monday and Tuesday when starting on Saturday or Sunday", () => {
    const saturday = parseIstanbulDateTime("2026-12-12T12:00")!;
    const sunday = parseIstanbulDateTime("2026-12-13T23:59")!;
    expect(toIstanbulDateTimeLocal(addIstanbulBusinessDays(saturday, 2))).toBe(
      "2026-12-15T12:00",
    );
    expect(toIstanbulDateTimeLocal(addIstanbulBusinessDays(sunday, 2))).toBe(
      "2026-12-15T23:59",
    );
  });

  it("determines weekdays in Europe/Istanbul even when UTC date is still the previous day", () => {
    // 2026-12-11T21:30Z is Friday in UTC, but Saturday 00:30 in Istanbul (UTC+3).
    const utcFridayNight = new Date("2026-12-11T21:30:00.000Z");
    const end = addIstanbulBusinessDays(utcFridayNight, 2);
    expect(toIstanbulDateTimeLocal(end)).toBe("2026-12-15T00:30");
    expect(end.toISOString()).toBe("2026-12-14T21:30:00.000Z");
  });

  it("returns an equal copy without mutating input when businessDays is 0", () => {
    const original = new Date("2026-12-08T10:00:00.000Z");
    const result = addIstanbulBusinessDays(original, 0);
    expect(result).not.toBe(original);
    expect(result.getTime()).toBe(original.getTime());
  });

  it.each([-1, 1.5, Number.NaN])(
    "throws RangeError for invalid businessDays (%s)",
    (days) => {
      expect(() => addIstanbulBusinessDays(new Date(), days)).toThrow(
        RangeError,
      );
    },
  );
});

describe("nextIstanbulMinuteLocal", () => {
  it("advances to the next minute across midnight in Turkey time", () => {
    const endOfDay = parseIstanbulDateTime("2026-12-11T23:59")!;
    expect(nextIstanbulMinuteLocal(endOfDay)).toBe("2026-12-12T00:00");
  });

  it("floors seconds before advancing 1 minute so the returned minute is strictly after", () => {
    const withSeconds = new Date("2026-12-11T11:00:45.000Z"); // 14:00:45 Istanbul
    expect(nextIstanbulMinuteLocal(withSeconds)).toBe("2026-12-11T14:01");
  });
});

describe("defaultPeriodEndsAt", () => {
  it("adds 3 calendar days on weekdays and sets 23:59", () => {
    expect(defaultPeriodEndsAt("2026-12-07")).toBe("2026-12-10T23:59");
  });

  it("does not skip weekends (Saturday -> Tuesday, Friday -> Monday)", () => {
    expect(defaultPeriodEndsAt("2026-12-05")).toBe("2026-12-08T23:59");
    expect(defaultPeriodEndsAt("2026-12-11")).toBe("2026-12-14T23:59");
  });

  it("handles month transition (30 Nov -> 3 Dec)", () => {
    expect(defaultPeriodEndsAt("2026-11-30")).toBe("2026-12-03T23:59");
  });

  it("handles year transition (30 Dec 2026 -> 2 Jan 2027)", () => {
    expect(defaultPeriodEndsAt("2026-12-30")).toBe("2027-01-02T23:59");
  });

  it("handles leap year and non-leap year February transitions", () => {
    expect(defaultPeriodEndsAt("2028-02-28")).toBe("2028-03-02T23:59");
    expect(defaultPeriodEndsAt("2028-02-29")).toBe("2028-03-03T23:59");
    expect(defaultPeriodEndsAt("2027-02-28")).toBe("2027-03-03T23:59");
  });

  it.each([null, undefined, "", "2026-02-30", "2027-02-29", "not-a-date"])(
    "returns null for missing or invalid date (%s)",
    (value) => {
      expect(defaultPeriodEndsAt(value)).toBeNull();
    },
  );
});

describe("formatIstanbulLongDate(Time)", () => {
  it("ay adıyla, Türkiye saatine göre yazar", () => {
    expect(formatIstanbulLongDateTime("2026-11-30T21:00:00Z")).toBe("1 Ara 2026, 00:00");
    expect(formatIstanbulLongDate("2027-01-10T20:59:00Z")).toBe("10 Oca 2027");
    expect(formatIstanbulLongDateTime("x")).toBe("—");
    expect(formatIstanbulLongDate("x")).toBe("—");
  });
});

describe("formatIstanbulDateRange (Efe, 23 Ara)", () => {
  it.each([
    ["2026-11-30T21:00:00Z", "2027-01-10T20:59:00Z", "1 Ara 2026 – 10 Oca 2027"],
    ["2026-11-10T09:00:00Z", "2026-11-28T18:00:00Z", "10 Kas – 28 Kas 2026, 21:00"],
    ["2026-11-28T06:00:00Z", "2026-11-28T20:59:00Z", "28 Kas 2026"],
  ])("%s – %s → %s", (start, end, expected) => {
    expect(formatIstanbulDateRange(start, end)).toBe(expected);
  });

  it("start only, and the time left out at the day's edge", () => {
    expect(formatIstanbulDateRange("2026-11-30T21:00:00Z", null)).toBe("1 Ara 2026");
    expect(formatIstanbulEdge("2026-11-30T21:00:00Z", "start")).toBe("1 Ara 2026");
    expect(formatIstanbulEdge("2026-11-30T21:00:00Z", "end")).toBe("1 Ara 2026, 00:00");
  });
});
