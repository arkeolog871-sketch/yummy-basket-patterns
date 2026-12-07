import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { toPublicErrorMessage } from "@/lib/public-error";
import { getVendorWhatsAppSettings, setVendorWhatsAppAlerts } from "@/lib/vendor.functions";

/**
 * İşletme panelinde "WhatsApp'tan sipariş bildirimi" ayarı. Telefon bildirimi
 * ulaşmayan işletmeler için yedek kanal: yeni siparişte kayıtlı numaraya
 * Silvan Cebimde hesabından mesaj gelir.
 */
export function VendorWhatsAppAlerts() {
  const queryClient = useQueryClient();
  const fetchSettings = useServerFn(getVendorWhatsAppSettings);
  const saveSettings = useServerFn(setVendorWhatsAppAlerts);
  const settings = useQuery({
    queryKey: ["vendor-whatsapp-settings"],
    queryFn: () => fetchSettings(),
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => saveSettings({ data: { enabled } }),
    onSuccess: (_result, enabled) => {
      void queryClient.invalidateQueries({ queryKey: ["vendor-whatsapp-settings"] });
      toast.success(
        enabled ? "WhatsApp sipariş bildirimi açıldı." : "WhatsApp sipariş bildirimi kapatıldı.",
      );
    },
    onError: (error: Error) => toast.error(toPublicErrorMessage(error)),
  });

  const enabled = settings.data?.enabled ?? false;
  const phoneLabel = settings.data?.phoneLabel ?? null;

  return (
    <section
      className="rounded-3xl border border-border bg-card p-5 shadow-card"
      data-testid="vendor-whatsapp-alerts"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
          <MessageCircle className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">WhatsApp'tan sipariş bildirimi</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Yeni sipariş geldiğinde{" "}
            {phoneLabel ? <strong className="text-foreground">{phoneLabel}</strong> : "numaranıza"}{" "}
            Silvan Cebimde (0850 885 43 98) hesabından WhatsApp mesajı gelir. Telefon bildirimi
            gelmese de siparişi kaçırmazsınız.
          </p>
          {settings.isSuccess && !phoneLabel ? (
            <p className="mt-2 text-xs text-destructive">
              Kayıtlı telefon numaranız yok; açmak için önce numara eklenmeli.
            </p>
          ) : null}
        </div>
        <Switch
          checked={enabled}
          disabled={settings.isLoading || toggle.isPending || (!enabled && !phoneLabel)}
          onCheckedChange={(next) => toggle.mutate(next)}
          aria-label="WhatsApp'tan sipariş bildirimi"
        />
      </div>
    </section>
  );
}
