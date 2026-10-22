import { createFileRoute, Link } from "@tanstack/react-router";
export const Route = createFileRoute("/mobile")({
  head: () => ({ meta: [{ title: "Aplicação Mobile Operacional — Gerenciamento de Rotas" }, { name: "description", content: "Aplicação Mobile Operacional (em construção no protótipo)." }, { property: "og:title", content: "Aplicação Mobile Operacional" }, { property: "og:description", content: "Aplicação Mobile Operacional (em construção)." }] }),
  component: () => (
    <div className="card-surface m-6 max-w-xl p-6">
      <h1 className="text-2xl font-bold">Aplicação Mobile Operacional</h1>
      <p className="mt-2 text-muted-foreground">Esta área ainda não foi concluída no protótipo.</p>
      <Link to="/" className="mt-4 inline-block font-semibold text-primary">Voltar ao início</Link>
    </div>
  ),
});
