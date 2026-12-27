import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toPublicErrorMessage } from "@/lib/public-error";
import {
  SELLER_TYPES,
  SELLER_TYPE_KEYS,
  isSellerType,
  sellerIdentityInput,
  type SellerIdentityFormState,
  type SellerIdentityInput,
} from "@/lib/seller-identity";
import {
  getBusinessSellerIdentity,
  getVendorSellerIdentity,
  saveBusinessSellerIdentity,
  saveVendorSellerIdentity,
} from "@/lib/seller-identity.functions";

type Row = {
  legal_entity_type: string | null;
  legal_name: string | null;
  tax_office: string | null;
  tax_no: string | null;
  mersis_no: string | null;
};

function toForm(row: Row): SellerIdentityFormState {
  return {
    legal_entity_type: isSellerType(row.legal_entity_type) ? row.legal_entity_type : "",
    legal_name: row.legal_name ?? "",
    tax_office: row.tax_office ?? "",
    tax_no: row.tax_no ?? "",
    mersis_no: row.mersis_no ?? "",
  };
}

/**
 * Resmî satıcı bilgileri (isteğe bağlı). İşletme panelinde işletmenin
 * kendisi, kurucu panelinde kurucu/bölge yöneticisi doldurur. Ödeme
 * sayfasındaki satıcı kutusunda müşteriye gösterilir.
 */
export function SellerIdentityCard({
  restaurantId,
  variant,
}: {
  /** Kurucu panelinde düzenlenen işletme; işletme panelinde verilmez. */
  restaurantId?: string;
  variant: "vendor" | "founder";
}) {
  const queryClient = useQueryClient();
  const fetchVendor = useServerFn(getVendorSellerIdentity);
  const fetchBusiness = useServerFn(getBusinessSellerIdentity);
  const saveVendor = useServerFn(saveVendorSellerIdentity);
  const saveBusiness = useServerFn(saveBusinessSellerIdentity);
  const queryKey = ["seller-identity", variant, restaurantId ?? "self"];
  const identity = useQuery({
    queryKey,
    queryFn: () =>
      variant === "founder" && restaurantId
        ? fetchBusiness({ data: { restaurantId } })
        : fetchVendor(),
  });
  const [form, setForm] = useState<SellerIdentityFormState | null>(null);
  useEffect(() => {
    if (identity.data) setForm(toForm(identity.data));
  }, [identity.data]);

  const mutation = useMutation({
    mutationFn: (input: SellerIdentityInput) =>
      variant === "founder" && restaurantId
        ? saveBusiness({ data: { restaurantId, identity: input } })
        : saveVendor({ data: input }),
    onSuccess: async () => {
      toast.success("Resmî bilgiler kaydedildi");
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => toast.error(toPublicErrorMessage(error)),
  });

  if (!form) {
    return identity.isError ? (
      <p className="text-sm text-muted-foreground">Resmî bilgiler yüklenemedi.</p>
    ) : null;
  }

  const idPrefix = `seller-${variant}`;

  return (
    <section
      className={
        variant === "vendor"
          ? "rounded-3xl border border-border bg-card p-5 shadow-card"
          : "space-y-3 rounded-2xl border border-border p-3"
      }
      data-testid="seller-identity-card"
      // Kurucu panelinde kart işletme formunun içinde: alanlarda Enter'a
      // basmak işletme formunu göndermesin.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
    >
      <div className="flex items-start gap-3">
        {variant === "vendor" ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
            <FileText className="size-4" />
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className={variant === "vendor" ? "font-semibold" : "text-sm font-medium"}>
            Resmî satıcı bilgileri{" "}
            <span className="font-normal text-muted-foreground">(isteğe bağlı)</span>
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            Sipariş sırasında müşteriye "satıcı" olarak gösterilir. Şahıs işletmesinde TC kimlik
            numarası müşteriye gösterilmez; yalnız şirketlerin vergi numarası görünür.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        <SellerIdentityFields value={form} onChange={(next) => setForm(next)} idPrefix={idPrefix} />
        <Button
          type="button"
          variant={variant === "vendor" ? "default" : "outline"}
          className="rounded-full"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(sellerIdentityInput(form))}
        >
          {mutation.isPending ? "Kaydediliyor…" : "Resmî bilgileri kaydet"}
        </Button>
      </div>
    </section>
  );
}

/**
 * Resmî satıcı bilgisi alanları (hepsi isteğe bağlı). Önce yalnız "Vergi
 * durumu" görünür; vergi kaydı olan bir tür seçilince unvan ve vergi alanları
 * açılır, şirkette MERSİS de. Hem işletme/kurucu panelindeki kartta hem
 * başvuru formunda kullanılır.
 */
export function SellerIdentityFields({
  value,
  onChange,
  idPrefix,
}: {
  value: SellerIdentityFormState;
  onChange: (next: SellerIdentityFormState) => void;
  idPrefix: string;
}) {
  const form = value;
  const set = <K extends keyof SellerIdentityFormState>(key: K, next: SellerIdentityFormState[K]) =>
    onChange({ ...form, [key]: next });
  const type = form.legal_entity_type;
  const hasTax = type === "sahis" || type === "sirket" || type === "esnaf_muafiyeti";
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-type`}>Vergi durumu</Label>
        <select
          id={`${idPrefix}-type`}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={type}
          onChange={(event) =>
            set("legal_entity_type", isSellerType(event.target.value) ? event.target.value : "")
          }
        >
          <option value="">Seçilmedi</option>
          {SELLER_TYPE_KEYS.map((key) => (
            <option key={key} value={key}>
              {SELLER_TYPES[key]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-legal-name`}>Resmî unvan</Label>
        <Input
          id={`${idPrefix}-legal-name`}
          placeholder="Vergi levhasındaki tam ad, ör. Ahmet Yılmaz - Yılmaz Kasabı"
          value={form.legal_name}
          onChange={(event) => set("legal_name", event.target.value)}
        />
      </div>
      {hasTax ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-tax-office`}>Vergi dairesi</Label>
            <Input
              id={`${idPrefix}-tax-office`}
              placeholder="ör. Kadıköy"
              value={form.tax_office}
              onChange={(event) => set("tax_office", event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-tax-no`}>
              {type === "sirket" ? "Vergi numarası" : "Vergi / TC kimlik numarası"}
            </Label>
            <Input
              id={`${idPrefix}-tax-no`}
              inputMode="numeric"
              autoComplete="off"
              placeholder={type === "sirket" ? "10 hane" : "10 veya 11 hane"}
              value={form.tax_no}
              onChange={(event) => set("tax_no", event.target.value)}
            />
          </div>
        </div>
      ) : null}
      {type === "sirket" ? (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-mersis`}>MERSİS numarası</Label>
          <Input
            id={`${idPrefix}-mersis`}
            inputMode="numeric"
            placeholder="16 hane"
            value={form.mersis_no}
            onChange={(event) => set("mersis_no", event.target.value)}
          />
        </div>
      ) : null}
    </>
  );
}
