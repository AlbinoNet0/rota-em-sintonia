CREATE OR REPLACE FUNCTION public.my_collaborator_id()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT ca.collaborator_id
  FROM public.collaborator_accounts ca
  JOIN public.collaborators c ON c.id = ca.collaborator_id
  WHERE ca.user_id = auth.uid() AND c.status = 'ativo'
    AND public.account_mfa_satisfied()
$$;
REVOKE ALL ON FUNCTION public.my_collaborator_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_collaborator_id() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_link_collaborator(_user_id uuid, _collaborator_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE existing_collaborator text; existing_user uuid; collaborator_status text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'Forbidden'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text, 0));
  IF _collaborator_id IS NULL THEN
    DELETE FROM public.collaborator_accounts WHERE user_id = _user_id;
    INSERT INTO public.security_events(actor_id, event) VALUES (auth.uid(), 'collaborator_unlinked');
    RETURN;
  END IF;
  SELECT status INTO collaborator_status FROM public.collaborators WHERE id = _collaborator_id FOR UPDATE;
  IF collaborator_status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Inactive or unknown collaborator'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN RAISE EXCEPTION 'Unknown account'; END IF;
  IF public.has_role(_user_id, 'admin') THEN RAISE EXCEPTION 'Administrator cannot be linked'; END IF;
  SELECT collaborator_id INTO existing_collaborator FROM public.collaborator_accounts WHERE user_id = _user_id;
  SELECT user_id INTO existing_user FROM public.collaborator_accounts WHERE collaborator_id = _collaborator_id;
  IF existing_collaborator IS NOT NULL AND existing_collaborator <> _collaborator_id THEN RAISE EXCEPTION 'Account already linked'; END IF;
  IF existing_user IS NOT NULL AND existing_user <> _user_id THEN RAISE EXCEPTION 'Collaborator already linked'; END IF;
  IF existing_collaborator = _collaborator_id THEN RETURN; END IF;
  INSERT INTO public.collaborator_accounts(user_id, collaborator_id, linked_by) VALUES (_user_id, _collaborator_id, auth.uid());
  INSERT INTO public.security_events(actor_id, event) VALUES (auth.uid(), 'collaborator_linked');
END $$;
REVOKE ALL ON FUNCTION public.admin_link_collaborator(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_link_collaborator(uuid, text) TO authenticated;