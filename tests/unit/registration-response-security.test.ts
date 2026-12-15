import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn(), find: vi.fn(), reserve: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { validator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/lib/rate-limit.server", () => ({ enforceSensitiveRateLimit: vi.fn() }));
vi.mock("@/lib/otp.server", () => ({
  createUnverifiedAccount: mocks.create,
  sendSixDigitOtp: mocks.send,
  findAuthUserIdByEmail: mocks.find,
  reserveSend: mocks.reserve,
  reserveWithoutSending: mocks.reserve,
  RESEND_COOLDOWN_SECONDS: 60,
}));
import { registerWithEmailCode } from "@/lib/otp.functions";

describe("registration does not disclose account existence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.send.mockResolvedValue({ ok: true });
    mocks.find.mockResolvedValue("user-id");
  });
  it("returns the same public result for existing and new accounts", async () => {
    const input = { data: { email: "customer@example.com", password: "Example-password-1", fullName: "Test Customer", phone: "05321234567" } };
    mocks.create.mockResolvedValueOnce({ ok: true });
    const newAccount = await registerWithEmailCode(input);
    mocks.create.mockResolvedValueOnce({ ok: false, existing: true });
    const existingAccount = await registerWithEmailCode(input);
    expect(newAccount).toEqual({ ok: true, cooldownSeconds: 60 });
    expect(existingAccount).toEqual(newAccount);
    expect(existingAccount).not.toHaveProperty("existing");
  });
});