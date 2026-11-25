import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/access-denied")({
  head: () =>
    pageHead("Acesso não autorizado", "A administração de rotas exige autorização explícita."),
  component: () => (
    <main className="mx-auto max-w-lg px-5 py-12">
      <ShieldAlert className="h-10 w-10 text-accent-strong" />
      <h1 className="mt-5 text-3xl font-bold">Acesso não autorizado</h1>
      <p className="my-5 text-muted-foreground">
        Sua conta não possui permissão administrativa. Colaboradores executam as rotas
        exclusivamente pelo aplicativo Android fornecido pela empresa. Caso precise do painel
        administrativo, solicite autorização ao responsável.
      </p>
      <Button asChild>
        <Link to="/cloud">Minha conta</Link>
      </Button>
    </main>
  ),
});
