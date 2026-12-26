import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCustomerHistory } from "@/lib/customer-history.server";
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
function query(rows: unknown[], error: unknown = null) {
  const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn() };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  chain.range.mockResolvedValue({ data: rows, error });
  return chain;
}
describe("Kişiye özel sepet geçmişi", () => {
  beforeEach(() => vi.clearAllMocks());
  it("arama ve siparişlerin ikisini de doğrulanmış hesapla sınırlar", async () => {
    const contacts = query([]);
    const orders = query([]);
    mocks.from.mockReturnValueOnce(contacts).mockReturnValueOnce(orders);
    await readCustomerHistory("verified-caller", 0);
    expect(contacts.eq).toHaveBeenCalledExactlyOnceWith("user_id", "verified-caller");
    expect(orders.eq).toHaveBeenCalledExactlyOnceWith("user_id", "verified-caller");
  });
  it("eski kayıtları her iki kaynaktan sayfa sayfa okur", async () => {
    const contacts = query(Array.from({ length: 20 }, () => ({})));
    const orders = query([]);
    mocks.from.mockReturnValueOnce(contacts).mockReturnValueOnce(orders);
    expect((await readCustomerHistory("verified-caller", 2)).hasMore).toBe(true);
    expect(contacts.range).toHaveBeenCalledExactlyOnceWith(40, 59);
    expect(orders.range).toHaveBeenCalledExactlyOnceWith(40, 59);
  });
  it("başarısız sorguyu boş geçmiş gibi göstermez", async () => {
    mocks.from
      .mockReturnValueOnce(query([], { message: "private detail" }))
      .mockReturnValueOnce(query([]));
    await expect(readCustomerHistory("verified-caller", 0)).rejects.toThrow(
      "Geçmiş işlemler alınamadı.",
    );
  });
});
