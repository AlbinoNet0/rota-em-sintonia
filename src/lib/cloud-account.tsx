import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { clearBrowserAuthNavigationCache } from "@/lib/auth-failure";

const AccountContext = createContext<{ user: User | null }>({ user: null });
export function CloudAccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    let active = true;
    let identity: string | null = null;
    let transitioned = false;
    void supabase.auth.getUser().then(({ data }) => {
      if (active && !transitioned) {
        identity = data.user?.id ?? null;
        setUser(data.user);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem("sgr-password-recovery", "1");
        return;
      }
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      transitioned = true;
      clearBrowserAuthNavigationCache();
      const nextIdentity = session?.user.id ?? null;
      if (identity !== nextIdentity || event === "SIGNED_OUT") {
        void queryClient.cancelQueries();
        queryClient.clear();
      }
      identity = nextIdentity;
      setUser(session?.user ?? null);
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router, queryClient]);
  return <AccountContext.Provider value={{ user }}>{children}</AccountContext.Provider>;
}
export const useCloudAccount = () => useContext(AccountContext);
