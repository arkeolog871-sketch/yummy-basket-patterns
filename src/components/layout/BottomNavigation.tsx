import { Link, useRouterState } from "@tanstack/react-router";
import { House, LayoutGrid, ShoppingCart, UserRound } from "lucide-react";
import { useCart } from "@/hooks/useCart";
import { useAccess } from "@/hooks/useAccess";

/** Customer navigation never replaces the management panels' own menus. */
export function showBottomNavigation(pathname: string): boolean {
  return ["/", "/kategoriler", "/restoranlar", "/sepet", "/odeme", "/hesabim", "/auth", "/adreslerim", "/siparislerim"].includes(pathname)
    || pathname.startsWith("/restoran/") || pathname.startsWith("/siparis/");
}

function useCustomerNavigationItems(loginForGuest = false) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const homeCategory = useRouterState({ select: (state) => state.location.search["kategori"] });
  const { itemCount } = useCart();
  const access = useAccess();
  const guestLogin = loginForGuest && access.role === "guest";
  const items = [
    { to: "/", label: "Ana sayfa", icon: House, active: pathname === "/" && !homeCategory },
    { to: "/kategoriler", label: "Kategoriler", icon: LayoutGrid, active: pathname === "/kategoriler" || (pathname === "/" && Boolean(homeCategory)) || pathname === "/restoranlar" || pathname.startsWith("/restoran/") },
    { to: "/sepet", label: "Sepet", icon: ShoppingCart, active: pathname === "/sepet" || pathname === "/odeme" },
    { to: guestLogin ? "/auth" : access.accountPath, label: guestLogin ? "Giriş yap" : "Hesabım", icon: UserRound, active: ["/hesabim", "/auth", "/adreslerim", "/siparislerim"].includes(pathname) || pathname.startsWith("/siparis/") },
  ] as const;

  return { items, itemCount };
}

/** Desktop/tablet entry points without restoring the removed top-bar account menu. */
export function DesktopCustomerNavigation() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { items } = useCustomerNavigationItems(true);

  if (!showBottomNavigation(pathname)) return null;

  return (
    <nav aria-label="Masaüstü gezinme" className="hidden border-t border-border/60 bg-background md:block">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-center gap-2 px-4 py-2">
        {items.map(({ to, label, icon: Icon, active }) => (
          <Link
            key={to}
            to={to}
            search={{}}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-10 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            <Icon className="size-4" strokeWidth={active ? 2.5 : 1.8} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function BottomNavigation() {
  const { items, itemCount } = useCustomerNavigationItems();

  return (
    <nav aria-label="Alt gezinme" className="customer-bottom-navigation fixed inset-x-0 bottom-0 z-30 shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] text-card-foreground md:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-4 px-2">
        {items.map(({ to, label, icon: Icon, active }) => (
          <Link key={to} to={to} search={{}} aria-current={active ? "page" : undefined}
            className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-ring ${active ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
            <span className="relative flex size-6 items-center justify-center">
              <Icon className="size-6" strokeWidth={active ? 2.5 : 1.8} aria-hidden="true" />
              {to === "/sepet" && itemCount > 0 ? (
                <span aria-label={`${itemCount} ürün`} className="absolute -right-3 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">{itemCount > 99 ? "99+" : itemCount}</span>
              ) : null}
            </span>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
