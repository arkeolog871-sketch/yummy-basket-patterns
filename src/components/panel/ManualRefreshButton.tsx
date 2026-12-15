import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toPublicErrorMessage } from "@/lib/public-error";
import { cn } from "@/lib/utils";

type ManualRefreshButtonProps = {
  onRefresh: () => Promise<unknown>;
  className?: string;
};

/** Yetkili panellerde görünür verileri yalnız kullanıcının dokunuşuyla tazeler. */
export function ManualRefreshButton({ onRefresh, className }: ManualRefreshButtonProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
      toast.success("Panel güncellendi.");
    } catch (error) {
      toast.error(toPublicErrorMessage(error, "Panel yenilenemedi. Tekrar deneyin."));
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("shrink-0 rounded-full", className)}
      aria-label="Panel verilerini yenile"
      aria-busy={isRefreshing}
      disabled={isRefreshing}
      onClick={() => void handleRefresh()}
    >
      <RefreshCw className={cn("size-4", isRefreshing && "animate-spin")} />
      {isRefreshing ? "Yenileniyor…" : "Yenile"}
    </Button>
  );
}
