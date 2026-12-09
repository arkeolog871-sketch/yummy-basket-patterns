import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Store, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toPublicErrorMessage } from "@/lib/public-error";
import { isAndroidNativeShell, isNativeShell } from "@/lib/native-shell";
import {
  buildCsv,
  buildVcf,
  type DirectoryAudience,
  type DirectoryEntry,
} from "@/lib/contact-directory";
import { createDirectoryDownload, getContactDirectory } from "@/lib/contact-directory.functions";

/**
 * Uygulamada dosya telefonun tarayıcısında indirilir: Android WebView dosya
 * indirmiyor. Adres uygulamanın kendi alan adından farklı olmalı ki Android
 * uygulaması onu kendi içinde açmayıp tarayıcıya versin (Lovable adresi aynı
 * siteye yönlenir). Bağlantı 10 dakika geçerli ve imzalı.
 */
const EXTERNAL_DOWNLOAD_ORIGIN = "https://silvancebimde.lovable.app";

function openInPhoneBrowser(url: string) {
  if (isAndroidNativeShell()) {
    window.location.href = url;
    return;
  }
  window.open(url, "_blank");
}

function download(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const FILE_NAMES: Record<DirectoryAudience, string> = {
  businesses: "silvan-cebimde-isletmeler",
  customers: "silvan-cebimde-musteriler",
};

function DirectoryCard({
  audience,
  title,
  icon,
  entries,
  onlyConsented = false,
  children,
}: {
  audience: DirectoryAudience;
  title: string;
  icon: ReactNode;
  entries: DirectoryEntry[];
  onlyConsented?: boolean;
  children?: ReactNode;
}) {
  const createLink = useServerFn(createDirectoryDownload);
  const [preparing, setPreparing] = useState<"vcf" | "csv" | null>(null);

  async function save(format: "vcf" | "csv") {
    if (!isNativeShell()) {
      if (format === "vcf") {
        download(buildVcf(entries, audience), `${FILE_NAMES[audience]}.vcf`, "text/vcard");
      } else {
        download(buildCsv(entries, audience), `${FILE_NAMES[audience]}.csv`, "text/csv");
      }
      return;
    }
    setPreparing(format);
    try {
      const { path } = await createLink({ data: { audience, format, onlyConsented } });
      openInPhoneBrowser(`${EXTERNAL_DOWNLOAD_ORIGIN}${path}`);
      toast.success("Dosya telefonun tarayıcısında iniyor; inince dosyaya dokunun.");
    } catch (error) {
      toast.error(toPublicErrorMessage(error, "İndirme bağlantısı hazırlanamadı."));
    } finally {
      setPreparing(null);
    }
  }

  return (
    <div className="rounded-2xl border bg-card p-5" data-testid={`directory-${audience}`}>
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="text-lg">{title}</h3>
        <span className="ml-auto text-2xl font-semibold tabular-nums">{entries.length}</span>
      </div>
      {children}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          className="rounded-full"
          disabled={entries.length === 0 || preparing !== null}
          onClick={() => void save("vcf")}
        >
          <Download className="size-4" />{" "}
          {preparing === "vcf" ? "Hazırlanıyor…" : "Rehber dosyası (.vcf)"}
        </Button>
        <Button
          variant="outline"
          className="rounded-full"
          disabled={entries.length === 0 || preparing !== null}
          onClick={() => void save("csv")}
        >
          <Download className="size-4" />{" "}
          {preparing === "csv" ? "Hazırlanıyor…" : "Excel / Google Kişiler (.csv)"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Kurucu → Kullanıcılar → Rehber: işletme ve müşteri numaralarını telefon
 * rehberine aktarıp WhatsApp Business'tan duyuru göndermek için.
 */
export function ContactDirectoryPanel() {
  const fetchDirectory = useServerFn(getContactDirectory);
  const directory = useQuery({
    queryKey: ["contact-directory"],
    queryFn: () => fetchDirectory(),
    staleTime: 60_000,
  });
  const [onlyConsented, setOnlyConsented] = useState(false);
  const customers = useMemo(() => {
    const all = directory.data?.customers ?? [];
    return onlyConsented ? all.filter((entry) => entry.marketingConsent === true) : all;
  }, [directory.data, onlyConsented]);
  const consentedCount = (directory.data?.customers ?? []).filter(
    (entry) => entry.marketingConsent === true,
  ).length;

  return (
    <div className="space-y-5" data-testid="contact-directory">
      <div className="rounded-2xl border bg-card p-5">
        <h2 className="text-xl">Rehber (WhatsApp Business)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          İşletme ve müşteri numaralarını telefon rehberinize toplu ekleyip WhatsApp Business'tan
          duyuru göndermek için. Yalnız WhatsApp kullanabilen cep numaraları listede; numaralar +90
          biçiminde ve tekrarsız.
        </p>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          <li>
            <b>.vcf</b> dosyasını indirip telefonda açın; Kişiler uygulaması hepsini birden ekler
            (Android: Kişiler → Ayarlar → İçe aktar; iPhone: dosyaya dokunun).
          </li>
          <li>
            WhatsApp Business → Araçlar → <b>Toplu mesaj / Yayın listesi</b> ile listeyi oluşturun.
            Bir yayın listesi en fazla 256 kişi alır.
          </li>
          <li>
            Yayın mesajı yalnız sizin numaranızı rehberine kaydetmiş kişilere ulaşır; diğerlerine
            tek tek yazmanız gerekir.
          </li>
        </ol>
        {isNativeShell() ? (
          <p className="mt-3 rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
            Uygulamada düğmeye basınca dosya telefonun tarayıcısında (Chrome/Safari) iner; inen
            dosyaya dokunun. İndirme bağlantısı 10 dakika geçerlidir.
          </p>
        ) : null}
      </div>

      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
        <p className="font-medium">Toplu mesaj göndermeden önce</p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Hizmetle ilgili bilgilendirme (ör. sipariş sisteminin değiştiği) herkese gönderilebilir.
          Kampanya, indirim, reklam gibi <b>ticari ileti</b> ise müşteriye yalnız önceden izin
          verdiyse gönderilebilir (6563 sayılı Kanun; İYS kaydı gerekir). İşletmelere (tacir/esnaf)
          önceden izin gerekmez ama mesajda "almak istemiyorum" deme yolu bulunmalı. Bu numaraları
          yalnız Silvan Cebimde ile ilgili mesajlar için kullanın ve başkasıyla paylaşmayın.
        </p>
      </div>

      {directory.isLoading ? (
        <p className="text-sm text-muted-foreground">Hazırlanıyor…</p>
      ) : directory.isError ? (
        <p className="text-sm text-destructive">{toPublicErrorMessage(directory.error)}</p>
      ) : directory.data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <DirectoryCard
            audience="businesses"
            title="İşletmeler"
            icon={<Store className="size-5" aria-hidden />}
            entries={directory.data.businesses}
          >
            {directory.data.businessesWithoutMobile.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Cep numarası olmadığı için listede yok:{" "}
                {directory.data.businessesWithoutMobile.join(", ")}
              </p>
            ) : null}
          </DirectoryCard>
          <DirectoryCard
            audience="customers"
            title="Müşteriler"
            icon={<Users className="size-5" aria-hidden />}
            entries={customers}
            onlyConsented={onlyConsented}
          >
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={onlyConsented}
                onChange={(event) => setOnlyConsented(event.target.checked)}
              />
              <span>
                Yalnız ticari ileti izni verenler ({consentedCount})
                <span className="block text-xs text-muted-foreground">
                  Kampanya/reklam mesajı göndereceksiniz bunu işaretleyin. İşletme ve yönetici
                  hesapları müşteri listesine girmez.
                </span>
              </span>
            </label>
          </DirectoryCard>
        </div>
      ) : null}
    </div>
  );
}
