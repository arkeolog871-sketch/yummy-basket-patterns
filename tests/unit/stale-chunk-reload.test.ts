import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

function stubWindow() {
  const store = new Map<string, string>();
  const reload = vi.fn();
  vi.stubGlobal("window", {
    location: { reload },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  return { reload };
}

describe("yeni sürümden sonra eski dosya: sayfa bir kez yenilenir", () => {
  it("eski dosya hatalarını tanır (React #520 sebebi dahil)", async () => {
    const { isStaleChunkError } = await import("@/lib/stale-chunk-reload");
    const react520 = Object.assign(new Error("Minified React error #520"), {
      cause: new TypeError("Importing a module script failed."),
    });
    expect(isStaleChunkError(react520)).toBe(true);
    expect(
      isStaleChunkError(
        new TypeError("Failed to fetch dynamically imported module: https://x/a.js"),
      ),
    ).toBe(true);
    expect(isStaleChunkError("error loading dynamically imported module")).toBe(true);
    expect(isStaleChunkError(new Error("Minified React error #418"))).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
  });

  it("bir kez yeniler; 30 sn içinde tekrar yenilemez (döngü yok)", async () => {
    const { reload } = stubWindow();
    const { reloadForStaleChunk } = await import("@/lib/stale-chunk-reload");
    expect(reloadForStaleChunk(1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.resetModules();
    // Yenilenen yeni sayfada aynı hata hemen tekrar olursa yenilenmez, kaydedilir.
    const fresh = await import("@/lib/stale-chunk-reload");
    expect(fresh.reloadForStaleChunk(1_010_000)).toBe(false);
    expect(fresh.reloadForStaleChunk(1_040_001)).toBe(true);
  });

  it("kök, hata ekranı, hata sınırı ve hata kaydı bağlı", () => {
    const root = read("src/routes/__root.tsx");
    expect(root).toContain("useEffect(() => installStaleChunkReload(), []);");
    expect(root).toContain("if (staleChunk && reloadForStaleChunk()) return;");
    expect(read("src/components/system/AppErrorBoundary.tsx")).toContain(
      "if (isStaleChunkError(error) && reloadForStaleChunk()) return;",
    );
    expect(read("src/components/system/ErrorCollector.tsx")).toContain(
      "if (isStaleChunkError(text) && reloadForStaleChunk()) return;",
    );
  });
});
