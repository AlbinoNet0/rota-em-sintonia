import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { RouteExecutionsPanel } from "@/features/routes/route-executions-panel";

export const Route = createFileRoute("/_authenticated/admin/rotas/")({
  head: () =>
    pageHead("Rotas e execuções", "Gestão das execuções, rotas avulsas, atribuições e histórico."),
  component: RouteExecutionsPanel,
});
