import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), row: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
import { assertMenuRowInScope, accessAllowsRegion, type PanelAccess } from "@/lib/founder.server";

const access: PanelAccess = { isOwner: false, regions: [{ city: "Diyarbakır", district: "Silvan" }] };
describe("regional menu ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const builder = { select: () => builder, eq: () => builder, maybeSingle: mocks.row };
    mocks.from.mockReturnValue(builder);
  });
  it.each(["menu_items", "menu_categories"] as const)("checks the existing %s row, not the submitted restaurant", async (table) => {
    mocks.row.mockResolvedValueOnce({ data: { restaurant_id: "outside-restaurant" }, error: null });
    mocks.row.mockResolvedValueOnce({ data: { city: "Diyarbakır", district: "Bismil" }, error: null });
    await expect(assertMenuRowInScope(access, table, "target-row")).rejects.toThrow("Forbidden");
    expect(mocks.from).toHaveBeenCalledWith(table);
    expect(mocks.from).toHaveBeenCalledWith("restaurants");
  });
  it("allows the manager's own region", async () => {
    mocks.row.mockResolvedValueOnce({ data: { restaurant_id: "inside-restaurant" }, error: null });
    mocks.row.mockResolvedValueOnce({ data: { city: "Diyarbakır", district: "Silvan" }, error: null });
    await expect(assertMenuRowInScope(access, "menu_items", "own-row")).resolves.toBeUndefined();
  });
  it("does not give permission merely because another region uses the same business name", () => {
    expect(accessAllowsRegion(access, "Diyarbakır", "Bismil")).toBe(false);
    expect(accessAllowsRegion(access, "Diyarbakır", "Silvan")).toBe(true);
  });
});