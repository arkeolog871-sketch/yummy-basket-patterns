import { describe, expect, it } from "vitest";
import { registerSchema, sendOtpSchema, verifyOtpSchema } from "@/lib/otp-schemas";

describe("user registration validation", () => {
  const valid = {
    email: "yeni@example.com",
    password: "secret1",
    fullName: "Ali Veli",
    phone: "05321234567",
  };

  it("accepts a complete customer registration payload", () => {
    expect(registerSchema.parse(valid)).toEqual(valid);
  });

  it("lowercases emails so iOS autocapitalize cannot split the account", () => {
    expect(registerSchema.parse({ ...valid, email: "Yeni@Example.COM" }).email).toBe(
      "yeni@example.com",
    );
    expect(sendOtpSchema.parse({ email: "  Ali@Ex.COM " }).email).toBe("ali@ex.com");
  });

  it("rejects invalid email", () => {
    expect(() => registerSchema.parse({ ...valid, email: "not-an-email" })).toThrow(/e-posta/i);
    expect(() => registerSchema.parse({ ...valid, email: "" })).toThrow();
  });

  it("rejects missing or short passwords", () => {
    expect(() => registerSchema.parse({ ...valid, password: "" })).toThrow(/en az 6/);
    expect(() => registerSchema.parse({ ...valid, password: "12345" })).toThrow(/en az 6/);
  });

  it("rejects empty name; phone is required and must be a mobile number", () => {
    expect(() => registerSchema.parse({ ...valid, fullName: " " })).toThrow();
    expect(() => registerSchema.parse({ ...valid, phone: "123" })).toThrow(/Cep telefonu/);
    expect(() => registerSchema.parse({ ...valid, phone: "" })).toThrow(/Cep telefonu/);
    expect(() => registerSchema.parse({ ...valid, phone: "0412 711 22 00" })).toThrow(
      /Cep telefonu/,
    );
    const { phone: _phone, ...withoutPhone } = valid;
    expect(() => registerSchema.parse(withoutPhone)).toThrow();
  });

  it("rejects missing fields", () => {
    expect(() => registerSchema.parse({ email: valid.email })).toThrow();
  });
});

describe("OTP request/verify validation", () => {
  it("rejects invalid email on send", () => {
    expect(() => sendOtpSchema.parse({ email: "bad" })).toThrow(/e-posta/i);
  });

  it("defaults termsAccepted to false so API bypass without consent fails later", () => {
    const parsed = verifyOtpSchema.parse({ email: "a@b.co", code: "123456" });
    expect(parsed.termsAccepted).toBe(false);
  });
});
