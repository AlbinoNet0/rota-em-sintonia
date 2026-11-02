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
    queryOptions({ queryKey: OPERATIONS_KEY, queryFn: () => fetchOps(), refetchInterval: 30_000 }),
  );
  useEffect(() => {
    const invalidate = () => queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY });
    const channel = supabase.channel(`ops-${Math.random().toString(36).slice(2)}`);
    for (const table of ["route_events", "routes", "route_changes"])
      channel.on("postgres_changes", { event: "*", schema: "public", table }, invalidate);
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
  return {
    data: query.data ?? empty,
    loading: query.isLoading,
    error: query.error ? "Não foi possível carregar a base operacional." : null,
    refresh: () => queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY }),
  };
}
