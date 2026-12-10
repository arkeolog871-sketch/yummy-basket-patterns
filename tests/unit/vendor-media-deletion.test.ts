import { beforeEach, describe, expect, it, vi } from "vitest";
import { removeRestaurantImage } from "../../src/lib/vendor-media.server";
import { THUMB_WIDTHS, thumbStoragePath } from "../../src/lib/media-thumbs";

/** Orijinal ve ondan türetilen kart kopyaları (aynı doğrulanmış yol). */
const withThumbs = (path: string) => [
  path,
  ...Object.values(THUMB_WIDTHS).map((width) => thumbStoragePath(path, width)),
];

const { remove, from } = vi.hoisted(() => {
  const remove = vi.fn().mockResolvedValue({ data: [], error: null });
  return { remove, from: vi.fn(() => ({ remove })) };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { from } },
}));

const ownRestaurant = "2db785e4-45c7-4457-b917-ee31ee6facc2";
const otherRestaurant = "3a6d5667-1d15-48cd-8f23-1af0bfb7f345";
const file = "001f53cc-eec7-4cea-b7d4-96491b943f9f.jpg";

describe("privileged restaurant image deletion", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deletes an image within the server-authorized restaurant folder", async () => {
    const path = `${ownRestaurant}/${file}`;
    await removeRestaurantImage("business-images", ownRestaurant, path);
    expect(from).toHaveBeenCalledWith("business-images");
    expect(remove).toHaveBeenCalledExactlyOnceWith(withThumbs(path));
  });

  it("never deletes another restaurant's image referenced by an owned gallery row", async () => {
    await removeRestaurantImage("business-images", ownRestaurant, `${otherRestaurant}/${file}`);
    expect(from).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([
    `${ownRestaurant}/../${otherRestaurant}/${file}`,
    `${ownRestaurant}/%2e%2e%2f${otherRestaurant}%2f${file}`,
    `${ownRestaurant}//${file}`,
    `${ownRestaurant}/nested/${file}`,
    `${ownRestaurant}extra/${file}`,
    `/${ownRestaurant}/${file}`,
    `${ownRestaurant}\\${file}`,
    `ads/${file}`,
    "",
    null,
  ])("does not pass unsafe or missing path %s to storage", async (path) => {
    await removeRestaurantImage("business-images", ownRestaurant, path);
    expect(remove).not.toHaveBeenCalled();
  });

  it("applies the same ownership boundary to product images", async () => {
    await removeRestaurantImage("product-images", ownRestaurant, `${otherRestaurant}/${file}`);
    expect(remove).not.toHaveBeenCalled();
    await removeRestaurantImage("product-images", ownRestaurant, `${ownRestaurant}/${file}`);
    expect(from).toHaveBeenCalledExactlyOnceWith("product-images");
    expect(remove).toHaveBeenCalledExactlyOnceWith(withThumbs(`${ownRestaurant}/${file}`));
  });
});
