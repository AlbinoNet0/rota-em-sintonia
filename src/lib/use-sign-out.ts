import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useStore } from "@/lib/store";

export function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setMobile } = useStore();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut();
    if (error) return false;
    setMobile({ collaboratorId: undefined, loadedRoutes: [] });
    await navigate({ to: "/auth", replace: true });
    return true;
  };
}
