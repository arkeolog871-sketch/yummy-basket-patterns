import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Images, Loader2 } from "lucide-react";
import { listMissingThumbnails, saveMediaThumbnail } from "@/lib/media-maintenance.functions";
import { generateThumbnails } from "@/lib/thumbnail-backfill";
import { Button } from "@/components/ui/button";

const QUERY_KEY = ["missing-thumbnails"] as const;
const SESSION_KEY = "silvan.thumbnail-backfill.ran";
/** Kendiliğinden çalışmada bir seferde üretilecek en fazla kopya. */
const AUTO_LIMIT = 60;

/**
 * Kurucu paneli açıldığında, oturum başına bir kez ve sessizce, yeni
 * yüklenmiş kapak/logoların kart kopyalarını üretir (bkz. media-thumbs.ts).
 * Kopyası olmayan görsel kartta orijinal haliyle görünmeye devam eder.
 */
export function useAutoThumbnailBackfill(enabled: boolean) {
  const listFn = useServerFn(listMissingThumbnails);
  const saveFn = useServerFn(saveMediaThumbnail);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    try {
      if (window.sessionStorage.getItem(SESSION_KEY)) return;
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Oturum deposu yoksa yine bir kez çalışır.
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const missing = await listFn();
          if (cancelled || missing.length === 0) return;
          await generateThumbnails(missing, saveFn, { limit: AUTO_LIMIT });
          void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
        } catch {
          // Arka plan işi: hata paneli bozmasın; elle çalıştırma kartı duruyor.
        }
      })();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, listFn, saveFn, queryClient]);
}

/** Görseller sekmesi: eksik kart kopyalarının sayısı ve elle üretme düğmesi. */
export function ThumbnailBackfillCard() {
  const listFn = useServerFn(listMissingThumbnails);
  const saveFn = useServerFn(saveMediaThumbnail);
  const queryClient = useQueryClient();
  const missing = useQuery({ queryKey: QUERY_KEY, queryFn: () => listFn() });
  const [progress, setProgress] = useState<{ done: number; failed: number } | null>(null);
  const items = missing.data ?? [];
  const running = progress !== null;

  async function run() {
    setProgress({ done: 0, failed: 0 });
    let failed = 0;
    const results = await generateThumbnails(items, saveFn, {
      onProgress: (result, done) => {
        if (result.status === "error") failed += 1;
        setProgress({ done, failed });
      },
    });
    setProgress(null);
    const ok = results.filter((result) => result.status === "ok").length;
    if (failed > 0) toast.error(`${ok} kopya üretildi, ${failed} görsel işlenemedi.`);
    else toast.success(`${ok} küçük kopya üretildi.`);
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  }

  return (
    <div className="rounded-3xl border border-border bg-card p-6" data-testid="thumbnail-backfill">
      <div className="flex items-center gap-2">
        <Images className="size-4 text-primary" />
        <h2 className="text-xl">Kartlar için küçük kopyalar</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Ana sayfa ve listelerdeki kartlar işletme kapaklarının ve logolarının küçük kopyasını
        gösterir; sayfa çok daha az veri indirir. Kopyalar siz bu paneli açtığınızda arka planda
        kendiliğinden üretilir. Kopyası henüz olmayan görsel kartta orijinal haliyle görünür.
      </p>
      {missing.isLoading ? (
        <p className="mt-4 text-sm text-muted-foreground">Yükleniyor…</p>
      ) : missing.isError ? (
        <p className="mt-4 text-sm text-destructive">Liste alınamadı.</p>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Bütün kartların küçük kopyası hazır.</p>
      ) : (
        <>
          <p className="mt-4 text-sm">
            <span className="font-semibold">{items.length}</span> görselin küçük kopyası eksik.
          </p>
          <Button className="mt-3 rounded-full" disabled={running} onClick={() => void run()}>
            {running ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Üretiliyor… ({progress.done}/
                {items.length})
              </>
            ) : (
              "Şimdi üret"
            )}
          </Button>
        </>
      )}
    </div>
  );
}
