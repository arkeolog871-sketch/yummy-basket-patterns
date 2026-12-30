import { readFileSync } from "node:fs";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { refreshActivePanelQueries } from "@/lib/manual-panel-refresh";

const read = (path: string) => readFileSync(path, "utf8");

describe("yetkili panellerde elle ve otomatik yenileme", () => {
  it("dokunuş açık bölümün verilerini yeniler, kapalı bölüm için istek atmaz", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let activeReads = 0;
    let inactiveReads = 0;
    const observer = new QueryObserver(client, {
      queryKey: ["admin-data"],
      queryFn: () => {
        activeReads += 1;
        return Promise.resolve({ ok: true });
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await observer.refetch();
    await client.prefetchQuery({
      queryKey: ["audit-logs", "all"],
      queryFn: () => {
        inactiveReads += 1;
        return Promise.resolve([]);
      },
    });

    await refreshActivePanelQueries(client);

    expect(activeReads).toBe(2);
    expect(inactiveReads).toBe(1);
    unsubscribe();
    client.clear();
  });

  it("yenileme çevredeki ayar sorgularını beklemez", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let reads = 0;
    const observer = new QueryObserver(client, {
      queryKey: ["site-settings"],
      queryFn: () => {
        reads += 1;
        return Promise.resolve({});
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    await observer.refetch();
    await refreshActivePanelQueries(client);
    expect(reads).toBe(1);
    unsubscribe();
    client.clear();
  });

  it("her panel bölümü yalnız kendi verisini ister", () => {
    const source = read("src/routes/kurucu.tsx");
    expect(source).toContain(
      'enabled: ["isletmeler", "kullanicilar", "sektorler"].includes(view.tab ?? "")',
    );
    expect(source).toContain('enabled: view.tab === "siparisler"');
    expect(source).toContain(
      'enabled: isOwner && (view.tab === "kullanicilar" || view.tab === "yetkiler")',
    );
  });

  it("sayfa yöneticisi ve işletme panellerinde ortak yenileme düğmesi bulunur", () => {
    for (const path of ["src/routes/kurucu.tsx", "src/routes/vendor.dashboard.tsx"]) {
      const source = read(path);
      expect(source).toContain("<ManualRefreshButton onRefresh={refreshPanel} />");
      expect(source).toContain("await refreshActivePanelQueries(queryClient)");
    }
  });

  it("panel verileri elle yenilemenin yanında zamanlayıcıyla da tazelenir", () => {
    const expectedIntervals = {
      "src/routes/kurucu.tsx": ["60000"],
      "src/routes/vendor.dashboard.tsx": ["15000"],
      "src/components/founder/TodayPanel.tsx": ["60000"],
      "src/components/founder/OverviewPanel.tsx": ["60000"],
      "src/components/founder/BusinessGapsBar.tsx": ["60000"],
      "src/components/founder/WhatsAppInboxPanel.tsx": ["60_000", "10_000", "15_000"],
    };
    for (const [path, intervals] of Object.entries(expectedIntervals)) {
      const source = read(path);
      for (const interval of intervals) {
        expect(source, path).toContain(`refetchInterval: ${interval}`);
      }
    }
    const vendor = read("src/routes/vendor.dashboard.tsx");
    expect(vendor).toContain("vendor-new-order");
    expect(vendor).toContain("filter: `restaurant_id=eq.${restaurantId}`");
  });

  it("genel canlı bağlantı panel anahtarlarını ve ziyaretçi akışını tazeler", () => {
    const realtime = read("src/hooks/useAppRealtime.tsx");
    for (const staffKey of ["vendor-dashboard", "admin-data", "admin-users"]) {
      expect(realtime).toContain(`["${staffKey}"]`);
    }
    expect(realtime).toContain('["home-businesses"]');
    expect(realtime).toContain('["restaurants"]');
    expect(realtime).toContain('["orders"]');
  });
});
