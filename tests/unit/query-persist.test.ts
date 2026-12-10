import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import {
  clearUserScopedQueries,
  isPersistedQueryKey,
  readPersistedQueries,
  writePersistedQueries,
} from "@/lib/query-persist";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

describe("açılış hızı: son bilinen veriler telefonda", () => {
  it("yalnız seçili sorgular saklanır; oturumsuz kullanıcıya özel sonuç saklanmaz", () => {
    expect(isPersistedQueryKey(["site-settings"])).toBe(true);
    expect(isPersistedQueryKey(["home-businesses", "", ""])).toBe(true);
    expect(isPersistedQueryKey(["restaurant", "simpil"])).toBe(true);
    expect(isPersistedQueryKey(["access-context", "user-1"])).toBe(true);
    expect(isPersistedQueryKey(["access-context", "anon"])).toBe(false);
    expect(isPersistedQueryKey(["my-profile-gate", "anon"])).toBe(false);
    // Kurucu paneli ve siparişler saklanmaz.
    expect(isPersistedQueryKey(["admin-data"])).toBe(false);
    expect(isPersistedQueryKey(["admin-users"])).toBe(false);
    expect(isPersistedQueryKey(["contact-directory"])).toBe(false);
    expect(isPersistedQueryKey(["my-orders"])).toBe(false);
  });

  it("yazılan okunur; 7 günden eski kayıt ve bilinmeyen anahtar atlanır", () => {
    const store = memoryStorage();
    const now = 1_800_000_000_000;
    writePersistedQueries(
      [
        { key: ["site-settings"], data: { a: 1 }, updatedAt: now - 1000 },
        { key: ["app-categories"], data: [1], updatedAt: now - 8 * 24 * 60 * 60_000 },
        { key: ["admin-data"], data: { secret: true }, updatedAt: now },
      ],
      store,
    );
    expect(readPersistedQueries(now, store).map((entry) => entry.key)).toEqual([["site-settings"]]);
  });

  it("çıkışta kullanıcıya özel kayıtlar silinir, herkese açıklar kalır", () => {
    const store = memoryStorage();
    const now = Date.now();
    writePersistedQueries(
      [
        { key: ["site-settings"], data: {}, updatedAt: now },
        { key: ["access-context", "u1"], data: { role: "customer" }, updatedAt: now },
        { key: ["my-profile-gate", "u1"], data: { phone: "x" }, updatedAt: now },
      ],
      store,
    );
    clearUserScopedQueries(store);
    expect(readPersistedQueries(now, store).map((entry) => entry.key[0])).toEqual([
      "site-settings",
    ]);
  });

  it("bozuk depolama uygulamayı durdurmaz", () => {
    const store = memoryStorage();
    store.setItem("silvan.query-cache.v1", "{bozuk");
    expect(readPersistedQueries(Date.now(), store)).toEqual([]);
  });

  it("kökte bağlanınca yüklenir, çıkışta temizlenir; ana sayfa listesi sunucuda beklenmez", () => {
    const root = read("src/routes/__root.tsx");
    // Sayfa bağlandıktan sonra (bkz. route-hydration.test.ts).
    expect(root).toContain("stop = installQueryPersistence(queryClient);");
    expect(root).toContain('if (event === "SIGNED_OUT") clearUserScopedQueries();');
    expect(read("src/lib/session-hint-cookie.ts")).toContain(".server(() => true)");
  });

  it("saklanan sonuç, sunucudan gelmiş taze sonucu ezmez", async () => {
    const { installQueryPersistence } = await import("@/lib/query-persist");
    const client = new QueryClient();
    client.setQueryData(["site-settings"], { fresh: true });
    const stop = installQueryPersistence(client);
    expect(client.getQueryData(["site-settings"])).toEqual({ fresh: true });
    stop();
  });
});

describe("yasal sayfalar: kimlik bilgisi istemciye taşınır (React #418)", () => {
  it("yükleyici kimlik bilgisini döndürür, sayfa ilk çizimde onu kullanır", () => {
    const legal = read("src/components/legal/LegalDocument.tsx");
    expect(legal).toContain("return { platformIdentity, platformIdentityAt: Date.now() };");
    expect(legal).toContain("initialData: () => loaderData?.platformIdentity,");
    expect(read("src/routes/kvkk.tsx")).toContain(
      "loader: ({ context }) => preloadPlatformIdentity(context.queryClient),",
    );
    expect(read("src/routes/yasal.$slug.tsx")).toContain("...identity };");
  });
});
