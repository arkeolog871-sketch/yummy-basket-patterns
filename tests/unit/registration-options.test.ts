import { describe, expect, it } from "vitest";
import { REGISTRATION_PROVIDERS, showExistingAccountForm, APPLICATION_EMAIL_SIGNUP_ALLOWED } from "@/lib/registration-options";
describe("kayıt seçenekleri", () => {
  it("yeni hesap için yalnız Google ve Apple sunar", () => { expect([...REGISTRATION_PROVIDERS]).toEqual(["google", "apple"]); });
  it("yeni kayıtta e-posta ve şifre formunu açmaz", () => { expect(showExistingAccountForm("signup")).toBe(false); });
  it("mevcut hesap girişini korur", () => { expect(showExistingAccountForm("signin")).toBe(true); });
  it("başvuruda e-posta ile yeni hesap oluşturmaz", () => { expect(APPLICATION_EMAIL_SIGNUP_ALLOWED).toBe(false); });
});
