-- Archive current route and vehicle records without deleting operational history.
ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS routes_archived_at_idx ON public.routes(archived_at);
CREATE INDEX IF NOT EXISTS vehicles_archived_at_idx ON public.vehicles(archived_at);

-- Clear the active lists while preserving route points, assignments, schedules, and events.
UPDATE public.routes SET archived_at = now() WHERE archived_at IS NULL;
UPDATE public.vehicles SET archived_at = now() WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION public.admin_set_route_archived(_route_id text, _archived boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  updated_id text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _archived IS NULL THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = '22023'; END IF;

  UPDATE public.routes
     SET archived_at = CASE WHEN _archived THEN coalesce(archived_at, now()) ELSE NULL END,
         archived_by = CASE WHEN _archived THEN auth.uid() ELSE NULL END,
         updated_at = now()
   WHERE id = _route_id
   RETURNING id INTO updated_id;
  IF updated_id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('id', updated_id, 'archived', _archived);
END $$;
REVOKE ALL ON FUNCTION public.admin_set_route_archived(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_route_archived(text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_vehicle_archived(_vehicle_id text, _archived boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  updated_id text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _archived IS NULL THEN RAISE EXCEPTION 'estado_invalido' USING ERRCODE = '22023'; END IF;

  UPDATE public.vehicles
     SET archived_at = CASE WHEN _archived THEN coalesce(archived_at, now()) ELSE NULL END,
         archived_by = CASE WHEN _archived THEN auth.uid() ELSE NULL END,
         updated_at = now()
   WHERE id = _vehicle_id
   RETURNING id INTO updated_id;
  IF updated_id IS NULL THEN RAISE EXCEPTION 'veiculo_inexistente' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('id', updated_id, 'archived', _archived);
END $$;
REVOKE ALL ON FUNCTION public.admin_set_vehicle_archived(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_vehicle_archived(text, boolean) TO authenticated;

-- Keep the point geofence in the immutable route point versions.
DO $migration$
DECLARE
  fn text;
  old_fragment text;
BEGIN
  fn := pg_get_functiondef('public.admin_save_route(text,text,text,jsonb,integer)'::regprocedure);
  old_fragment := $old$
      OR coalesce(x->>'id','') !~ '^[A-Za-z0-9_-]{1,64}$'
  $old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_save_route validation fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$
      OR coalesce(x->>'id','') !~ '^[A-Za-z0-9_-]{1,64}$'
      OR jsonb_typeof(x->'lat') IS DISTINCT FROM 'number'
      OR jsonb_typeof(x->'lng') IS DISTINCT FROM 'number'
      OR CASE WHEN jsonb_typeof(x->'lat') = 'number' THEN (x->>'lat')::double precision NOT BETWEEN -90 AND 90 ELSE false END
      OR CASE WHEN jsonb_typeof(x->'lng') = 'number' THEN (x->>'lng')::double precision NOT BETWEEN -180 AND 180 ELSE false END
  $new$);

  old_fragment := $old$
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address)
    VALUES (p->>'id', rid, nv, i, trim(p->>'name'), trim(p->>'address'));
  $old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_save_route point insert fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address, lat, lng)
    VALUES (p->>'id', rid, nv, i, trim(p->>'name'), trim(p->>'address'),
            (p->>'lat')::double precision, (p->>'lng')::double precision);
  $new$);
  EXECUTE fn;

  fn := pg_get_functiondef('public.admin_save_route(text,text,text,jsonb,integer)'::regprocedure);
  old_fragment := $old$    IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;$old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_save_route edit guard fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$    IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
    IF r.archived_at IS NOT NULL THEN RAISE EXCEPTION 'rota_arquivada' USING ERRCODE = '55000'; END IF;$new$);
  EXECUTE fn;

  fn := pg_get_functiondef('public.admin_assign_route(text,text,text)'::regprocedure);
  old_fragment := $old$  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;$old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_assign_route edit guard fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF r.archived_at IS NOT NULL THEN RAISE EXCEPTION 'rota_arquivada' USING ERRCODE = '55000'; END IF;$new$);
  old_fragment := $old$SELECT 1 FROM public.vehicles WHERE id = _vehicle_id AND status = 'disponivel' FOR SHARE$old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_assign_route vehicle fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$SELECT 1 FROM public.vehicles WHERE id = _vehicle_id AND status = 'disponivel' AND archived_at IS NULL FOR SHARE$new$);
  EXECUTE fn;

  fn := pg_get_functiondef('public.admin_save_route_schedule(text,boolean,integer[],date,date,time without time zone)'::regprocedure);
  old_fragment := $old$  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;$old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'admin_save_route_schedule edit guard fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF r.archived_at IS NOT NULL THEN RAISE EXCEPTION 'rota_arquivada' USING ERRCODE = '55000'; END IF;$new$);
  EXECUTE fn;

  fn := pg_get_functiondef('public._materialize_route_occurrences(integer)'::regprocedure);
  old_fragment := $old$WHERE s.active AND r.status = 'atribuida' AND r.collaborator_id IS NOT NULL$old$;
  IF strpos(fn, old_fragment) = 0 THEN RAISE EXCEPTION 'materializer route filter fragment not found'; END IF;
  fn := replace(fn, old_fragment, $new$WHERE s.active AND r.archived_at IS NULL AND r.status = 'atribuida' AND r.collaborator_id IS NOT NULL$new$);
  EXECUTE fn;
END
$migration$;

REVOKE ALL ON FUNCTION public.admin_save_route(text, text, text, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_route(text, text, text, jsonb, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_assign_route(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_route(text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_save_route_schedule(text, boolean, integer[], date, date, time without time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_route_schedule(text, boolean, integer[], date, date, time without time zone) TO authenticated;
REVOKE ALL ON FUNCTION public._materialize_route_occurrences(integer) FROM PUBLIC, anon, authenticated;
