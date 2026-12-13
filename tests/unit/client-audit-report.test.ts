import { describe, expect, it } from "vitest";
import { clientLoginReport } from "@/lib/client-audit-report";

describe("untrusted sign-in reports", () => {
  it("cannot manufacture an authoritative successful founder login", () => {
    const entry = clientLoginReport({ email: "person@example.com", status: "success", reason: "verified" });
    expect(entry.action).toBe("client.founder_login_report");
    expect(entry.status).toBe("denied");
    expect(entry.actorId).toBeNull();
    expect(entry.detail).toEqual({ source: "unverified_client", reported_status: "success", reported_reason: "verified" });
  });

  it("keeps the verified account but still never reports success", () => {
    const entry = clientLoginReport({ actorId: "user-1", email: "person@example.com", status: "success" });
    expect(entry.actorId).toBe("user-1");
    expect(entry.status).toBe("denied");
    expect(entry.action).toBe("client.founder_login_report");
  });
});

describe("sign-in report endpoint", () => {
  it("writes nothing for a caller without a verified session", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/audit.functions.ts", "utf8");
    const handler = source.slice(source.indexOf("export const logFounderLoginAttempt"), source.indexOf("export const listAuditLogs"));
    expect(handler.indexOf("if (!caller) return { ok: true };")).toBeGreaterThan(-1);
    expect(handler.indexOf("if (!caller) return { ok: true };")).toBeLessThan(handler.indexOf("await logAudit("));
    expect(handler).toContain("actorId: caller.userId");
  });
});
