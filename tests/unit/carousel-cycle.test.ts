import { describe, expect, it, vi } from "vitest";
import { advanceCarousel } from "@/lib/carousel-cycle";

describe("sponsorlu alanın kesintisiz döngüsü", () => {
  it("ileride kart varsa sıradaki karta geçer", () => {
    const api = { canScrollNext: () => true, scrollNext: vi.fn(), scrollTo: vi.fn() };
    advanceCarousel(api);
    expect(api.scrollNext).toHaveBeenCalledOnce();
    expect(api.scrollTo).not.toHaveBeenCalled();
  });

  it("yerleşim döngüyü kapatsa da son karttan ilk karta döner ve tekrar devam eder", () => {
    let index = 0;
    const api = {
      canScrollNext: () => index < 1,
      scrollNext: () => { index += 1; },
      scrollTo: (next: number) => { index = next; },
    };
    const visited: number[] = [];
    for (let step = 0; step < 6; step += 1) {
      advanceCarousel(api);
      visited.push(index);
    }
    expect(visited).toEqual([1, 0, 1, 0, 1, 0]);
  });
});