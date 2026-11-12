import { useEffect } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { loadOperations } from "./operations.functions";
import type { OperationsData } from "./operations-mapping";

export const OPERATIONS_KEY = ["operations"] as const;
const empty: OperationsData = { collaborators: [], vehicles: [], routes: [], events: [], changes: [] };

export function useOperations() {
  const fetchOps = useServerFn(loadOperations);
  const queryClient = useQueryClient();
  const query = useQuery(
    queryOptions({
      queryKey: OPERATIONS_KEY,
      queryFn: () => fetchOps(),
      staleTime: 30_000,
      refetchInterval: 60_000,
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
    // A single route edit can update several tables in rapid succession.
    // Coalesce Realtime notifications rather than refetching for each row.
    let invalidationTimer: ReturnType<typeof setTimeout> | undefined;
    const invalidate = () => {
      if (invalidationTimer) clearTimeout(invalidationTimer);
      invalidationTimer = setTimeout(() => {
        invalidationTimer = undefined;
        void queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY });
      }, 250);
    };
    const channel = supabase.channel("admin-operations");
    for (const table of ["route_events", "routes", "route_changes"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, invalidate);
    }
    channel.subscribe();
    return () => {
      if (invalidationTimer) clearTimeout(invalidationTimer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
