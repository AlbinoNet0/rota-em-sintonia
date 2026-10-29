CREATE TABLE public.prototype_workspaces (
 user_id uuid PRIMARY KEY,
 payload jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.prototype_workspaces TO authenticated;
GRANT ALL ON public.prototype_workspaces TO service_role;
ALTER TABLE public.prototype_workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own prototype" ON public.prototype_workspaces FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Create own prototype" ON public.prototype_workspaces FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Update own prototype" ON public.prototype_workspaces FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE OR REPLACE FUNCTION public.save_prototype_workspace(_payload jsonb, _expected_revision integer)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE next_revision integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
 IF octet_length(_payload::text) > 2000000 THEN RAISE EXCEPTION 'Workspace too large'; END IF;
 IF _expected_revision = 0 THEN
  INSERT INTO public.prototype_workspaces(user_id, payload) VALUES (auth.uid(), _payload)
  ON CONFLICT (user_id) DO NOTHING RETURNING revision INTO next_revision;
 ELSE
  UPDATE public.prototype_workspaces SET payload = _payload, revision = revision + 1, updated_at = now()
  WHERE user_id = auth.uid() AND revision = _expected_revision RETURNING revision INTO next_revision;
 END IF;
 IF next_revision IS NULL THEN RAISE EXCEPTION 'Conflict: reload workspace'; END IF;
 RETURN next_revision;
END;
$$;
REVOKE ALL ON FUNCTION public.save_prototype_workspace(jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_prototype_workspace(jsonb, integer) TO authenticated;