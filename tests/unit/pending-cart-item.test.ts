import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PENDING_CART_ITEM_TTL_MS,
  rememberPendingCartItem,
  takePendingCartItem,
} from "@/lib/pending-cart-item";

describe("girişten önce seçilen ürün", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    });
  });

  it("ürün ve beden girişten sonra yalnız bir kez geri verilir", () => {
    const item = { slug: "butik", menuItemId: "elbise", size: "M" };
    rememberPendingCartItem(item);
    expect(takePendingCartItem("butik")).toEqual(item);
    expect(takePendingCartItem("butik")).toBeNull();
  });

  it("başka işletmenin sayfasında eklenmez, kendi sayfasını bekler", () => {
    rememberPendingCartItem({ slug: "butik", menuItemId: "elbise", size: null });
    expect(takePendingCartItem("firin")).toBeNull();
    expect(takePendingCartItem("butik")?.menuItemId).toBe("elbise");
  });

  it("yarım bırakılan eski seçim eklenmez", () => {
    rememberPendingCartItem({ slug: "butik", menuItemId: "elbise", size: null }, 1_000);
    expect(takePendingCartItem("butik", 1_001 + PENDING_CART_ITEM_TTL_MS)).toBeNull();
  });
});
