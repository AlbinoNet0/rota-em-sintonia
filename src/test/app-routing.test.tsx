import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

                                                                                  
                                                                                    
describe("App routing", () => {
  it("protects every administrative surface under the account gate", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const path of ["/admin", "/admin/rotas", "/admin/rotas/r1", "/admin/colaboradores", "/admin/veiculos", "/admin/relatorios", "/admin/contas"]) {
      const matches = router.matchRoutes(path);
      expect(matches.some((m) => m.routeId === "/_authenticated")).toBe(true);
      expect(matches.some((m) => m.routeId === "/_authenticated/admin")).toBe(true);
    }
  });
  it("keeps login and recovery publicly reachable", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const path of ["/auth", "/reset-password"]) expect(router.matchRoutes(path).some((m) => m.routeId === "/_authenticated")).toBe(false);
  });
  it("keeps legacy mobile URLs behind the account gate", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/mobile").some((m) => m.routeId === "/_authenticated")).toBe(true);
  });
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
