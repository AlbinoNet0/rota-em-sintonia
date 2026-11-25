import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  Truck,
  Route as RouteIcon,
  BarChart3,
  Menu,
  X,
  MapPinned,
} from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { readAccountAccess } from "@/lib/accounts.functions";
import { permitsAdministration } from "@/lib/account-schema";
import { redirect } from "@tanstack/react-router";
import { CloudAccountLink } from "@/components/cloud-account-link";
import { useOperationsRealtime } from "@/lib/use-operations";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Painel administrativo — Gerenciamento de Rotas" },
      {
        name: "description",
        content: "Aplicação desktop administrativa: colaboradores, veículos, rotas e relatórios.",
      },
      { property: "og:title", content: "Painel administrativo — Gerenciamento de Rotas" },
      {
        property: "og:description",
        content: "Gestão de colaboradores, veículos, rotas e acompanhamento de execuções.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    // Presentation cache only. Every server mutation validates role, MFA and RLS.
    const access = await context.queryClient.fetchQuery({
      queryKey: ["admin-access", context.user.id],
      queryFn: () => readAccountAccess(),
      staleTime: 20_000,
      retry: false,
    });
    if (!permitsAdministration(access.isAdmin, access.mfaRequired))
      throw redirect({ to: access.mfaRequired ? "/security" : "/access-denied" });
    return { accountAccess: access };
  },
  component: AdminLayout,
});

const nav = [
  { to: "/admin", label: "Visão geral", icon: LayoutDashboard, exact: true },
  { to: "/admin/colaboradores", label: "Colaboradores", icon: Users },
  { to: "/admin/veiculos", label: "Veículos", icon: Truck },
  { to: "/admin/roteiros", label: "Rotas", icon: RouteIcon },
  { to: "/admin/unidades", label: "Unidades", icon: MapPinned },
  { to: "/admin/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/admin/contas", label: "Acessos", icon: Users },
] as const;

function AdminLayout() {
  useOperationsRealtime();
  const { accountAccess } = Route.useRouteContext();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigating = useRouterState({ select: (r) => r.isLoading });
  const clickLock = useRef(false);
  useEffect(() => {
    if (!navigating) clickLock.current = false;
  }, [navigating, path]);
  function navigateOnce(event: MouseEvent<HTMLAnchorElement>, active: boolean) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    if (active || navigating || clickLock.current) {
      event.preventDefault();
      return;
    }
    clickLock.current = true;
    setOpen(false);
  }
  const [open, setOpen] = useState(false);
  const isActive = (to: string, exact?: boolean) =>
    exact ? path === to || path === to + "/" : path.startsWith(to);

  const sidebar = (
    <nav
      aria-label="Menu principal"
      className="flex h-full flex-col bg-sidebar p-4 text-sidebar-foreground"
    >
      <Link to="/" className="mb-8 flex items-center gap-2 px-2 pt-1">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <RouteIcon className="h-5 w-5" aria-hidden />
        </span>
        <span className="font-display text-lg font-bold leading-tight">
          Rotas<span className="block text-xs font-medium opacity-70">Administração</span>
        </span>
      </Link>
      <ul className="space-y-1">
        {nav.map((n) => {
          const active =
            isActive(n.to, "exact" in n ? n.exact : false) ||
            (n.to === "/admin/roteiros" && path.startsWith("/admin/rotas"));
          return (
            <li key={n.to}>
              <Link
                to={n.to}
                onClick={(event) => navigateOnce(event, active)}
                disabled={navigating && !active}
                aria-disabled={navigating && !active}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${active ? "bg-sidebar-primary text-sidebar-primary-foreground" : navigating ? "cursor-wait opacity-60" : "hover:bg-sidebar-accent"}`}
              >
                <n.icon className="h-4 w-4" aria-hidden />
                {n.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto space-y-1 border-t border-sidebar-border pt-4">
        <CloudAccountLink />
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Fechar menu"
            className="absolute inset-0 bg-foreground/40"
            onClick={() => setOpen(false)}
          />
          <aside className="relative h-full w-64">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur md:px-8">
          <button
            className="rounded-md p-2 hover:bg-muted lg:hidden"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <span className="hidden text-sm text-muted-foreground sm:inline">
            Administração de rotas
          </span>
          {navigating && (
            <span role="status" className="text-xs text-muted-foreground">
              Abrindo painel…
            </span>
          )}
          <div className="ml-auto flex items-center gap-3">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold">{accountAccess.username}</p>
              <p className="text-xs text-muted-foreground">Administrador autorizado</p>
            </div>
            <span
              className="grid h-9 w-9 place-items-center rounded-full bg-accent-soft font-semibold text-accent-strong"
              aria-hidden
            >
              A
            </span>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
