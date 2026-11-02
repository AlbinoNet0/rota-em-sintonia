CREATE OR REPLACE FUNCTION public.admin_save_route(_id text, _code text, _name text, _points jsonb, _expected_version integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.routes; rid text; nv integer; p jsonb; i integer := 0; c text := upper(trim(_code)); n text := trim(_name);
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF c !~ '^[A-Z0-9][A-Z0-9-]{1,29}$' THEN RAISE EXCEPTION 'codigo_invalido' USING ERRCODE = '22023'; END IF;
  IF char_length(n) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'nome_invalido' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_points) <> 'array' OR jsonb_array_length(_points) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'pontos_invalidos' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_points) x WHERE coalesce(char_length(trim(x->>'name')),0) NOT BETWEEN 1 AND 120 OR coalesce(char_length(trim(x->>'address')),0) NOT BETWEEN 1 AND 200 OR coalesce(x->>'id','') !~ '^[A-Za-z0-9_-]{1,64}$')
    OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(_points) x) <> jsonb_array_length(_points) THEN
    RAISE EXCEPTION 'pontos_invalidos' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.routes WHERE upper(code) = c AND id IS DISTINCT FROM _id) THEN RAISE EXCEPTION 'codigo_duplicado' USING ERRCODE = '23505'; END IF;
  IF _id IS NULL THEN
    rid := 'r' || replace(gen_random_uuid()::text, '-', ''); nv := 1;
    INSERT INTO public.routes(id, code, name, status, version) VALUES (rid, c, n, 'disponivel', 1);
  ELSE
    SELECT * INTO r FROM public.routes WHERE id = _id FOR UPDATE;
    IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
    IF _expected_version IS NOT NULL AND r.version <> _expected_version THEN RAISE EXCEPTION 'versao_desatualizada' USING ERRCODE = '40001'; END IF;
    IF r.status NOT IN ('rascunho','disponivel','atribuida') OR EXISTS (SELECT 1 FROM public.route_events WHERE route_id = r.id) THEN RAISE EXCEPTION 'rota_nao_editavel' USING ERRCODE = '55000'; END IF;
    rid := r.id; nv := r.version + 1;
    UPDATE public.routes SET code = c, name = n, version = nv, status = CASE WHEN status = 'rascunho' THEN 'disponivel' ELSE status END, updated_at = now() WHERE id = rid;
  END IF;
  FOR p IN SELECT * FROM jsonb_array_elements(_points) LOOP
    i := i + 1;
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address) VALUES (p->>'id', rid, nv, i, trim(p->>'name'), trim(p->>'address'));
  END LOOP;
  RETURN jsonb_build_object('id', rid, 'version', nv);
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_route(_route_id text, _collaborator_id text, _vehicle_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.routes; st text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.routes WHERE id = _route_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF r.status NOT IN ('rascunho','disponivel','atribuida') OR EXISTS (SELECT 1 FROM public.route_events WHERE route_id = r.id) THEN RAISE EXCEPTION 'rota_nao_editavel' USING ERRCODE = '55000'; END IF;
  IF _collaborator_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.collaborators WHERE id = _collaborator_id AND status = 'ativo' FOR SHARE) THEN RAISE EXCEPTION 'colaborador_indisponivel' USING ERRCODE = '55000'; END IF;
  IF _vehicle_id IS NOT NULL AND _vehicle_id IS DISTINCT FROM r.vehicle_id AND NOT EXISTS (SELECT 1 FROM public.vehicles WHERE id = _vehicle_id AND status = 'disponivel' FOR SHARE) THEN RAISE EXCEPTION 'veiculo_indisponivel' USING ERRCODE = '55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = r.id AND route_version = r.version) THEN RAISE EXCEPTION 'rota_sem_pontos' USING ERRCODE = '55000'; END IF;
  st := CASE WHEN _collaborator_id IS NULL THEN 'disponivel' ELSE 'atribuida' END;
  UPDATE public.routes SET collaborator_id = _collaborator_id, vehicle_id = _vehicle_id, status = st, updated_at = now() WHERE id = r.id;
  RETURN jsonb_build_object('id', r.id, 'status', st);
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_save_route(text, text, text, jsonb, integer), public.admin_assign_route(text, text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_save_route(text, text, text, jsonb, integer), public.admin_assign_route(text, text, text) TO authenticated;