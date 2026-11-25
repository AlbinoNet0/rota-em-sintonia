import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { TEMPORARY_AUTH_MESSAGE, verifyBrowserUserForNavigation } from "@/lib/auth-failure";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const auth = await verifyBrowserUserForNavigation(() => supabase.auth.getUser());
    if (auth.kind === "unauthenticated") throw redirect({ to: "/auth" });
    if (auth.kind === "temporarily_unavailable") throw new Error(TEMPORARY_AUTH_MESSAGE);
    return { user: auth.user };
  },
  component: Outlet,
});
