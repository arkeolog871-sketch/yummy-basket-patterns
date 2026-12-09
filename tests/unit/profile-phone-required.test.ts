import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  hasProfilePhone,
  isProfileComplete,
  PROFILE_PHONE_REQUIRED,
} from "@/lib/profile-completion";
import { registerSchema } from "@/lib/otp-schemas";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("telefon zorunluluğu askıda (anahtarla geri açılabilir)", () => {
  it("anahtar kapalı: profil ad soyadla tamam, telefon gerekmez", () => {
    expect(PROFILE_PHONE_REQUIRED).toBe(false);
    expect(isProfileComplete({ full_name: "Ali Veli", phone: null })).toBe(true);
    expect(isProfileComplete({ full_name: "Ali", phone: "05321234567" })).toBe(false);
    expect(isProfileComplete(null)).toBe(false);
    expect(hasProfilePhone("+90 532 123 45 67")).toBe(true);
    expect(hasProfilePhone("0412 711 22 00")).toBe(false);
  });

  it("kayıtta telefon isteğe bağlı; girildiyse cep numarası olmalı", () => {
    const base = { email: "a@b.co", password: "secret1", fullName: "Ali Veli" };
    expect(() => registerSchema.parse(base)).not.toThrow();
    expect(() => registerSchema.parse({ ...base, phone: "" })).not.toThrow();
    expect(() => registerSchema.parse({ ...base, phone: "05321234567" })).not.toThrow();
    expect(() => registerSchema.parse({ ...base, phone: "0412 711 22 00" })).toThrow(
      /Cep telefonu/,
    );
  });

  it("form ve giriş sonrası adım anahtara bağlı", () => {
    const page = read("src/routes/auth.tsx");
    expect(page).toContain('"Cep telefonu (isteğe bağlı)"');
    expect(page).toContain("required={PROFILE_PHONE_REQUIRED}");
    const form = read("src/components/auth/ProfileCompletionForm.tsx");
    expect(form).toContain(
      "const needsPhone = PROFILE_PHONE_REQUIRED && !hasProfilePhone(profile?.phone);",
    );
    // Kayıtlı adresteki numara önerisi duruyor (anahtar açılınca kullanılır).
    expect(read("src/lib/profile.functions.ts")).toContain(
      "phone_suggestion: address.data?.phone ?? null,",
    );
    expect(read("src/components/auth/HomeAuthGate.tsx")).toContain(
      "isProfileComplete(profileQuery.data)",
    );
  });
});
