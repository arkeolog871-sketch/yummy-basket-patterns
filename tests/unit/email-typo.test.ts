import { describe, expect, it } from "vitest";
import { suggestEmailCorrection } from "@/lib/email-typo";

describe("suggestEmailCorrection", () => {
  it("yaygın yazım hatalarını düzeltir", () => {
    expect(suggestEmailCorrection("ali@gmai.com")).toBe("ali@gmail.com");
    expect(suggestEmailCorrection("ali@gmial.com")).toBe("ali@gmail.com");
    expect(suggestEmailCorrection("ali@gmail.con")).toBe("ali@gmail.com");
    expect(suggestEmailCorrection(" Ali@Hotmial.com ")).toBe("ali@hotmail.com");
    expect(suggestEmailCorrection("ali@iclod.com")).toBe("ali@icloud.com");
    expect(suggestEmailCorrection("ali@outlook.com.t")).toBe("ali@outlook.com.tr");
  });

  it("doğru veya tanınmayan adreslerde öneri yapmaz", () => {
    expect(suggestEmailCorrection("ali@gmail.com")).toBeNull();
    expect(suggestEmailCorrection("ali@hotmail.com.tr")).toBeNull();
    expect(suggestEmailCorrection("ali@privaterelay.appleid.com")).toBeNull();
    expect(suggestEmailCorrection("ali@firma.com.tr")).toBeNull();
    expect(suggestEmailCorrection("ali@mynet.com")).toBeNull();
    expect(suggestEmailCorrection("ali@")).toBeNull();
    expect(suggestEmailCorrection("ali")).toBeNull();
  });
});
