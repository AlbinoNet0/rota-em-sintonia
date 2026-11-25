import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OperationsData } from "@/lib/operations-mapping";
import type { Route as OperationalRoute } from "@/lib/store";

const mock = vi.hoisted(() => ({
  state: {
    data: {
      collaborators: [],
      vehicles: [],
      routes: [],
      events: [],
      changes: [],
    } as OperationsData,
    loading: true,
    refresh: vi.fn(),
  },
  call: vi.fn(async () => []),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: { component: React.ComponentType }) => ({
    options: config,
    useParams: () => ({ id: "r1" }),
  }),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/admin/rotas">{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => mock.call }));
vi.mock("@/lib/use-operations", () => ({ useOperations: () => mock.state }));
vi.mock("@/lib/operations.functions", () => ({
  createRouteChange: {},
  closeRouteChange: {},
  loadRouteTrack: {},
}));
vi.mock("@/components/route-track-analysis", () => ({ RouteTrackAnalysis: () => null }));
vi.mock("@/components/point-editor", () => ({ PointEditor: () => null }));
import { Route } from "@/routes/_authenticated/admin.rotas.$id";

describe("route detail transition", () => {
  it("preserves hooks when loading, missing and loaded", () => {
    const Detail = Route.options.component!;
    const route: OperationalRoute = {
      id: "r1",
      code: "RT-1001",
      name: "Teste",
      status: "atribuida",
      points: [],
      version: 1,
    };
    const { rerender } = render(<Detail />);
    expect(screen.getByText("Carregando rota…")).toBeInTheDocument();
    mock.state.loading = false;
    rerender(<Detail />);
    expect(screen.getByText("Rota não encontrada")).toBeInTheDocument();
    mock.state.data.routes = [route];
    rerender(<Detail />);
    expect(screen.getByText("RT-1001 · Teste")).toBeInTheDocument();
    mock.state.data.routes = [];
    rerender(<Detail />);
    expect(screen.getByText("Rota não encontrada")).toBeInTheDocument();
  });
});
