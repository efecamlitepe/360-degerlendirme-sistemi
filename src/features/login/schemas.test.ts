import { describe, expect, it } from "vitest";

import { codeStepSchema, emailStepSchema } from "./schemas";

describe("emailStepSchema", () => {
  it("accepts a valid email and trims it", () => {
    const result = emailStepSchema.safeParse({
      email: "  ornek@divizyon.org  ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ email: "ornek@divizyon.org" });
    }
  });

  it("rejects empty email with Turkish message", () => {
    const result = emailStepSchema.safeParse({ email: "   " });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("E-posta zorunludur.");
    }
  });

  it("rejects an invalid email with Turkish message", () => {
    const result = emailStepSchema.safeParse({ email: "ornek" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "Geçerli bir e-posta adresi gir.",
      );
    }
  });

  it("has no password field", () => {
    expect(Object.keys(emailStepSchema.shape)).toEqual(["email"]);
  });
});

describe("codeStepSchema", () => {
  it("accepts an 8-digit code and drops spaces from a pasted code", () => {
    const result = codeStepSchema.safeParse({ code: " 0123 4567 " });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ code: "01234567" });
    }
  });

  it("rejects an empty code with Turkish message", () => {
    const result = codeStepSchema.safeParse({ code: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("Kod zorunludur.");
    }
  });

  it.each(["123456", "1234567", "123456789", "1234a678", "1234-678"])("rejects %s", (code) => {
    const result = codeStepSchema.safeParse({ code });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(
        "Kod 8 haneli bir sayı olmalı. E-postandaki kodu gir.",
      );
    }
  });
});
