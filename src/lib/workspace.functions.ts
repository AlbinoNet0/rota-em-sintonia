import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSecondFactor } from "./account-security";
import { workspaceSchema } from "./workspace-schema";

export const readWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSecondFactor])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("prototype_workspaces")
      .select("payload, revision, updated_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível consultar os dados salvos.");
    return data
      ? {
          state: workspaceSchema.parse(data.payload),
          revision: data.revision,
          updatedAt: data.updated_at,
        }
      : null;
  });

export const saveWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSecondFactor])
  .inputValidator((input: unknown) =>
    z
      .object({ state: workspaceSchema, revision: z.number().int().nonnegative().max(2147483646) })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: revision, error } = await context.supabase.rpc("save_prototype_workspace", {
      _payload: data.state,
      _expected_revision: data.revision,
    });
    if (error) {
      if (error.message.includes("Conflict"))
        throw new Error(
          "Outra versão foi salva. Carregue a cópia do Cloud antes de salvar novamente.",
        );
      throw new Error("Não foi possível salvar. Seus dados locais foram mantidos.");
    }
    return { revision };
  });
