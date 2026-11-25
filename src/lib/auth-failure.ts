import type { User } from "@supabase/supabase-js";

/** Classify authentication errors without mistaking an outage for an expired login. */
export type AuthFailureKind = "unauthenticated" | "temporarily_unavailable";

const INVALID_SESSION_CODES = new Set([
  "session_not_found",
  "session_expired",
  "invalid_token",
  "invalid_jwt",
  "bad_jwt",
  "invalid_credentials",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "invalid_refresh_token",
  "user_not_found",
  "user_banned",
]);

export function classifyAuthFailure(error: unknown): AuthFailureKind {
  if (typeof error !== "object" || error === null) return "temporarily_unavailable";
  const record = error as Record<string, unknown>;
  const status = typeof record["status"] === "number" ? record["status"] : undefined;
  const code = typeof record["code"] === "string" ? record["code"].toLowerCase() : "";
  const name = typeof record["name"] === "string" ? record["name"] : "";

  if (status === 401 || status === 403 || INVALID_SESSION_CODES.has(code)) {
    return "unauthenticated";
  }
  if (
    name === "AuthSessionMissingError" ||
    name === "AuthInvalidJwtError" ||
    name === "AuthInvalidTokenResponseError"
  ) {
    return "unauthenticated";
  }
  // HTTP 429/5xx, timeouts, fetch errors, and unrecognized errors are not
  // proof that the user's session was revoked. Fail closed, but allow retry.
  return "temporarily_unavailable";
}

export type BrowserAuthCheck =
  | { kind: "authenticated"; user: User }
  | { kind: "unauthenticated" }
  | { kind: "temporarily_unavailable" };

/** Only a successful getUser() response can grant protected-route access. */
export async function verifyBrowserUser(
  getUser: () => Promise<{ data: { user: User | null }; error: unknown }>,
): Promise<BrowserAuthCheck> {
  try {
    const { data, error } = await getUser();
    if (error) return { kind: classifyAuthFailure(error) };
    if (!data?.user) return { kind: "unauthenticated" };
    return { kind: "authenticated", user: data.user };
  } catch {
    return { kind: "temporarily_unavailable" };
  }
}

export const TEMPORARY_AUTH_MESSAGE =
  "Não foi possível verificar sua sessão agora. Confira a conexão e tente novamente. Sua conta não foi desconectada.";


/**
 * Navigation-only microcache. Every successful entry was verified by the
 * Auth server; protected data and mutations STILL require server authorization.
 * Never cache failures, and invalidate this cache when auth state changes.
 */
let verifiedNavigation: { check: BrowserAuthCheck; expiresAt: number } | null = null;
let pendingNavigation: Promise<BrowserAuthCheck> | null = null;
let navigationGeneration = 0;
const NAVIGATION_AUTH_TTL_MS = 12_000;

export function clearBrowserAuthNavigationCache(): void {
  navigationGeneration++;
  verifiedNavigation = null;
  pendingNavigation = null;
}

export async function verifyBrowserUserForNavigation(
  getUser: () => Promise<{ data: { user: User | null }; error: unknown }>,
): Promise<BrowserAuthCheck> {
  if (verifiedNavigation && verifiedNavigation.expiresAt > Date.now()) {
    return verifiedNavigation.check;
  }
  if (pendingNavigation) return pendingNavigation;

  const generation = navigationGeneration;
  const verification = verifyBrowserUser(getUser).then((check) => {
    if (generation !== navigationGeneration) {
      // A sign-in/sign-out occurred while we were checking the old session.
      return { kind: "temporarily_unavailable" } as BrowserAuthCheck;
    }
    if (check.kind === "authenticated") {
      verifiedNavigation = {
        check,
        expiresAt: Date.now() + NAVIGATION_AUTH_TTL_MS,
      };
    }
    return check;
  });
  pendingNavigation = verification;
  try {
    return await verification;
  } finally {
    if (pendingNavigation === verification) pendingNavigation = null;
  }
}
