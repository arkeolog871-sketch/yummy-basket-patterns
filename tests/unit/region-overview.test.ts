import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const orderIdFilters: string[][] = [];

/** Kullanılan zinciri taklit eden küçük sorgu oluşturucu. */
function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  let head = false;
  const api = {
    select: (_columns: string, options?: { head?: boolean }) => {
      head = Boolean(options?.head);
      return api;
    },
    eq: (column: string, value: unknown) => {
      if (!column.includes(".")) rows = rows.filter((row) => row[column] === value);
      return api;
    },
    in: (column: string, values: readonly unknown[]) => {
      if (table === "orders" && column === "restaurant_id") orderIdFilters.push(values as string[]);
      rows = rows.filter((row) => values.includes(row[column]));
      return api;
    },
    gte: (column: string, value: string) => {
      rows = rows.filter((row) => String(row[column]) >= value);
      return api;
    },
    order: (column: string, options?: { ascending?: boolean }) => {
      const sign = options?.ascending === false ? -1 : 1;
      rows.sort((a, b) => sign * String(a[column]).localeCompare(String(b[column])));
      return api;
    },
    limit: (count: number, options?: { referencedTable?: string }) => {
      if (!options?.referencedTable) rows = rows.slice(0, count);
      return api;
    },
    range: (from: number, to: number) => {
      rows = rows.slice(from, to + 1);
      return api;
    },
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: head ? null : rows, count: rows.length, error: null }).then(resolve),
  };
  return api;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => query(table) },
}));

import { loadRegionOrders, loadRegionOverview } from "@/lib/region-overview.server";

const silvan = { isOwner: false, regions: [{ city: "Diyarbakır", district: "Silvan" }] };
const now = new Date().toISOString();

beforeEach(() => {
  orderIdFilters.length = 0;
  const base = { city: "DİYARBAKIR", is_active: true, contact_phone: "05321234567" };
  tables["restaurants"] = [
    { id: "a", name: "Dolu", ...base, district: "SİLVAN", menu_items: [{ id: "m" }] },
    {
      id: "b",
      name: "Boş",
      ...base,
      district: "Silvan",
      menu_items: [],
      contact_phone: "04127110000",
    },
    { id: "c", name: "Gizli", ...base, district: "Silvan", is_active: false, menu_items: [] },
    { id: "x", name: "Başka ilçe", ...base, district: "Bismil", menu_items: [] },
  ];
  tables["business_applications"] = [
    { id: "1", city: "Diyarbakır", district: "Silvan", status: "pending" },
    { id: "2", city: "Diyarbakır", district: "Silvan", status: "approved" },
    { id: "3", city: "Diyarbakır", district: "Bismil", status: "pending" },
  ];
  tables["orders"] = [
    { id: "o1", restaurant_id: "a", status: "pending", created_at: now },
    { id: "o2", restaurant_id: "a", status: "delivered", created_at: "2026-01-01T00:00:00Z" },
    { id: "o3", restaurant_id: "x", status: "pending", created_at: now },
  ];
});

describe("bölge yöneticisinin özeti", () => {
  it("bütün sayılar yalnız yetkili bölgeden", async () => {
    const result = await loadRegionOverview(silvan);
    expect(result.businesses).toEqual({
      active: 2,
      hidden: 1,
      emptyCatalog: [{ id: "b", name: "Boş" }],
      withoutMobile: [{ id: "b", name: "Boş" }],
    });
    expect(result.queue.applications).toBe(1);
    expect(result.orders).toEqual({ open: 1, today: 1 });
    expect(orderIdFilters.flat()).not.toContain("x");
  });

  it("bölgesinde işletme yoksa sipariş sorgusu hiç yapılmaz", async () => {
    const result = await loadRegionOverview({
      isOwner: false,
      regions: [{ city: "Batman", district: "Kozluk" }],
    });
    expect(result.businesses.active).toBe(0);
    expect(result.orders).toEqual({ open: 0, today: 0 });
    expect(orderIdFilters).toEqual([]);
  });

  it("siparişler yalnız verilen işletmelerden, en yenisi önce", async () => {
    // Başka bölgenin 60 yeni siparişi, yöneticinin eski siparişini listeden düşürmemeli.
    for (let i = 0; i < 60; i += 1) {
      tables["orders"]!.push({
        id: `n${i}`,
        restaurant_id: "x",
        status: "pending",
        created_at: now,
      });
    }
    const rows = (await loadRegionOrders(["a", "b"], "*")) as unknown as Array<{ id: string }>;
    expect(rows.map((row) => row.id)).toEqual(["o1", "o2"]);
  });
});
