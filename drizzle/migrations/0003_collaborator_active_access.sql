CREATE OR REPLACE FUNCTION public.my_collaborator_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ca.collaborator_id
  FROM public.collaborator_accounts AS ca
  JOIN public.collaborators AS c ON c.id = ca.collaborator_id
  WHERE ca.user_id = auth.uid()
    AND c.status = 'ativo'
    AND public.account_mfa_satisfied()
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.my_collaborator_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_collaborator_id() TO authenticated;
