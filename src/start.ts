import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const kind = message.startsWith("SERVICE_UNAVAILABLE:")
      ? "SERVICE_UNAVAILABLE"
      : message.startsWith("AUTHORIZATION:")
        ? "AUTHORIZATION"
        : message.startsWith("AUTHENTICATION:") || message.startsWith("Unauthorized")
          ? "AUTHENTICATION"
          : error instanceof Error && error.name === "ZodError"
            ? "VALIDATION"
            : "INTERNAL";
    const status =
      kind === "SERVICE_UNAVAILABLE"
        ? 503
        : kind === "AUTHORIZATION"
          ? 403
          : kind === "AUTHENTICATION"
            ? 401
            : kind === "VALIDATION"
              ? 400
              : 500;
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    if (status < 500 || status === 503)
      return Response.json(
        {
          ok: false,
          error: {
            code: kind,
            message:
              kind === "VALIDATION"
                ? "Confira os dados informados."
                : kind === "AUTHENTICATION"
                  ? "Entre novamente para continuar."
                  : kind === "SERVICE_UNAVAILABLE"
                    ? "Não foi possível verificar sua sessão agora. Tente novamente."
                    : "Acesso não autorizado.",
          },
        },
        {
          status,
          headers: {
            "cache-control": "no-store",
            ...(status === 503 ? { "retry-after": "3" } : {}),
          },
        },
      );
    console.error("Application request failed", { code: kind });
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
