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
});