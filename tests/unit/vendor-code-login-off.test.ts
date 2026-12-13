import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VENDOR_EMAIL_CODE_LOGIN_ENABLED } from "@/lib/registration-options";

describe("işletme e-posta kodu girişi", () => {
  const source = readFileSync("src/lib/vendor-auth.functions.ts", "utf8");

  it("kapalıdır", () => {
    expect(VENDOR_EMAIL_CODE_LOGIN_ENABLED).toBe(false);
  });

  it("kapalıyken hesap aranmadan ve e-posta gönderilmeden döner", () => {
    const request = source.slice(
      source.indexOf("export const requestVendorLoginCode"),
      source.indexOf("export const verifyVendorLoginCode"),
    );
    const guard = request.indexOf("if (!VENDOR_EMAIL_CODE_LOGIN_ENABLED) {");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(request.indexOf("findVendorUser("));
    expect(guard).toBeLessThan(request.indexOf("sendSixDigitOtp("));
    expect(guard).toBeLessThan(request.indexOf("reserveSend("));
  });

  it("kod doğrulama da kapalıdır", () => {
    const verify = source.slice(source.indexOf("export const verifyVendorLoginCode"));
    expect(verify.indexOf("if (!VENDOR_EMAIL_CODE_LOGIN_ENABLED) {")).toBeLessThan(
      verify.indexOf("findVendorUser("),
    );
  });
});
