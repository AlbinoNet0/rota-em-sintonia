import { createFileRoute, Link } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/rotas/$id")({
  head: () => ({ meta: [{ title: "Detalhe da rota — Gerenciamento de Rotas" }, { name: "description", content: "Detalhe da rota (em construção no protótipo)." }, { property: "og:title", content: "Detalhe da rota" }, { property: "og:description", content: "Detalhe da rota (em construção)." }] }),
  component: () => (
    <div className="card-surface m-6 max-w-xl p-6">
      <h1 className="text-2xl font-bold">Detalhe da rota</h1>
      <p className="mt-2 text-muted-foreground">Esta área ainda não foi concluída no protótipo.</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-primary">Voltar ao início</Link>
    </div>
  ),
});
