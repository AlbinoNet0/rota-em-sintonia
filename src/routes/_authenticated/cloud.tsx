import { createFileRoute, Link, useNavigate, redirect } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Cloud, Download, Upload, LogOut, Monitor } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { readWorkspace, saveWorkspace } from "@/lib/workspace.functions";
import { readAccountAccess } from "@/lib/accounts.functions";
import { workspaceSchema } from "@/lib/workspace-schema";
import { StoreProvider, useStore, fmtDateTime } from "@/lib/store";
import { pageHead } from "@/lib/page-head";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

const options = (userId: string) =>
  queryOptions({
    queryKey: ["cloud-workspace", userId],
    queryFn: () => readWorkspace(),
    staleTime: 0,
  });
export const Route = createFileRoute("/_authenticated/cloud")({
  head: () => pageHead("Meus dados na nuvem", "Dados privados salvos na conta do Lovable Cloud."),
  beforeLoad: async () => {
    const access = await readAccountAccess();
    if (access.mfaRequired) throw redirect({ to: "/security" });
    return { accountAccess: access };
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(options(context.user.id)),
  component: CloudWorkspacePage,
});

function CloudWorkspacePage() {
  return (
    <StoreProvider>
      <CloudWorkspace />
    </StoreProvider>
  );
}

function CloudWorkspace() {
  const { user, queryClient, accountAccess } = Route.useRouteContext();
  const { data } = useSuspenseQuery(options(user.id));
  const { state, replaceState, reset } = useStore();
  const save = useServerFn(saveWorkspace);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [confirmLoad, setConfirmLoad] = useState(false);
  async function saveCurrent() {
    setBusy(true);
    try {
      const parsed = workspaceSchema.safeParse(state);
      if (!parsed.success) {
        toast.error("Confira os cadastros: há dados inválidos ou fora dos limites.");
        return;
      }
      await save({ data: { state: parsed.data, revision: data?.revision ?? 0 } });
      await queryClient.invalidateQueries({ queryKey: ["cloud-workspace", user.id] });
      toast.success("Cópia dos dados salva no Lovable Cloud");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível salvar; dados locais mantidos.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Não foi possível sair. Tente novamente.");
      setBusy(false);
      return;
    }
    reset();
    await navigate({ to: "/auth", replace: true });
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-6">
        <div>
          <Cloud className="mb-3 h-9 w-9 text-primary" />
          <h1 className="text-3xl font-bold">Meus dados na nuvem</h1>
          <p className="mt-2 break-all text-sm text-muted-foreground">{user.email}</p>
        </div>
        <Button variant="outline" disabled={busy} onClick={signOut}>
          <LogOut />
          Sair da conta
        </Button>
      </div>
      <dl className="grid gap-6 border-b py-6 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">Cópia no Cloud</dt>
          <dd className="mt-1 font-semibold">
            {data ? `Versão ${data.revision}` : "Ainda não salva"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Último salvamento</dt>
          <dd className="mt-1 font-semibold">{fmtDateTime(data?.updatedAt)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Dados neste navegador</dt>
          <dd className="mt-1 font-semibold">
            {state.routes.length} rotas · {state.collaborators.length} colaboradores
          </dd>
        </div>
      </dl>
      <div className="my-6 flex flex-wrap gap-3">
        <Button disabled={busy} onClick={saveCurrent}>
          <Upload />
          {busy ? "Aguarde…" : "Salvar cópia no Cloud"}
        </Button>
        <Button variant="outline" disabled={busy || !data} onClick={() => setConfirmLoad(true)}>
          <Download />
          Carregar cópia do Cloud
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Cópia privada desta conta. As confirmações de execução continuam simuladas; não há
        compartilhamento entre contas.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        {accountAccess.isAdmin && (
          <Button asChild variant="secondary">
            <Link to="/admin">
              <Monitor />
              Administração
            </Link>
          </Button>
        )}
        <Button asChild variant="secondary">
          <Link to="/security">Segurança da conta</Link>
        </Button>
      </div>
      <Dialog open={confirmLoad} onOpenChange={setConfirmLoad}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Carregar cópia do Cloud?</DialogTitle>
            <DialogDescription>
              Os dados atuais deste navegador serão substituídos pela cópia salva nesta conta,
              incluindo registros locais. Salve antes se quiser preservá-los.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmLoad(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                if (data) {
                  replaceState(data.state);
                  toast.success("Cópia do Cloud carregada neste navegador");
                }
                setConfirmLoad(false);
              }}
            >
              Carregar cópia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
