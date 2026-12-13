import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applicationRecipients, staffPushMessage, STAFF_PUSH_URLS } from "@/lib/staff-push";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

const state = vi.hoisted(() => ({
  sent: [] as string[],
  tokenRows: [] as { id: string; token: string; user_id: string }[],
  requestedUserIds: [] as string[],
}));

vi.mock("@/lib/fcm.server", () => ({
  sendFcmToToken: async (token: string) => {
    state.sent.push(token);
    return { result: "sent" };
  },
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const table = (name: string) => ({
    select: () => ({
      eq: async (_column: string, value: unknown) =>
        name === "user_roles"
          ? { data: value === "founder" ? [{ user_id: "founder" }] : [], error: null }
          : {
              data: [{ user_id: "manager", city: "Diyarbakır", district: "Silvan" }],
              error: null,
            },
      in: async (_column: string, ids: string[]) => {
        state.requestedUserIds = ids;
        return { data: state.tokenRows.filter((row) => ids.includes(row.user_id)), error: null };
      },
    }),
    delete: () => ({ in: async () => ({ error: null }) }),
  });
  return { supabaseAdmin: { from: table } };
});

describe("yetkili bildirimleri: alıcılar ve metin", () => {
  const managers = [
    { user_id: "m-silvan", city: "Diyarbakır", district: "Silvan" },
    { user_id: "m-kulp", city: "Diyarbakır", district: "Kulp" },
  ];

  it("yeni başvuru: kurucular + yalnız o ilçenin bölge yöneticisi", () => {
    expect(applicationRecipients(["f1"], managers, "DİYARBAKIR ", "silvan")).toEqual([
      "f1",
      "m-silvan",
    ]);
  });

  it("il/ilçesi olmayan başvuru yalnız kuruculara gider", () => {
    expect(applicationRecipients(["f1", "f1"], managers, null, null)).toEqual(["f1"]);
  });

  it("bildirim metni kişisel veri içermez ve ilgili sekmeyi açar", () => {
    const deletion = staffPushMessage("deletion_request");
    expect(deletion.body).not.toMatch(/@/);
    expect(deletion.url).toBe(STAFF_PUSH_URLS.deletionRequests);
    const application = staffPushMessage("new_application", {
      businessName: "Örnek Kebap",
      district: "Silvan",
    });
    expect(application.body).toContain("Örnek Kebap (Silvan)");
    expect(application.url).toBe(STAFF_PUSH_URLS.applications);
  });
});

describe("yetkili bildirimleri: gönderim yalnız yetkililere", () => {
  beforeEach(() => {
    state.sent.length = 0;
    state.requestedUserIds = [];
    state.tokenRows = [
      { id: "1", token: "t-founder", user_id: "founder" },
      { id: "2", token: "t-manager", user_id: "manager" },
      { id: "3", token: "t-customer", user_id: "customer" },
    ];
  });

  it("müşteri kimliği verilse bile müşterinin cihazına gönderilmez", async () => {
    const { sendStaffPush } = await import("@/lib/staff-push.server");
    const summary = await sendStaffPush(["founder", "customer", "manager"], {
      title: "x",
      body: "y",
    });
    expect(state.requestedUserIds.sort()).toEqual(["founder", "manager"]);
    expect(state.sent.sort()).toEqual(["t-founder", "t-manager"]);
    expect(summary.sent).toBe(2);
  });

  it("yalnız müşteri kimliği verilirse hiçbir şey gönderilmez", async () => {
    const { sendStaffPush } = await import("@/lib/staff-push.server");
    const summary = await sendStaffPush(["customer"], { title: "x", body: "y" });
    expect(state.sent).toEqual([]);
    expect(summary.devices).toBe(0);
  });
});

describe("yetkili bildirimleri: bağlantılar", () => {
  it("başvuru ve silme talebi bildirim gönderir", () => {
    expect(read("src/lib/business-applications.functions.ts")).toContain(
      "notifyStaffOfNewApplication",
    );
    expect(read("src/lib/account.functions.ts")).toContain("notifyStaffOfDeletionRequest");
  });

  it("cihaz kaydı panel yetkisi ister; müşteri tarafında jeton sunucuya gitmez", () => {
    const functions = read("src/lib/staff-push.functions.ts");
    const handlers = functions.split("createServerFn(").slice(1);
    expect(handlers).toHaveLength(4);
    for (const handler of handlers) expect(handler).toContain("assertPanelAccess");
    expect(read("src/routes/__root.tsx")).not.toMatch(/registerStaffDevice|FcmTokenBridge/);
  });

  it("yayın konusu (herkese duyuru) gönderimi geri gelmedi", () => {
    expect(read("src/lib/fcm.server.ts")).not.toMatch(/topic/);
  });
});
