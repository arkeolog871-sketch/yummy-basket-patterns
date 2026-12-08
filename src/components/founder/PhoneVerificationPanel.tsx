import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import {
  getPhoneVerificationSettings,
  manuallyVerifyBusinessPhone,
  manuallyVerifyPhone,
  removeManualVerifiedPhone,
  setPhoneVerificationRequired,
} from "@/lib/phone-verification.functions";
import { toPublicErrorMessage } from "@/lib/public-error";

const SETTINGS_KEY = ["phone-verification-settings"];

function templateStatusText(status: string | null): string {
  if (status === "NOT_FOUND") return "Meta'da henüz oluşturulmadı";
  if (status === "PENDING") return "Meta inceliyor";
  if (status === "REJECTED") return "reddedildi";
  if (status === "APPROVED") return "onaylı";
  return status ? status.toLowerCase() : "onay bekleniyor";
}

/**
 * Kurucu → Siparişler → WhatsApp: telefon doğrulaması zorunluluğu, Meta'daki
 * doğrulama şablonunun durumu ve WhatsApp'ı olmayan müşteriler için elle
 * doğrulama.
 */
export function PhoneVerificationPanel() {
  const queryClient = useQueryClient();
  const fetchSettings = useServerFn(getPhoneVerificationSettings);
  const setRequired = useServerFn(setPhoneVerificationRequired);
  const verifyManually = useServerFn(manuallyVerifyPhone);
  const removeManual = useServerFn(removeManualVerifiedPhone);
  const [phone, setPhone] = useState("");
  const settings = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => fetchSettings() });
  const refresh = () => queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });

  const toggle = useMutation({
    mutationFn: (required: boolean) => setRequired({ data: { required } }),
    onSuccess: async (_result, required) => {
      toast.success(required ? "Telefon doğrulaması zorunlu." : "Telefon doğrulaması kapatıldı.");
      await refresh();
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });
  const manual = useMutation({
    mutationFn: () => verifyManually({ data: { phone } }),
    onSuccess: async () => {
      toast.success("Numara doğrulanmış sayıldı.");
      setPhone("");
      await refresh();
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeManual({ data: { id } }),
    onSuccess: refresh,
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });

  const data = settings.data;
  const approved = data?.templateStatus === "APPROVED";
  const required = Boolean(data?.required);

  return (
    <details
      className="rounded-2xl border border-border bg-card"
      open={!required}
      data-testid="phone-verification-panel"
    >
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
        Telefon doğrulaması{" "}
        <span className="font-normal text-muted-foreground">
          {required ? "· zorunlu" : "· kapalı"}
        </span>
      </summary>
      <div className="space-y-4 border-t border-border px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <span className="text-sm">
            <span className="font-medium">WhatsApp ile telefon doğrulaması zorunlu</span>
            <span className="block text-xs leading-5 text-muted-foreground">
              Açıkken müşteri ilk siparişinde, işletme başvurusunda ve işletmeler panele girerken
              telefonunu WhatsApp'a gelen kodla bir kez doğrular.
            </span>
          </span>
          <Switch
            data-testid="phone-verification-switch"
            checked={required}
            disabled={!data || toggle.isPending || (!required && !approved)}
            onCheckedChange={(checked) => toggle.mutate(checked)}
          />
        </div>
        {!approved ? (
          <p className="rounded-xl bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
            Doğrulama şablonu (<span className="font-mono">telefon_dogrulama</span>) Meta'da
            onaylanmadan zorunluluk açılamaz; aksi halde kimse sipariş veremez. Şablon durumu:{" "}
            <span className="font-medium text-foreground">
              {templateStatusText(data?.templateStatus ?? null)}
            </span>
          </p>
        ) : null}
        {data ? (
          <p className="text-xs text-muted-foreground">
            Telefonu doğrulanmış işletme: {data.businesses.verified} / {data.businesses.total}
          </p>
        ) : null}

        <div className="space-y-2">
          <p className="text-sm font-medium">Elle doğrula</p>
          <p className="text-xs leading-5 text-muted-foreground">
            WhatsApp'ı olmayan ya da kodu alamayan müşteriyle telefonda konuşup numarasını teyit
            ettiyseniz buraya yazın; bu numarayla sipariş verilebilir.
          </p>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!manual.isPending) manual.mutate();
            }}
          >
            <Input
              inputMode="tel"
              placeholder="05xx xxx xx xx"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-label="Elle doğrulanacak telefon"
            />
            <Button type="submit" disabled={manual.isPending || !normalizePhone(phone)}>
              Doğrula
            </Button>
          </form>
          {data && data.manualPhones.length > 0 ? (
            <ul className="divide-y divide-border/60 rounded-xl border border-border">
              {data.manualPhones.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-sm">
                    {row.phone}
                    <span className="block text-[11px] text-muted-foreground">
                      {formatDateTime(row.createdAt)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="text-xs text-destructive underline underline-offset-4"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(row.id)}
                  >
                    Kaldır
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </details>
  );
}

/** İşletme formunda: telefonun doğrulanma durumu ve elle doğrulama. */
export function BusinessPhoneVerificationRow({
  restaurantId,
  contactPhone,
  verifiedNumber,
  onChanged,
}: {
  restaurantId: string;
  contactPhone: string;
  verifiedNumber: string | null;
  onChanged: () => void;
}) {
  const verify = useServerFn(manuallyVerifyBusinessPhone);
  const normalized = normalizePhone(contactPhone);
  const verified = Boolean(verifiedNumber && normalized && verifiedNumber === normalized);
  const mobile = Boolean(normalized && /^905\d{9}$/.test(normalized));
  const mutation = useMutation({
    mutationFn: () => verify({ data: { restaurantId } }),
    onSuccess: () => {
      toast.success("İşletme telefonu doğrulanmış sayıldı.");
      onChanged();
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-2xl border border-border p-3"
      data-testid="business-phone-verification"
    >
      <span className="text-sm">
        <span className="font-medium">Telefon doğrulaması</span>
        <span className="block text-xs text-muted-foreground">
          {verified
            ? "Doğrulandı: işletme panele girerken kod istenmez."
            : mobile
              ? "Doğrulanmadı: zorunluluk açıksa işletme panele girerken WhatsApp koduyla doğrular."
              : "Kayıtlı numara cep telefonu değil; işletme panelde cep numarası girip doğrulamalı."}
        </span>
      </span>
      {!verified && mobile ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          Doğrulanmış say
        </Button>
      ) : null}
    </div>
  );
}
