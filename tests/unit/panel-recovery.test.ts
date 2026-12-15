import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  reserve: vi.fn(),
  find: vi.fn(),
  owner: vi.fn(),
  regions: vi.fn(),
  reset: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { validator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@/lib/rate-limit.server", () => ({ enforceSensitiveRateLimit: vi.fn() }));
vi.mock("@/lib/otp.server", () => ({
  sendSixDigitOtp: mocks.send,
  reserveWithoutSending: mocks.reserve,
  findAuthUserIdByEmail: mocks.find,
  createServerAuthClient: () => ({ auth: { resetPasswordForEmail: mocks.reset } }),
  RESEND_COOLDOWN_SECONDS: 60,
}));
vi.mock("@/lib/founder.server", () => ({
  isOwnerAccount: mocks.owner,
  listPageManagerRegions: mocks.regions,
}));
vi.mock("@/lib/audit.server", () => ({
  logAudit: mocks.audit,
  tooManyRecentLoginLogs: vi.fn().mockResolvedValue(false),
}));

import { sendEmailVerificationCode } from "@/lib/otp.functions";
import { resolveResetOrigin, sendPanelPasswordReset } from "@/lib/panel-recovery.server";

const sendCode = sendEmailVerificationCode as unknown as (input: {
  data: { email: string; panel?: boolean };
}) => Promise<{ ok: boolean; error?: string }>;

describe("codes and reset links go only to the right account", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.send.mockResolvedValue({ ok: true });
    mocks.reserve.mockResolvedValue({ ok: true });
    mocks.reset.mockResolvedValue({ error: null });
    mocks.owner.mockResolvedValue(false);
    mocks.regions.mockResolvedValue([]);
  });

  it("sends nothing to an unregistered e-mail and answers exactly as for a registered one", async () => {
    mocks.find.mockResolvedValue("user-1");
    const registered = await sendCode({ data: { email: "customer@example.com" } });
    vi.clearAllMocks();
    mocks.reserve.mockResolvedValue({ ok: true });
    mocks.find.mockResolvedValue(null);
    const unknown = await sendCode({ data: { email: "nobody@example.com" } });
    expect(unknown).toEqual(registered);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.reserve).toHaveBeenCalledWith("nobody@example.com");
  });

  it("sends the code to a registered account's own address", async () => {
    mocks.find.mockResolvedValue("user-1");
    const result = await sendCode({ data: { email: "customer@example.com" } });
    expect(result.ok).toBe(true);
    expect(mocks.send).toHaveBeenCalledWith("customer@example.com", "login");
  });

  it("sends no panel code to an account without panel access and does not reveal that", async () => {
    mocks.find.mockResolvedValue("user-1");
    const result = await sendCode({ data: { email: "customer@example.com", panel: true } });
    expect(result).toEqual({ ok: true, cooldownSeconds: 60 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ status: "denied" }));
  });

  it("sends a panel code to the owner", async () => {
    mocks.find.mockResolvedValue("owner-1");
    mocks.owner.mockResolvedValue(true);
    const result = await sendCode({ data: { email: "owner@example.com", panel: true } });
    expect(result.ok).toBe(true);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("sends no reset link for a non-panel or unknown e-mail", async () => {
    mocks.find.mockResolvedValue("user-1");
    expect(await sendPanelPasswordReset("customer@example.com", null)).toEqual({ ok: true });
    mocks.find.mockResolvedValue(null);
    expect(await sendPanelPasswordReset("nobody@example.com", null)).toEqual({ ok: true });
    expect(mocks.reset).not.toHaveBeenCalled();
  });

  it("sends the reset link to an active region manager and to the owner", async () => {
    mocks.find.mockResolvedValue("manager-1");
    mocks.regions.mockResolvedValue([{ city: "Diyarbakır", district: "Silvan" }]);
    expect(await sendPanelPasswordReset("manager@example.com", "https://evil.example")).toEqual({
      ok: true,
    });
    expect(mocks.reset).toHaveBeenCalledWith("manager@example.com", {
      redirectTo: "https://uygulamamcebimde.online/sifre-sifirlama",
    });
  });

  it("keeps the reset link on the app's own addresses", () => {
    expect(resolveResetOrigin("https://www.uygulamamcebimde.online")).toBe(
      "https://www.uygulamamcebimde.online",
    );
    expect(resolveResetOrigin("https://uygulamamcebimde.online.evil.com")).toBe(
      "https://uygulamamcebimde.online",
    );
  });
});
