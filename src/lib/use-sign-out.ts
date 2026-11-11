import { useServerFn } from "@tanstack/react-start";
import { requestLogoutAudit } from "./access-logs.functions";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";

export function useSignOut() {
  const auditLogout = useServerFn(requestLogoutAudit);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setMobile } = useStore();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    try {
      await auditLogout();
    } catch {
      /* Audit failure never blocks sign-out. */
    }
    const { error } = await supabase.auth.signOut();
    if (error) return false;
    setMobile({ collaboratorId: undefined, loadedRoutes: [] });
    await navigate({ to: "/auth", replace: true });
    return true;
  };
}
