export type AccountAccess = { isAdmin: boolean; mfaRequired: boolean };
export type AccessDestination = "/security" | "/admin" | "/mobile";

export function destinationFor(access: AccountAccess): AccessDestination {
  if (access.mfaRequired) return "/security";
  return access.isAdmin ? "/admin" : "/mobile";
}

// Compatibilidade com chamadas anteriores, sem misturar regras de acesso e de dashboard.
export { overviewIndicators } from "@/features/dashboard/overview-indicators";
