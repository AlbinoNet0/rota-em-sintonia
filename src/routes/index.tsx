import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { readAccountAccess } from "@/lib/accounts.functions";
import { destinationFor } from "@/lib/access-routing";
import { TEMPORARY_AUTH_MESSAGE, verifyBrowserUser } from "@/lib/auth-failure";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Acesso — Sistema de Gerenciamento de Rotas" },
      {
        name: "description",
        content:
          "Entrada única do Sistema de Gerenciamento de Rotas: entre com sua conta para continuar.",
      },
      { property: "og:title", content: "Sistema de Gerenciamento de Rotas — Acesso" },
      {
        property: "og:description",
        content: "Entre com sua conta para acessar a administração ou a operação de rotas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: async () => {
    const auth = await verifyBrowserUser(() => supabase.auth.getUser());
    if (auth.kind === "unauthenticated") throw redirect({ to: "/auth", replace: true });
    if (auth.kind === "temporarily_unavailable") throw new Error(TEMPORARY_AUTH_MESSAGE);
    const access = await readAccountAccess();
    throw redirect({ to: destinationFor(access), replace: true });
  },
  pendingComponent: Checking,
  component: Checking,
});

function Checking() {
  return (
    <main className="grid min-h-screen place-items-center">
      <p role="status" className="flex gap-2 text-muted-foreground">
        <LoaderCircle className="animate-spin" />
        Verificando acesso…
      </p>
    </main>
  );
}
