import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUSINESS_LIST,
  businessFilterOptions,
  filterBusinesses,
  isFullShowcaseOrder,
  sortBusinesses,
  statusCounts,
  type ListedBusiness,
} from "@/lib/founder-business-list";

const make = (id: string, patch: Partial<ListedBusiness>): ListedBusiness => ({
  id,
  name: id,
  slug: id,
  category: "Market",
  sector: "market",
  city: "Diyarbakır",
  district: "Silvan",
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  ...patch,
});

const rows = [
  make("a", { name: "Çınar Market", contact_phone: "0546 111 22 33" }),
  make("b", {
    name: "Ayla Kafe",
    category: "Üye değil · Kafe",
    sector: "kafe",
    district: "YENİŞEHİR",
    created_at: "2026-12-20T00:00:00Z",
  }),
  make("c", {
    name: "Mavi Kafe",
    category: "Kafe",
    sector: "kafe",
    city: "Ankara",
    district: "Yenişehir",
    is_active: false,
    created_at: "2026-10-01T00:00:00Z",
  }),
];
const ids = (list: ListedBusiness[]) => list.map((row) => row.id);
const filter = (patch: Partial<typeof DEFAULT_BUSINESS_LIST>) =>
  ids(filterBusinesses(rows, { ...DEFAULT_BUSINESS_LIST, ...patch }));

describe("yönetici paneli işletme listesi", () => {
  it("aynı adlı ilçeleri ile göre ayırır", () => {
    expect(filter({ district: "diyarbakir|yenisehir" })).toEqual(["b"]);
    expect(filter({ city: "ankara" })).toEqual(["c"]);
  });

  it("kategori ve alt türe göre süzer; rehber kaydı aynı türde toplanır", () => {
    expect(filter({ sector: "kafe" })).toEqual(["b", "c"]);
    expect(filter({ category: "kafe" })).toEqual(["b", "c"]);
    expect(filter({ category: "kafe", status: "rehber" })).toEqual(["b"]);
  });

  it("aramada Türkçe harf farkı, ilçe ve telefon çalışır", () => {
    expect(filter({ search: "cinar" })).toEqual(["a"]);
    expect(filter({ search: "kafe yenisehir ankara" })).toEqual(["c"]);
    expect(filter({ search: "+90 546 111" })).toEqual(["a"]);
    expect(filter({ search: "0546 1112233" })).toEqual(["a"]);
  });

  it("sıralar ve asıl listeyi değiştirmez", () => {
    expect(ids(sortBusinesses(rows, "en-yeni"))).toEqual(["b", "a", "c"]);
    expect(ids(sortBusinesses(rows, "en-eski"))).toEqual(["c", "a", "b"]);
    expect(ids(sortBusinesses(rows, "en-cok-kullanilan", { c: 5, a: 2 }))).toEqual(["c", "a", "b"]);
    expect(ids(sortBusinesses(rows, "ada-gore"))).toEqual(["b", "a", "c"]);
    expect(ids(rows)).toEqual(["a", "b", "c"]);
  });

  it("seçenek sayıları diğer süzgeçlere uyar, seçili değer listede kalır", () => {
    const state = { ...DEFAULT_BUSINESS_LIST, city: "ankara", sector: "market" };
    const options = businessFilterOptions(rows, state, (slug) => slug);
    expect(options.sectors).toEqual([
      { value: "kafe", label: "kafe", count: 1 },
      { value: "market", label: "market", count: 0 },
    ]);
    expect(statusCounts(rows, DEFAULT_BUSINESS_LIST)).toMatchObject({ hepsi: 3, gizli: 1, uye: 2 });
  });

  it("elle taşıma yalnız süzülmemiş vitrin sırasında açık", () => {
    expect(isFullShowcaseOrder(DEFAULT_BUSINESS_LIST)).toBe(true);
    expect(isFullShowcaseOrder({ ...DEFAULT_BUSINESS_LIST, sort: "en-yeni" })).toBe(false);
    expect(isFullShowcaseOrder({ ...DEFAULT_BUSINESS_LIST, city: "ankara" })).toBe(false);
    expect(isFullShowcaseOrder({ ...DEFAULT_BUSINESS_LIST, status: "gizli" })).toBe(false);
  });
});
