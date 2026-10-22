import { createFileRoute, Link } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/relatorios")({
  head: () => ({ meta: [{ title: "Relatórios — Gerenciamento de Rotas" }, { name: "description", content: "Relatórios (em construção no protótipo)." }, { property: "og:title", content: "Relatórios" }, { property: "og:description", content: "Relatórios (em construção)." }] }),
  component: () => (
    <div className="card-surface m-6 max-w-xl p-6">
      <h1 className="text-2xl font-bold">Relatórios</h1>
      <p className="mt-2 text-muted-foreground">Esta área ainda não foi concluída no protótipo.</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-primary">Voltar ao início</Link>
    </div>
  ),
});
