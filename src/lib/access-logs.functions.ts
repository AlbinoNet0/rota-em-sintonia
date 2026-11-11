import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { requireAdministrator, requireVerifiedAccount } from "./account-security";
import { accessLogFilterSchema, accessLogResponseSchema } from "./access-log-schema";
export const listAccessLogs = createServerFn({ method: "POST" })
  .middleware([requireAdministrator])
  .inputValidator((input: unknown) => accessLogFilterSchema.parse(input))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "no-store");
    const result = await context.supabase.rpc("admin_access_logs", {
      _page: data.page,
      _search: data.search,
      _event: data.event,
      _result: data.result,
      ...(data.from ? { _from: data.from } : {}),
      ...(data.to ? { _to: data.to } : {}),
    });
    if (result.error) throw new Error("Não foi possível consultar os logs.");
    return accessLogResponseSchema.parse(result.data);
  });
export const requestLogoutAudit = createServerFn({ method: "POST" })
  .middleware([requireVerifiedAccount])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.rpc("record_verified_access", { _logout: true });
    return { recorded: !error };
  });
