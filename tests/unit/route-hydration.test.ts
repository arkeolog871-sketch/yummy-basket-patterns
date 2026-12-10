import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  markRouteTreeHydrated,
  resetRouteTreeHydratedForTests,
  whenRouteTreeHydrated,
} from "@/lib/route-hydration";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("saklanan veriler sayfa bağlanmadan önbelleğe yazılmaz (React #418)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetRouteTreeHydratedForTests();
  });
  afterEach(() => vi.useRealTimers());

  it("sayfa bağlanana kadar bekler, bağlanınca bir kez çalışır", () => {
    const callback = vi.fn();
    whenRouteTreeHydrated(callback);
    expect(callback).not.toHaveBeenCalled();
    markRouteTreeHydrated();
    markRouteTreeHydrated();
    vi.runAllTimers();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("sayfa zaten bağlandıysa hemen çalışır", () => {
    markRouteTreeHydrated();
    const callback = vi.fn();
    whenRouteTreeHydrated(callback);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("işaret gelmezse süre dolunca yine çalışır; iptal edilirse çalışmaz", () => {
    const late = vi.fn();
    const cancelled = vi.fn();
    whenRouteTreeHydrated(late, 1000);
    whenRouteTreeHydrated(cancelled, 1000)();
    vi.advanceTimersByTime(999);
    expect(late).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(late).toHaveBeenCalledTimes(1);
    markRouteTreeHydrated();
    expect(late).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it("kök düzen önbelleği yalnız sayfa bağlandıktan sonra doldurur", () => {
    const root = read("src/routes/__root.tsx");
    expect(root).toContain("whenRouteTreeHydrated(() => {");
    expect(root).not.toMatch(/useLayoutEffect\(\(\) => installQueryPersistence/);
    expect(read("src/router.tsx")).toContain("<RouteHydratedMarker />");
  });
});
