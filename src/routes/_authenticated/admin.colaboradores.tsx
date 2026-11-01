import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Search, Pencil, Power, Trash2, CheckCircle2, Ban } from "lucide-react";
import { toast } from "sonner";
import { formatPhone, formatRegistration, isValidPhone } from "@/lib/registration-rules";
import { hasCollaboratorHistory } from "@/lib/operation-rules";
import { useStore, type Collaborator, type CollabStatus } from "@/lib/store";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { Pill, EmptyState } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/colaboradores")({
  head: () => ({
    meta: [
      { title: "Colaboradores — Painel administrativo" },
      { name: "description", content: "Cadastro e situação dos colaboradores que executam as rotas." },
      { property: "og:title", content: "Colaboradores — Painel administrativo" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:description", content: "Cadastro e situação dos colaboradores." },
    ],
  }),
  component: Page,
});

type Form = { id?: string; name: string; matricula: string; phone: string; status: CollabStatus };

function Page() {
  const { state, upsertCollaborator, toggleCollaborator, deleteCollaborator } = useStore();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"todos" | CollabStatus>("todos");
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<{ name?: string; matricula?: string; phone?: string }>({});
  const [confirmDel, setConfirmDel] = useState<Collaborator | null>(null);

  const list = state.collaborators.filter((c) => (filter === "todos" || c.status === filter) && (c.name + c.matricula).toLowerCase().includes(q.toLowerCase()));
  const routesOf = (id: string) => state.routes.filter((r) => r.collaboratorId === id && r.status !== "finalizada");

  const save = () => {
    if (!form) return;
    const e: { name?: string; matricula?: string; phone?: string } = {};
    if (form.name.trim().length < 3) e.name = "Informe o nome completo (mín. 3 caracteres).";
    if (!/^[A-Z]{2}-\d{3,5}$/.test(form.matricula.trim())) e.matricula = "Use o formato XX-0000, por exemplo OP-1100.";
    else if (state.collaborators.some((c) => c.matricula === form.matricula.trim() && c.id !== form.id)) e.matricula = "Matrícula já cadastrada.";
    if (!isValidPhone(form.phone)) e.phone = "Informe DDD e telefone com 10 ou 11 dígitos, ou deixe em branco.";
    setErrors(e);
    if (Object.keys(e).length) return;
    upsertCollaborator({ ...form, phone: formatPhone(form.phone), matricula: form.matricula.trim(), name: form.name.trim() });
    toast.success(form.id ? "Cadastro atualizado" : "Colaborador cadastrado");
    setForm(null);
  };

  return (
    <>
      <PageHeader title="Colaboradores" subtitle={<span className="flex items-center gap-2">Contas individuais de quem executa as rotas</span>}
        actions={<Button onClick={() => { setErrors({}); setForm({ name: "", matricula: "", phone: "", status: "ativo" }); }}><Plus className="h-4 w-4" />Novo colaborador</Button>} />

      <div className="card-surface p-4">
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="busca" className="sr-only">Buscar colaborador</label>
            <input id="busca" className={inputCls + " pl-9"} placeholder="Buscar por nome ou matrícula" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label htmlFor="fs" className="sr-only">Filtrar situação</label>
          <select id="fs" className={inputCls + " w-auto"} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="todos">Todas as situações</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option>
          </select>
        </div>
        {list.length === 0 ? <EmptyState title="Nenhum colaborador encontrado" text="Ajuste a busca ou o filtro." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground"><tr className="border-b"><th className="py-2 pr-3 font-semibold">Nome</th><th className="pr-3 font-semibold">Acesso no aplicativo</th><th className="pr-3 font-semibold">Situação</th><th className="pr-3 font-semibold">Rotas atribuídas</th><th className="text-right font-semibold">Ações</th></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-3 pr-3 font-semibold">{c.name}<span className="block text-xs font-normal text-muted-foreground">{c.phone}</span></td>
                    <td className="pr-3"><span className="block font-medium">Login: {c.matricula}</span><span className="block text-xs text-muted-foreground">Senha padrão: 123456</span></td>
                    <td className="pr-3">{c.status === "ativo" ? <Pill tone="success" icon={CheckCircle2}>Ativo</Pill> : <Pill tone="muted" icon={Ban}>Inativo</Pill>}</td>
                    <td className="pr-3">{routesOf(c.id).map((r) => r.code).join(", ") || <span className="text-muted-foreground">Nenhuma</span>}</td>
                    <td className="py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => { setErrors({}); setForm({ ...c }); }} aria-label={`Editar ${c.name}`}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => { toggleCollaborator(c.id); toast.success(c.status === "ativo" ? `${c.name} desativado(a)` : `${c.name} reativado(a)`); }} aria-label={c.status === "ativo" ? `Desativar ${c.name}` : `Reativar ${c.name}`}><Power className="h-4 w-4" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDel({ ...c, hasHistory: hasCollaboratorHistory(state, c.id) })} aria-label={`Excluir ${c.name}`}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Editar colaborador" : "Novo colaborador"}</DialogTitle><DialogDescription>Login no aplicativo: matrícula. Senha padrão: 123456. Somente colaboradores ativos podem acessar. Este cadastro ainda usa dados demonstrativos até a conexão com o banco compartilhado.</DialogDescription></DialogHeader>
          {form && (
            <div className="space-y-4">
              <Field label="Nome completo" id="f-name" error={errors.name}><input id="f-name" aria-invalid={!!errors.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Matrícula" id="f-mat" error={errors.matricula} hint="Formato XX-0000"><input id="f-mat" aria-invalid={!!errors.matricula} maxLength={8} className={inputCls} value={form.matricula} onChange={(e) => setForm({ ...form, matricula: formatRegistration(e.target.value) })} /></Field>
              <Field label="Telefone de contato (opcional)" id="f-tel" error={errors.phone}><input id="f-tel" type="tel" inputMode="tel" maxLength={15} aria-invalid={!!errors.phone} className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })} /></Field>
              <Field label="Situação" id="f-st"><select id="f-st" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as CollabStatus })}><option value="ativo">Ativo</option><option value="inativo">Inativo</option></select></Field>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Excluir {confirmDel?.name}?</DialogTitle>
            <DialogDescription>{confirmDel?.hasHistory ? "Este colaborador possui histórico de execuções vinculado. Para preservar a rastreabilidade, a exclusão não é permitida — desative a conta." : "Este cadastro não possui histórico vinculado e pode ser removido."}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDel(null)}>Cancelar</Button>
            {confirmDel?.hasHistory
              ? <Button onClick={() => { if (confirmDel.status === "ativo") toggleCollaborator(confirmDel.id); toast.success("Conta desativada; histórico preservado"); setConfirmDel(null); }}>Desativar conta</Button>
              : <Button variant="destructive" onClick={() => { if (!confirmDel) return; deleteCollaborator(confirmDel.id); toast.success("Cadastro removido"); setConfirmDel(null); }}>Excluir</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
