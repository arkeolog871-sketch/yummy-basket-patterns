import type { AuditEntry } from "./audit.server";

/** Browser reports are not proof that a founder authenticated successfully. */
export function clientLoginReport(input: {
  /** Oturumdan doğrulanmış hesap; istemcinin gönderdiği bir değer olamaz. */
  actorId?: string | null;
  email: string;
  status: "success" | "error" | "denied";
  reason?: string;
}): AuditEntry {
  return {
    actorId: input.actorId ?? null,
    actorEmail: input.email,
    action: "client.founder_login_report",
    entity: "auth",
    status: "denied",
    detail: {
      source: "unverified_client",
      reported_status: input.status,
      ...(input.reason ? { reported_reason: input.reason } : {}),
    },
  };
}