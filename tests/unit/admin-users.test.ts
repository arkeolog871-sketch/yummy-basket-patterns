import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const TOTAL_USERS = 2345;
const TOTAL_PROFILES = 1013;

vi.mock("@/integrations/supabase/client.server", () => {
  const users = Array.from({ length: TOTAL_USERS }, (_, index) => ({ id: `u${index}` }));
  const profiles = Array.from({ length: TOTAL_PROFILES }, (_, index) => ({
    id: `u${index}`,
    full_name: `Ad ${index}`,
    phone: null,
  }));
  return {
    supabaseAdmin: {
      auth: {
        admin: {
          listUsers: async ({ page, perPage }: { page: number; perPage: number }) => ({
            data: { users: users.slice((page - 1) * perPage, page * perPage) },
            error: null,
          }),
        },
      },
      from: () => ({
        select: () => ({
          order: () => ({
            // Veritabanı gibi tek istekte en fazla 1000 satır verir.
            range: async (from: number, to: number) => ({
              data: profiles.slice(from, Math.min(to, from + 999) + 1),
              error: null,
            }),
          }),
        }),
      }),
    },
  };
});

describe("kurucu paneli kullanıcı listesi 1000'de kesilmez", () => {
  it("bütün hesapları okur", async () => {
    const { listAllAuthUsers } = await import("@/lib/admin-users.server");
    expect(await listAllAuthUsers()).toHaveLength(TOTAL_USERS);
  });

  it("1000'den fazla profilin adını okur", async () => {
    const { listAllProfileContacts } = await import("@/lib/admin-users.server");
    const profiles = await listAllProfileContacts();
    expect(profiles).toHaveLength(TOTAL_PROFILES);
    expect(profiles.at(-1)?.full_name).toBe(`Ad ${TOTAL_PROFILES - 1}`);
  });

  it("panel okumaları sabit sayfa sınırı ve tek istekli profil okuması kullanmaz", () => {
    for (const file of [
      "src/lib/founder-overview-detail.functions.ts",
      "src/lib/founder.functions.ts",
    ]) {
      const text = readFileSync(join(process.cwd(), file), "utf8");
      expect(text).not.toMatch(/page <= 5;/);
      expect(text).not.toMatch(
        /from\("profiles"\)\s*\.select\("id, (phone, )?full_name(, phone)?"\);/,
      );
    }
  });
});
