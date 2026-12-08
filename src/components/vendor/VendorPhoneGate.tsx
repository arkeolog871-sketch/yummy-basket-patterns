import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { WhatsAppPhoneVerification } from "@/components/phone/WhatsAppPhoneVerification";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getVendorPhoneGate,
  setVendorPhoneForVerification,
} from "@/lib/phone-verification.functions";
import { toPublicErrorMessage } from "@/lib/public-error";

/**
 * Kurucu telefon doğrulamasını zorunlu yaptıysa işletme paneli, işletmenin
 * iletişim telefonu WhatsApp koduyla bir kez doğrulanana kadar bu ekranı
 * gösterir. Sunucu da aynı kuralı uygular (assertVendor).
 */
export function VendorPhoneGate({
  children,
  switcher,
}: {
  children: ReactNode;
  /** Birden fazla işletmesi olan hesap için işletme seçici. */
  switcher?: (restaurantName: string) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const fetchGate = useServerFn(getVendorPhoneGate);
  const gate = useQuery({ queryKey: ["vendor-phone-gate"], queryFn: () => fetchGate() });
  const [editing, setEditing] = useState(false);

  if (gate.isLoading) {
    return <div className="px-4 py-24 text-center text-sm text-muted-foreground">Yükleniyor…</div>;
  }
  // Durum okunamazsa panel açılır; sunucu kuralı yine geçerli.
  if (!gate.data || !gate.data.required || gate.data.verified) return <>{children}</>;

  const { contactPhone, mobile, restaurantName } = gate.data;
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["vendor-phone-gate"] });
    await queryClient.invalidateQueries({ queryKey: ["vendor-dashboard"] });
  };

  return (
    <div className="mx-auto w-full max-w-md px-4 py-16">
      {switcher ? <div className="mb-4">{switcher(restaurantName)}</div> : null}
      <h1 className="text-3xl">İşletme telefonunu doğrulayın</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Sipariş bildirimleri ve müşteri iletişimi için işletme telefonunun size ait olduğunu bir kez
        doğrulamanız gerekiyor. Doğrulama kodu WhatsApp'tan gelir.
      </p>
      <div className="mt-6 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-6">
        {mobile && contactPhone && !editing ? (
          <>
            <WhatsAppPhoneVerification
              phone={contactPhone}
              purpose="vendor"
              idPrefix="vendor-phone"
              onVerified={async () => {
                toast.success("İşletme telefonu doğrulandı.");
                await refresh();
              }}
            />
            <button
              type="button"
              className="mt-4 w-full text-center text-xs text-muted-foreground underline underline-offset-4"
              onClick={() => setEditing(true)}
            >
              Numara yanlış veya WhatsApp kullanmıyor mu? Değiştirin
            </button>
          </>
        ) : (
          <ChangePhoneForm
            current={contactPhone}
            notMobile={!mobile}
            onCancel={mobile ? () => setEditing(false) : undefined}
            onSaved={async () => {
              setEditing(false);
              await refresh();
            }}
          />
        )}
      </div>
    </div>
  );
}

function ChangePhoneForm({
  current,
  notMobile,
  onCancel,
  onSaved,
}: {
  current: string | null;
  notMobile: boolean;
  onCancel?: (() => void) | undefined;
  onSaved: () => void | Promise<void>;
}) {
  const save = useServerFn(setVendorPhoneForVerification);
  const [phone, setPhone] = useState("");
  const mutation = useMutation({
    mutationFn: () => save({ data: { phone } }),
    onSuccess: async () => {
      toast.success("İşletme telefonu güncellendi. Şimdi doğrulayın.");
      await onSaved();
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate();
      }}
    >
      {notMobile ? (
        <p className="text-sm text-muted-foreground">
          Kayıtlı numara{current ? ` (${current})` : ""} bir cep telefonu değil. WhatsApp kullanan
          bir cep numarası girin; işletme sayfanızdaki telefon da bu numara olur.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Yeni numara işletme sayfanızdaki telefonun yerine geçer.
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="vendor-new-phone">Cep telefonu</Label>
        <Input
          id="vendor-new-phone"
          inputMode="tel"
          autoComplete="tel"
          placeholder="05xx xxx xx xx"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </div>
      <Button type="submit" className="w-full rounded-full" disabled={mutation.isPending || !phone}>
        {mutation.isPending ? "Kaydediliyor…" : "Numarayı kaydet"}
      </Button>
      {onCancel ? (
        <button
          type="button"
          className="w-full text-center text-xs text-muted-foreground underline underline-offset-4"
          onClick={onCancel}
        >
          Vazgeç
        </button>
      ) : null}
    </form>
  );
}
