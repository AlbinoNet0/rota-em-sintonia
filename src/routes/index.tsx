import { createFileRoute, Link } from "@tanstack/react-router";
import { Monitor, Smartphone, ArrowRight, Route as RouteIcon, Info } from "lucide-react";
import { CloudAccountLink } from "@/components/cloud-account-link";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Entrar na demonstração — Sistema de Gerenciamento de Rotas" },
      { name: "description", content: "Escolha o perfil Administrador ou Colaborador para explorar o protótipo integrado." },
      { property: "og:title", content: "Sistema de Gerenciamento de Rotas — Demonstração" },
      { property: "og:description", content: "Aplicação desktop administrativa e aplicação mobile operacional integradas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-5 py-12 md:py-20">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-brand text-primary-foreground"><RouteIcon className="h-6 w-6" aria-hidden /></span>
          <div>
            <p className="text-sm font-semibold text-accent-strong">Protótipo de referência</p>
            <h1 className="text-2xl font-bold md:text-3xl">Sistema de Gerenciamento de Rotas</h1>
          </div>
        </div>
        <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
          Duas aplicações integradas ao mesmo ambiente central. Escolha um perfil para explorar a experiência correspondente — os dados demonstrativos são compartilhados entre as duas.
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <ProfileCard to="/admin" icon={Monitor} tag="Desktop" title="Administrador" text="Gestão de colaboradores, veículos, rotas, atribuições, acompanhamento e relatórios." cta="Abrir aplicação administrativa" />
          <ProfileCard to="/mobile" icon={Smartphone} tag="Android" title="Colaborador" text="Execução das rotas atribuídas, marcadores de passagem, ocorrências e sincronização offline." cta="Abrir aplicação operacional" accent />
        </div>
        <div className="mt-6"><CloudAccountLink /></div>

        <div className="mt-10 flex gap-3 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p>
            Este protótipo é uma referência visual e funcional. Ele <strong className="text-foreground">não</strong> é a aplicação JavaFX nem o aplicativo Android, e não possui backend real: as respostas do "ambiente central" são simuladas no navegador. A solução final prevê API REST sobre HTTPS (Spring Boot + MariaDB), cliente desktop JavaFX e app Android em Kotlin com Room/SQLite.
          </p>
        </div>
      </div>
    </main>
  );
}

function ProfileCard({ to, icon: Icon, tag, title, text, cta, accent }: { to: "/admin" | "/mobile"; icon: typeof Monitor; tag: string; title: string; text: string; cta: string; accent?: boolean }) {
  return (
    <Link to={to} className="group card-surface flex flex-col p-6 transition hover:-translate-y-0.5 hover:border-primary/50">
      <div className="flex items-center justify-between">
        <span className={`grid h-12 w-12 place-items-center rounded-xl ${accent ? "bg-accent-soft text-accent-strong" : "bg-primary-soft text-primary-strong"}`}><Icon className="h-6 w-6" aria-hidden /></span>
        <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">{tag}</span>
      </div>
      <h2 className="mt-5 text-xl font-bold">{title}</h2>
      <p className="mt-2 flex-1 text-muted-foreground">{text}</p>
      <span className="mt-6 inline-flex items-center gap-2 font-semibold text-primary">{cta}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden /></span>
    </Link>
  );
}
