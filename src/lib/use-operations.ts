import { useEffect } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { loadOperations } from "./operations.functions";
import { createRateLimitedRefresh } from "./realtime-refresh";
import type { OperationsData } from "./operations-mapping";

export const OPERATIONS_KEY = ["operations"] as const;
const empty: OperationsData = {
  collaborators: [],
  vehicles: [],
  routes: [],
  events: [],
  changes: [],
};

export function useOperations() {
  const fetchOps = useServerFn(loadOperations);
  const queryClient = useQueryClient();
  const query = useQuery(
    queryOptions({
      queryKey: OPERATIONS_KEY,
      queryFn: () => fetchOps(),
      staleTime: 30_000,
      refetchInterval: 120_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: false,
      retry: 1,
    }),
  );
  return {
    data: query.data ?? empty,
    loading: query.isLoading,
    error: query.error ? "Não foi possível carregar a base operacional." : null,
    refresh: () => queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY }),
  };
}

/** Keep one realtime subscription alive for the whole admin area. */
export function useOperationsRealtime() {
  const queryClient = useQueryClient();
  useEffect(() => {
    // Bursts of route updates must not cause overlapping refetch storms.
    const refreshGate = createRateLimitedRefresh(() => {
      void queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY });
    });
    const channel = supabase.channel("admin-operations");
    for (const table of ["route_events", "routes", "route_changes"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () =>
        refreshGate.notify(),
      );
    }
    channel.subscribe();
    return () => {
      refreshGate.dispose();
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
