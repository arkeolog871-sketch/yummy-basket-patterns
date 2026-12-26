import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { getMyCustomerHistory } from "@/lib/customer-history.functions";
import { formatDateTime, formatPrice, ORDER_STATUS_LABELS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";

type HistoryRow = {
  key: string;
  date: string;
  name: string;
  slug: string | null;
  action: string;
  details: string;
  total: number | null;
  orderId?: string;
};
function contactItems(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || !("name" in item) || typeof item.name !== "string")
        return [];
      const quantity = "quantity" in item && typeof item.quantity === "number" ? item.quantity : 1;
      return [`${quantity} × ${item.name}`];
    })
    .join(" · ");
}
export function CustomerHistory() {
  const { user } = useAuth();
  const fetchHistory = useServerFn(getMyCustomerHistory);
  const query = useInfiniteQuery({
    queryKey: ["my-customer-history", user?.id],
    queryFn: ({ pageParam }) => fetchHistory({ data: { page: pageParam } }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length : undefined),
    enabled: Boolean(user),
  });
  const rows: HistoryRow[] = (query.data?.pages ?? [])
    .flatMap((page) => [
      ...page.contacts.map((row): HistoryRow => ({
        key: `contact-${row.id}`,
        date: row.created_at,
        name: row.restaurants?.name ?? "İşletme",
        slug: row.restaurants?.slug ?? null,
        action:
          row.kind === "call"
            ? "Arama"
            : row.kind === "whatsapp_order"
              ? "WhatsApp sipariş yönlendirmesi"
              : "WhatsApp’tan yazma",
        details:
          contactItems(row.items) ||
          (row.kind === "call" ? "Telefon araması açıldı" : "WhatsApp açıldı"),
        total: row.items_total == null ? null : Number(row.items_total),
      })),
      ...page.orders.map((row): HistoryRow => ({
        key: `order-${row.id}`,
        date: row.created_at,
        name: row.restaurants?.name ?? "İşletme",
        slug: row.restaurants?.slug ?? null,
        action: "Uygulama siparişi",
        orderId: row.id,
        total: Number(row.total),
        details: [
          ORDER_STATUS_LABELS[row.status] ?? row.status,
          ...row.order_items.map(
            (item) =>
              `${item.quantity} × ${item.name}${item.size_label ? ` (${item.size_label})` : ""}`,
          ),
        ].join(" · "),
      })),
    ])
    .sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));
  return (
    <section aria-label="Geçmiş işlemler" className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Geçmiş işlemlerim</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Aradığınız, WhatsApp’a geçtiğiniz ve sipariş verdiğiniz işletmeler.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Arama ve WhatsApp kayıtları düğmeye dokunmayı gösterir; görüşmenin gerçekleştiğini veya
          mesajın gönderildiğini doğrulamaz. Mesaj içerikleri kaydedilmez.
        </p>
      </div>
      {!user ? (
        <Button asChild>
          <Link to="/auth" search={{ redirect: "/sepet?sekme=gecmis" }}>
            Geçmiş için giriş yap
          </Link>
        </Button>
      ) : query.isPending ? (
        <p role="status">Geçmişiniz yükleniyor…</p>
      ) : query.isError ? (
        <div role="alert">
          <p>Geçmişiniz alınamadı.</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Tekrar dene
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border p-5">Henüz kayıtlı işleminiz yok.</p>
      ) : (
        <div className="rounded-xl border bg-card">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[38%]">İşletme / Tarih</TableHead>
                <TableHead>İşlem / Ayrıntı</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="align-top [overflow-wrap:anywhere]">
                    {row.slug ? (
                      <Link
                        className="font-semibold text-primary underline underline-offset-4"
                        to="/restoran/$slug"
                        params={{ slug: row.slug }}
                      >
                        {row.name}
                      </Link>
                    ) : (
                      <span className="font-semibold">{row.name}</span>
                    )}
                    <div className="mt-2 text-xs text-muted-foreground">
                      {formatDateTime(row.date)}
                    </div>
                  </TableCell>
                  <TableCell className="align-top [overflow-wrap:anywhere]">
                    <p className="font-semibold">{row.action}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{row.details}</p>
                    {row.total !== null ? (
                      <p className="mt-2 font-medium">
                        {row.orderId ? "Toplam" : "Ürün toplamı"}: {formatPrice(row.total)}
                      </p>
                    ) : null}
                    {row.orderId ? (
                      <Link
                        className="mt-2 inline-block text-primary underline underline-offset-4"
                        to="/siparis/$id"
                        params={{ id: row.orderId }}
                      >
                        Sipariş ayrıntıları
                      </Link>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {query.hasNextPage ? (
        <Button
          variant="outline"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Yükleniyor…" : "Daha eski işlemleri göster"}
        </Button>
      ) : null}
    </section>
  );
}
