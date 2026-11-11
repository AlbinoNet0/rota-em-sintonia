import type { Json } from "@/integrations/supabase/types";
export async function auditAccess(
  actor: string,
  event: string,
  target: string | null,
  collaborator: string | null,
  result: string,
  details: Json = {},
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.rpc("record_access_audit", {
    _actor: actor,
    _event: event,
    ...(target ? { _target_user: target } : {}),
    ...(collaborator ? { _collaborator: collaborator } : {}),
    _result: result,
    _details: details,
  });
  return !error;
}
