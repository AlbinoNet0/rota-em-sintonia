import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  Search,
  Pencil,
  Power,
  Trash2,
  CheckCircle2,
  Ban,
  KeyRound,
  LoaderCircle,
  Copy,
} from "lucide-react";
import {
  listCollaborators,
  saveCollaborator,
  removeCollaborator,
  provisionMobileAccess,
} from "@/lib/collaborators.functions";
import { toast } from "sonner";
import { formatPhone, isValidPhone } from "@/lib/registration-rules";
import type { Collaborator, CollabStatus } from "@/lib/store";
import { useOperations } from "@/lib/use-operations";
import { PageHeader, Field, inputCls } from "@/components/admin-ui";
import { Pill, EmptyState } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/admin/colaboradores")({
  head: () => ({
    meta: [
      { title: "Colaboradores — Painel administrativo" },
      {
        name: "description",
        content: "Cadastro e situação dos colaboradores que executam as rotas.",
      },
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
  const { data: operations, loading: operationsLoading } = useOperations();
  const [collaborators, setCollaborators] = useState<Collaborator[]>(operations.collaborators);
  const [mobileAccessByCollaborator, setMobileAccessByCollaborator] = useState<Record<string, boolean>>({});
  const [mobileAccessLoaded, setMobileAccessLoaded] = useState(false);
  const [mobileAccessLoadFailed, setMobileAccessLoadFailed] = useState(false);
  useEffect(() => {
    setCollaborators(operations.collaborators);
  }, [operations.collaborators]);
  const [busy, setBusy] = useState(false);
  const [provisioningId, setProvisioningId] = useState<string | null>(null);
  const read = useServerFn(listCollaborators);
  const persist = useServerFn(saveCollaborator);
  const remove = useServerFn(removeCollaborator);
  const provision = useServerFn(provisionMobileAccess);
  const reload = async () => {
    const rows = await read();
    setCollaborators(rows);
    setMobileAccessByCollaborator(
      Object.fromEntries(rows.map((row) => [row.id, row.mobileAccessReady])),
    );
    setMobileAccessLoaded(true);
    setMobileAccessLoadFailed(false);
  };

  useEffect(() => {
    let active = true;
    read()
      .then((rows) => {
        if (!active) return;
        setCollaborators(rows);
        setMobileAccessByCollaborator(
          Object.fromEntries(rows.map((row) => [row.id, row.mobileAccessReady])),
        );
        setMobileAccessLoaded(true);
      })
      .catch(() => {
        if (active) {
          setMobileAccessLoaded(true);
          setMobileAccessLoadFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [read]);
  const toggleCollaborator = async (id: string) => {
    const collaborator = collaborators.find((c) => c.id === id);
    if (!collaborator) return;
    setBusy(true);
    try {
      const result = await persist({
        data: {
          id,
          name: collaborator.name,
          matricula: collaborator.matricula,
          phone: collaborator.phone,
          status: collaborator.status === "ativo" ? "inativo" : "ativo",
        },
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      await reload();
      if (result.accessProvisioned === false) toast.error(result.message);
      else toast.success(result.message);
    } catch {
      toast.error("Não foi possível alterar a situação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"todos" | CollabStatus>("todos");
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [confirmDel, setConfirmDel] = useState<Collaborator | null>(null);
  const [accessCredentials, setAccessCredentials] = useState<{
    matricula: string;
    temporaryPassword: string;
  } | null>(null);

  const list = collaborators.filter(
    (c) =>
      (filter === "todos" || c.status === filter) &&
      (c.name + c.matricula).toLowerCase().includes(q.toLowerCase()),
  );
  const routesOf = (id: string) =>
    operations.routes.filter((r) => r.collaboratorId === id && r.status !== "finalizada" && r.status !== "incompleta");

  const save = async () => {
    if (!form) return;
    const e: { name?: string; phone?: string } = {};
    if (form.name.trim().length < 3) e.name = "Informe o nome completo (mín. 3 caracteres).";
    if (!isValidPhone(form.phone))
      e.phone = "Informe DDD e telefone com 10 ou 11 dígitos, ou deixe em branco.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const result = await persist({
        data: {
          ...(form.id ? { id: form.id, matricula: form.matricula } : {}),
          name: form.name.trim(),
          phone: formatPhone(form.phone),
          status: form.status,
        },
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if ("temporaryPassword" in result && result.temporaryPassword && result.matricula) {
        setAccessCredentials({
          matricula: result.matricula,
          temporaryPassword: result.temporaryPassword,
        });
      }
      if (result.accessProvisioned === false) toast.error(result.message);
      else toast.success(result.message);
      setForm(null);
      try {
        await reload();
      } catch {
        setMobileAccessLoaded(true);
        setMobileAccessLoadFailed(true);
        toast.error("Cadastro salvo, mas o painel não conseguiu atualizar a situação agora.");
      }
    } catch {
      toast.error("Não foi possível salvar. Confira os dados e tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Colaboradores"
        subtitle={
          <span className="flex items-center gap-2">
            Contas individuais de quem executa as rotas
          </span>
        }
        actions={
          <Button
            disabled={busy || !!provisioningId}
            onClick={() => {
              setErrors({});
              setForm({ name: "", matricula: "", phone: "", status: "ativo" });
            }}
          >
            <Plus className="h-4 w-4" />
            Novo colaborador
          </Button>
        }
      />

      <p className="mb-4 text-sm text-muted-foreground">
        A matrícula é gerada automaticamente no formato OP-WXYZ (W de 1 a 9), por exemplo OP-1057. Apenas colaboradores ativos com vínculo pronto recebem acesso ao APK. O app lista somente as rotas atribuídas ao colaborador e sincroniza os eventos pelo banco compartilhado. No APK, use a matrícula completa com hífen e a senha temporária exibida ao criar ou repor o acesso.
      </p>

      <div className="card-surface p-4">
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative min-w-60 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <label htmlFor="busca" className="sr-only">
              Buscar colaborador
            </label>
            <input
              id="busca"
              className={inputCls + " pl-9"}
              placeholder="Buscar por nome ou matrícula"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <label htmlFor="fs" className="sr-only">
            Filtrar situação
          </label>
          <select
            id="fs"
            className={inputCls + " w-auto"}
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            <option value="todos">Todas as situações</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
          </select>
        </div>
        {list.length === 0 && operationsLoading ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">Carregando colaboradores…</p>
        ) : list.length === 0 ? (
          <EmptyState title="Nenhum colaborador encontrado" text="Ajuste a busca ou o filtro." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-semibold">Nome</th>
                  <th className="pr-3 font-semibold">Matrícula</th>
                  <th className="pr-3 font-semibold">Situação</th>
                  <th className="pr-3 font-semibold">Acesso no APK</th>
                  <th className="pr-3 font-semibold">Rotas atribuídas</th>
                  <th className="text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="py-3 pr-3 font-semibold">
                      {c.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {c.phone}
                      </span>
                    </td>
                    <td className="pr-3">{c.matricula}</td>
                    <td className="pr-3">
                      {c.status === "ativo" ? (
                        <Pill tone="success" icon={CheckCircle2}>
                          Ativo
                        </Pill>
                      ) : (
                        <Pill tone="muted" icon={Ban}>
                          Inativo
                        </Pill>
                      )}
                    </td>
                    <td className="pr-3">
                      {c.status !== "ativo" ? (
                        <Pill tone="muted" icon={Ban}>Bloqueado</Pill>
                      ) : mobileAccessLoadFailed ? (
                        <span className="text-muted-foreground">Indisponível</span>
                      ) : !mobileAccessLoaded ? (
                        <span className="text-muted-foreground">Verificando…</span>
                      ) : mobileAccessByCollaborator[c.id] ? (
                        <Pill tone="success" icon={CheckCircle2}>Pronto</Pill>
                      ) : (
                        <Pill tone="muted" icon={KeyRound}>Pendente</Pill>
                      )}
                    </td>
                    <td className="pr-3">
                      {routesOf(c.id)
                        .map((r) => r.code)
                        .join(", ") || <span className="text-muted-foreground">Nenhuma</span>}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={c.status !== "ativo" || busy || !!provisioningId}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Criar ou repor o acesso de ${c.name}? Uma nova senha temporária será gerada e exibida uma única vez.`,
                              )
                            )
                              return;
                            setProvisioningId(c.id);
                            try {
                              const result = await provision({ data: { collaboratorId: c.id } });
                              if (result.ok) {
                                if (result.temporaryPassword) {
                                  setAccessCredentials({
                                    matricula: result.matricula,
                                    temporaryPassword: result.temporaryPassword,
                                  });
                                }
                                toast.success(result.message);
                                try {
                                  await reload();
                                } catch {
                                  setMobileAccessLoaded(true);
                                  setMobileAccessLoadFailed(true);
                                  toast.error("Acesso criado, mas o painel não conseguiu atualizar a situação agora.");
                                }
                              } else toast.error(result.message);
                            } catch {
                              toast.error(
                                "Não foi possível preparar o acesso móvel. Confirme sua permissão e tente novamente.",
                              );
                            } finally {
                              setProvisioningId(null);
                            }
                          }}
                        >
                          {provisioningId === c.id ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <KeyRound className="h-4 w-4" />
                          )}
                          Criar/Repor acesso móvel
                        </Button>
                        <Button
                          disabled={busy || !!provisioningId}
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setErrors({});
                            setForm({
                              id: c.id,
                              name: c.name,
                              matricula: c.matricula,
                              phone: c.phone,
                              status: c.status,
                            });
                          }}
                          aria-label={`Editar ${c.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          disabled={busy || !!provisioningId}
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleCollaborator(c.id)}
                          aria-label={
                            c.status === "ativo" ? `Desativar ${c.name}` : `Reativar ${c.name}`
                          }
                        >
                          <Power className="h-4 w-4" />
                        </Button>
                        <Button
                          disabled={busy || !!provisioningId}
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmDel({
                              ...c,
                              hasHistory: c.hasHistory,
                            })
                          }
                          aria-label={`Excluir ${c.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={!!accessCredentials} onOpenChange={(open) => !open && setAccessCredentials(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Acesso móvel pronto</DialogTitle>
            <DialogDescription>
              Copie estes dados e entregue ao colaborador. A senha aparece só agora; se ela for perdida, use Criar/Repor acesso móvel para gerar outra.
            </DialogDescription>
          </DialogHeader>
          {accessCredentials && (
            <div className="space-y-4">
              <p className="text-sm">
                Matrícula: <strong>{accessCredentials.matricula}</strong>
              </p>
              <div className="space-y-2">
                <label htmlFor="mobile-temporary-password" className="text-sm font-medium">
                  Senha temporária
                </label>
                <input
                  id="mobile-temporary-password"
                  aria-label="Senha temporária do acesso móvel"
                  className={inputCls + " font-mono"}
                  value={accessCredentials.temporaryPassword}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!accessCredentials}
              onClick={async () => {
                if (!accessCredentials) return;
                try {
                  await navigator.clipboard.writeText(accessCredentials.temporaryPassword);
                  toast.success("Senha temporária copiada.");
                } catch {
                  toast.error("Não foi possível copiar; selecione a senha e copie manualmente.");
                }
              }}
            >
              <Copy className="h-4 w-4" />
              Copiar senha
            </Button>
            <Button onClick={() => setAccessCredentials(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar colaborador" : "Novo colaborador"}</DialogTitle>
            <DialogDescription>
              A matrícula é gerada automaticamente ao salvar. Colaboradores ativos recebem acesso móvel; inativos não podem entrar.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <Field label="Nome completo" id="f-name" error={errors.name}>
                <input
                  id="f-name"
                  aria-invalid={!!errors.name}
                  className={inputCls}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              {form.id ? (
                <Field label="Matrícula" id="f-mat" hint="Gerada no cadastro e não editável">
                  <input id="f-mat" className={inputCls} value={form.matricula} readOnly />
                </Field>
              ) : (
                <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                  A matrícula será gerada automaticamente no padrão OP-WXYZ, com o primeiro dígito de 1 a 9.
                </p>
              )}
              <Field label="Telefone de contato (opcional)" id="f-tel" error={errors.phone}>
                <input
                  id="f-tel"
                  type="tel"
                  inputMode="tel"
                  maxLength={15}
                  aria-invalid={!!errors.phone}
                  className={inputCls}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })}
                />
              </Field>
              <Field label="Situação" id="f-st">
                <select
                  id="f-st"
                  className={inputCls}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as CollabStatus })}
                >
                  <option value="ativo">Ativo</option>
                  <option value="inativo">Inativo</option>
                </select>
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button disabled={busy} variant="outline" onClick={() => setForm(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={save}>
              {busy ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {confirmDel?.name}?</DialogTitle>
            <DialogDescription>
              {confirmDel?.hasHistory
                ? "Este colaborador possui histórico de execuções vinculado. Para preservar a rastreabilidade, a exclusão não é permitida — desative a conta."
                : "Este cadastro não possui histórico vinculado e pode ser removido."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDel(null)}>
              Cancelar
            </Button>
            {confirmDel?.hasHistory ? (
              <Button
                disabled={busy}
                onClick={async () => {
                  if (confirmDel.status === "ativo") await toggleCollaborator(confirmDel.id);
                  setConfirmDel(null);
                }}
              >
                Desativar conta
              </Button>
            ) : (
              <Button
                disabled={busy}
                variant="destructive"
                onClick={async () => {
                  if (!confirmDel) return;
                  setBusy(true);
                  try {
                    const result = await remove({ data: { collaboratorId: confirmDel.id } });
                    if (!result.ok) {
                      toast.error(result.message);
                      return;
                    }
                    await reload();
                    toast.success("Cadastro removido");
                    setConfirmDel(null);
                  } catch {
                    toast.error("Não foi possível remover o cadastro.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Excluir
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
