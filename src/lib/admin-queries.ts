import { queryOptions } from "@tanstack/react-query";
import { loadSubrouteAdminData } from "@/lib/subroutes.functions";

/** A single short-lived, server-authorized snapshot shared by the dashboard,
 * Routes and Units. Writes invalidate it immediately; no persistent cache.
 */
export const SUBROUTE_ADMIN_QUERY_KEY = ["admin-subroute-data"] as const;
export const subrouteAdminQueryOptions = () =>
  queryOptions({
    queryKey: SUBROUTE_ADMIN_QUERY_KEY,
    queryFn: () => loadSubrouteAdminData(),
    staleTime: 30_000,
    retry: 1,
  });
