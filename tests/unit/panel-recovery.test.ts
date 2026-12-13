import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_NOT_REGISTERED_MESSAGE, PANEL_UNAUTHORIZED_MESSAGE } from "@/lib/otp";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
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
    mocks.reset.mockResolvedValue({ error: null });
    mocks.owner.mockResolvedValue(false);
    mocks.regions.mockResolvedValue([]);
  });

  it("refuses an unregistered e-mail with a wrong e-mail warning and sends nothing", async () => {
    mocks.find.mockResolvedValue(null);
    const result = await sendCode({ data: { email: "nobody@example.com" } });
    expect(result).toEqual({ ok: false, error: EMAIL_NOT_REGISTERED_MESSAGE });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("sends the code to a registered account's own address", async () => {
    mocks.find.mockResolvedValue("user-1");
    const result = await sendCode({ data: { email: "customer@example.com" } });
    expect(result.ok).toBe(true);
    expect(mocks.send).toHaveBeenCalledWith("customer@example.com", "login");
  });

  it("refuses a panel code for a registered account without panel access", async () => {
    mocks.find.mockResolvedValue("user-1");
    const result = await sendCode({ data: { email: "customer@example.com", panel: true } });
    expect(result).toEqual({ ok: false, error: PANEL_UNAUTHORIZED_MESSAGE });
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
    expect(await sendPanelPasswordReset("customer@example.com", null)).toEqual({
      ok: false,
      error: PANEL_UNAUTHORIZED_MESSAGE,
    });
    mocks.find.mockResolvedValue(null);
    expect((await sendPanelPasswordReset("nobody@example.com", null)).ok).toBe(false);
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
