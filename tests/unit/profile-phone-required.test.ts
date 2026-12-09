import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hasProfilePhone, isProfileComplete } from "@/lib/profile-completion";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("kayıtta cep telefonu zorunlu", () => {
  it("profil ad soyad VE cep telefonuyla tamam sayılır", () => {
    expect(isProfileComplete({ full_name: "Ali Veli", phone: "0532 123 45 67" })).toBe(true);
    expect(isProfileComplete({ full_name: "Ali Veli", phone: null })).toBe(false);
    expect(isProfileComplete({ full_name: "Ali Veli", phone: "0412 711 22 00" })).toBe(false);
    expect(isProfileComplete({ full_name: "Ali", phone: "05321234567" })).toBe(false);
    expect(isProfileComplete(null)).toBe(false);
    expect(hasProfilePhone("+90 532 123 45 67")).toBe(true);
    expect(hasProfilePhone("5321234567")).toBe(true);
  });

  it("kayıt formunda telefon zorunlu alan", () => {
    const page = read("src/routes/auth.tsx");
    expect(page).toContain('<Label htmlFor="phone">Cep telefonu</Label>');
    expect(page).not.toContain("Telefon numarası (opsiyonel)");
    expect(page).toContain("if (!hasProfilePhone(phone)) {");
  });

  it("Google/Apple ve telefonu olmayan eski hesaplardan giriş sonrası bir kez istenir", () => {
    const form = read("src/components/auth/ProfileCompletionForm.tsx");
    expect(form).toContain("const needsPhone = !hasProfilePhone(profile?.phone);");
    // Kayıtlı adresteki numara öneri olarak doldurulur.
    expect(form).toContain("profile?.phone_suggestion");
    const fns = read("src/lib/profile.functions.ts");
    expect(fns).toContain("export const completeProfile");
    expect(fns).toContain("phone_suggestion: address.data?.phone ?? null,");
    expect(read("src/components/auth/HomeAuthGate.tsx")).toContain(
      "isProfileComplete(profileQuery.data)",
    );
  });
});
