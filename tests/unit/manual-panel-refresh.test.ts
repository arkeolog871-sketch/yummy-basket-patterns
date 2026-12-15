import { readFileSync } from "node:fs";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { refreshActivePanelQueries } from "@/lib/manual-panel-refresh";

const read = (path: string) => readFileSync(path, "utf8");

describe("yetkili panellerde elle yenileme", () => {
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

  it("sayfa yöneticisi ve işletme panellerinde ortak yenileme düğmesi bulunur", () => {
    for (const path of ["src/routes/kurucu.tsx", "src/routes/vendor.dashboard.tsx"]) {
      const source = read(path);
      expect(source).toContain("<ManualRefreshButton onRefresh={refreshPanel} />");
      expect(source).toContain("await refreshActivePanelQueries(queryClient)");
    }
  });

  it("panel verileri zamanlayıcıyla veya ayrı canlı sipariş bağlantısıyla tazelenmez", () => {
    const staffModules = [
      "src/routes/kurucu.tsx",
      "src/routes/vendor.dashboard.tsx",
      "src/components/founder/TodayPanel.tsx",
      "src/components/founder/OverviewPanel.tsx",
      "src/components/founder/BusinessGapsBar.tsx",
      "src/components/founder/WhatsAppInboxPanel.tsx",
    ];
    for (const path of staffModules) {
      expect(read(path), path).not.toContain("refetchInterval");
    }
    expect(read("src/routes/vendor.dashboard.tsx")).not.toContain("vendor-new-order");
  });

  it("genel canlı bağlantı panel anahtarlarını tazelemez, ziyaretçi akışını korur", () => {
    const realtime = read("src/hooks/useAppRealtime.tsx");
    for (const staffKey of ["vendor-dashboard", "admin-data", "admin-users"]) {
      expect(realtime).not.toContain(`["${staffKey}"]`);
    }
    expect(realtime).toContain('["home-businesses"]');
    expect(realtime).toContain('["restaurants"]');
    expect(realtime).toContain('["orders"]');
  });
});
