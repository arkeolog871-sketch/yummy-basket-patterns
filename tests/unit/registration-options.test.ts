import { describe, expect, it } from "vitest";
import { REGISTRATION_PROVIDERS, showExistingAccountForm, APPLICATION_EMAIL_SIGNUP_ALLOWED, LEGACY_EMAIL_SIGNIN_VISIBLE } from "@/lib/registration-options";
describe("kayıt seçenekleri", () => {
  it("yeni hesap için yalnız Google ve Apple sunar", () => { expect([...REGISTRATION_PROVIDERS]).toEqual(["google", "apple"]); });
  it("yeni kayıtta e-posta ve şifre formunu açmaz", () => { expect(showExistingAccountForm("signup")).toBe(false); });
  it("mevcut hesap girişini korur", () => { expect(showExistingAccountForm("signin")).toBe(true); });
  it("başvuruda e-posta ile yeni hesap oluşturmaz", () => { expect(APPLICATION_EMAIL_SIGNUP_ALLOWED).toBe(false); });
});

describe("giriş sayfası: yalnız Google ve Apple", () => {
  const { readFileSync } = require("node:fs") as typeof import("node:fs");
  const page = readFileSync("src/routes/auth.tsx", "utf8");
  it("giriş ve kayıt bölümleri ayrı, e-posta yolu yalnız eski hesap bağlantısının arkasında", () => {
    expect(page).toContain('data-testid="auth-signin-section"');
    expect(page).toContain('data-testid="auth-signup-section"');
    expect(page).toContain("LEGACY_EMAIL_SIGNIN_VISIBLE && legacyOpen");
    expect(page).not.toContain("setMode(");
  });
  it("e-postayla açılmış mevcut hesapların giriş yolu açık kalır (sahibin kararı, 10 Aralık 2026)", () => { expect(LEGACY_EMAIL_SIGNIN_VISIBLE).toBe(true); });
  it("en altta işletme başvuru düğmesi var", () => {
    expect(page).toContain('data-testid="auth-business-apply"');
    expect(page).toContain('to="/isletme-basvuru"');
  });
});
