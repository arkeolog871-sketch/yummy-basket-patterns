import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { CustomerHistory } from "@/components/CustomerHistory";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Minus, Plus, Trash2 } from "lucide-react";
import { lineKey, useCart } from "@/hooks/useCart";
import { nameWithSize } from "@/lib/product-sizes";
import { useAuth } from "@/hooks/useAuth";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/sepet")({
  validateSearch: z.object({ sekme: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Sepetim — SİLVAN CEBİMDE" },
      { name: "description", content: "Sepetinizi düzenleyin ve siparişinizi tamamlayın." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:title", content: "Sepetim — SİLVAN CEBİMDE" },
      { property: "og:description", content: "Sepetinizi düzenleyin ve siparişinizi tamamlayın." },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const { sekme } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-3xl">Sepetim</h1>
      <Tabs
        value={sekme === "gecmis" ? "gecmis" : "sepet"}
        onValueChange={(value) => void navigate({ search: { sekme: value } })}
        className="mt-5"
      >
        <TabsList className="grid h-12 w-full grid-cols-2">
          <TabsTrigger value="sepet" className="h-full text-base data-[state=active]:bg-cart-tab data-[state=active]:text-cart-tab-foreground data-[state=active]:font-semibold">
            Sepetim
          </TabsTrigger>
          <TabsTrigger value="gecmis" className="h-full text-base data-[state=active]:bg-cart-tab data-[state=active]:text-cart-tab-foreground data-[state=active]:font-semibold">
            Geçmiş işlemlerim
          </TabsTrigger>
        </TabsList>
        <TabsContent value="sepet">
          <CartContents />
        </TabsContent>
        <TabsContent value="gecmis" className="mt-6">
          <CustomerHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CartContents() {
  const cart = useCart();
  const { user } = useAuth();

  if (cart.lines.length === 0 || !cart.restaurant) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-3xl">Sepetiniz boş</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          İşletmelere göz atın ve istediğiniz ürünleri sepetinize ekleyin.
        </p>
        <Button asChild className="mt-6 rounded-full">
          <Link to="/restoranlar">İşletmeleri keşfet</Link>
        </Button>
      </div>
    );
  }

  const missing = Math.max(0, cart.restaurant.minOrder - cart.subtotal);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10">
      <h2 className="text-xl font-semibold">Sepetinizdeki ürünler</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        <Link
          to="/restoran/$slug"
          params={{ slug: cart.restaurant.slug }}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          {cart.restaurant.name}
        </Link>{" "}
        · yaklaşık {cart.restaurant.deliveryMinutes} dk
      </p>

      <div className="mt-6 space-y-3">
        {cart.lines.map((line) => (
          <div
            key={lineKey(line)}
            className="flex items-center gap-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold [overflow-wrap:anywhere]">{line.name}</p>
              {line.size ? (
                <p className="mt-1 text-sm font-medium text-primary">Beden: {line.size}</p>
              ) : null}
              <p className="mt-1 text-sm text-muted-foreground">{formatPrice(line.price)} / adet</p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="icon"
                variant="outline"
                className="size-9 rounded-full"
                aria-label="Azalt"
                onClick={() => cart.setQuantity(lineKey(line), line.quantity - 1)}
              >
                <Minus className="size-4" />
              </Button>
              <span className="w-6 text-center font-semibold">{line.quantity}</span>
              <Button
                size="icon"
                variant="outline"
                className="size-9 rounded-full"
                aria-label="Artır"
                onClick={() => cart.setQuantity(lineKey(line), line.quantity + 1)}
              >
                <Plus className="size-4" />
              </Button>
            </div>
            <p className="w-24 shrink-0 text-right font-semibold">
              {formatPrice(line.price * line.quantity)}
            </p>
            <Button
              size="icon"
              variant="ghost"
              className="size-9 rounded-full text-muted-foreground"
              aria-label={`${nameWithSize(line.name, line.size)} ürününü kaldır`}
              onClick={() => cart.removeItem(lineKey(line))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-3xl border border-border/70 bg-card p-5 shadow-card">
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Ara toplam</span>
            <span>{formatPrice(cart.subtotal)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Teslimat ücreti</span>
            <span>
              {cart.restaurant?.deliveryType === "gel_al"
                ? "Gel-al"
                : cart.deliveryFee === 0
                  ? "Ücretsiz"
                  : formatPrice(cart.deliveryFee)}
            </span>
          </div>
          <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
            <span>Toplam</span>
            <span>{formatPrice(cart.total)}</span>
          </div>
        </div>

        {missing > 0 ? (
          <p className="mt-4 rounded-2xl bg-warm px-4 py-3 text-sm text-warm-foreground">
            Minimum sepet tutarına {formatPrice(missing)} kaldı.
          </p>
        ) : null}

        {missing > 0 ? (
          <Button disabled className="mt-5 w-full rounded-full" size="lg">
            {user ? "Ödemeye geç" : "Giriş yap ve devam et"}
          </Button>
        ) : (
          <Button asChild className="mt-5 w-full rounded-full" size="lg">
            {user ? (
              <Link to="/odeme">Ödemeye geç</Link>
            ) : (
              <Link to="/auth" search={{ redirect: "/odeme" }}>
                Giriş yap ve devam et
              </Link>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}
