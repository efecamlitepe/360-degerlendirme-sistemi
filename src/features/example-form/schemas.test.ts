import { describe, expect, it } from "vitest";
import { exampleFormSchema } from "./schemas";

describe("exampleFormSchema", () => {
  it("fails with Turkish messages when inputs are empty", () => {
    const result = exampleFormSchema.safeParse({
      fullName: "",
      email: "",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.fullName).toEqual(["Ad soyad zorunludur."]);
      expect(fieldErrors.email).toEqual(["E-posta zorunludur."]);
    }
  });

  it("fails with required Turkish messages when inputs contain only whitespace", () => {
    const result = exampleFormSchema.safeParse({
      fullName: "   ",
      email: "   ",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.fullName).toEqual(["Ad soyad zorunludur."]);
      expect(fieldErrors.email).toEqual(["E-posta zorunludur."]);
    }
  });

  it("fails when fullName is shorter than 2 characters", () => {
    const result = exampleFormSchema.safeParse({
      fullName: "A",
      email: "ayse@ornek.com",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.fullName).toEqual([
        "Ad soyad en az 2 karakter olmalıdır.",
      ]);
      expect(fieldErrors.email).toBeUndefined();
    }
  });

  it("fails when fullName trims down to 1 character", () => {
    const result = exampleFormSchema.safeParse({
      fullName: " A ",
      email: "ayse@ornek.com",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      expect(fieldErrors.fullName).toEqual([
        "Ad soyad en az 2 karakter olmalıdır.",
      ]);
    }
  });

  it.each(["abc", "ayse@", "@ornek.com", "ayse@ornek"])(
    "fails with Turkish message for invalid email: %s",
    (invalidEmail) => {
      const result = exampleFormSchema.safeParse({
        fullName: "Ayşe Yılmaz",
        email: invalidEmail,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const fieldErrors = result.error.flatten().fieldErrors;
        expect(fieldErrors.email).toEqual([
          "Geçerli bir e-posta adresi gir.",
        ]);
        expect(fieldErrors.fullName).toBeUndefined();
      }
    }
  );

  it("passes and trims values for valid input", () => {
    const result = exampleFormSchema.safeParse({
      fullName: "  Ayşe Yılmaz  ",
      email: "  ayse@ornek.com  ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        fullName: "Ayşe Yılmaz",
        email: "ayse@ornek.com",
      });
    }
  });
});
