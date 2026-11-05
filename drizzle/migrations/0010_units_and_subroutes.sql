-- Shared unit catalog and route/sub-route templates.
-- Existing routes, executions, events, and track points remain intact.

CREATE TABLE IF NOT EXISTS public.units (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  address text NOT NULL CHECK (char_length(trim(address)) BETWEEN 3 AND 240),
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.route_groups (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) BETWEEN 2 AND 30),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  collaborator_id text REFERENCES public.collaborators(id) ON DELETE SET NULL,
  vehicle_id text REFERENCES public.vehicles(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.route_subroutes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_group_id text NOT NULL REFERENCES public.route_groups(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  weekdays integer[] NOT NULL CHECK (
    cardinality(weekdays) BETWEEN 1 AND 6
    AND 7 <> ALL (weekdays)
    AND 0 <> ALL (weekdays)
  ),
  starts_on date NOT NULL,
  ends_on date,
  active boolean NOT NULL DEFAULT true,
  collaborator_override_id text REFERENCES public.collaborators(id) ON DELETE SET NULL,
  archived_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT route_subroutes_dates_check CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT route_subroutes_unique_name UNIQUE (route_group_id, name)
);

CREATE TABLE IF NOT EXISTS public.route_subroute_stops (
  id text NOT NULL,
  subroute_id uuid NOT NULL REFERENCES public.route_subroutes(id) ON DELETE CASCADE,
  unit_id text NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 100),
  arrival_time time without time zone,
  departure_time time without time zone,
  PRIMARY KEY (subroute_id, id),
  UNIQUE (subroute_id, position),
  CONSTRAINT route_subroute_stop_time_check CHECK (arrival_time IS NOT NULL OR departure_time IS NOT NULL)
);

ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS route_group_id text REFERENCES public.route_groups(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subroute_id uuid REFERENCES public.route_subroutes(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS assignment_source text CHECK (assignment_source IN ('herdada','individual'));

ALTER TABLE public.route_points
  ADD COLUMN IF NOT EXISTS arrival_time time without time zone,
  ADD COLUMN IF NOT EXISTS departure_time time without time zone;

ALTER TABLE public.routes DROP CONSTRAINT IF EXISTS routes_schedule_occurrence_fields_check;
ALTER TABLE public.routes ADD CONSTRAINT routes_schedule_occurrence_fields_check CHECK (
  (schedule_id IS NULL AND subroute_id IS NULL AND scheduled_for IS NULL AND scheduled_at IS NULL)
  OR (schedule_id IS NOT NULL AND subroute_id IS NULL AND scheduled_for IS NOT NULL AND scheduled_at IS NOT NULL)
  OR (schedule_id IS NULL AND subroute_id IS NOT NULL AND scheduled_for IS NOT NULL AND scheduled_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS routes_subroute_occurrence_unique_idx
  ON public.routes(subroute_id, scheduled_for)
  WHERE subroute_id IS NOT NULL AND scheduled_for IS NOT NULL;
CREATE INDEX IF NOT EXISTS route_subroutes_group_active_idx
  ON public.route_subroutes(route_group_id, active)
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS route_subroute_stops_unit_idx
  ON public.route_subroute_stops(unit_id);
CREATE INDEX IF NOT EXISTS routes_group_future_assignment_idx
  ON public.routes(route_group_id, scheduled_at, assignment_source)
  WHERE route_group_id IS NOT NULL AND status = 'atribuida';

ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_subroutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_subroute_stops ENABLE ROW LEVEL SECURITY;

-- Rows remain available only to administrators; mobile clients use the protected RPCs.
REVOKE ALL ON public.units, public.route_groups, public.route_subroutes, public.route_subroute_stops FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.units, public.route_groups, public.route_subroutes, public.route_subroute_stops TO authenticated;
DROP POLICY IF EXISTS "Admins read units" ON public.units;
CREATE POLICY "Admins read units" ON public.units FOR SELECT TO authenticated
  USING ((SELECT public.is_operational_admin()));
DROP POLICY IF EXISTS "Admins read route groups" ON public.route_groups;
CREATE POLICY "Admins read route groups" ON public.route_groups FOR SELECT TO authenticated
  USING ((SELECT public.is_operational_admin()));
DROP POLICY IF EXISTS "Admins read route subroutes" ON public.route_subroutes;
CREATE POLICY "Admins read route subroutes" ON public.route_subroutes FOR SELECT TO authenticated
  USING ((SELECT public.is_operational_admin()));
DROP POLICY IF EXISTS "Admins read route subroute stops" ON public.route_subroute_stops;
CREATE POLICY "Admins read route subroute stops" ON public.route_subroute_stops FOR SELECT TO authenticated
  USING ((SELECT public.is_operational_admin()));

CREATE OR REPLACE FUNCTION public.admin_save_unit(
  _id text,
  _name text,
  _address text,
  _lat double precision,
  _lng double precision,
  _active boolean DEFAULT true
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  saved_unit_id text;
  unit_name text := trim(_name);
  unit_address text := trim(_address);
  occurrence record;
  next_version integer;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF unit_name IS NULL OR char_length(unit_name) NOT BETWEEN 2 AND 120
    OR unit_address IS NULL OR char_length(unit_address) NOT BETWEEN 3 AND 240
    OR _lat IS NULL OR _lat NOT BETWEEN -90 AND 90
    OR _lng IS NULL OR _lng NOT BETWEEN -180 AND 180
  THEN RAISE EXCEPTION 'unidade_invalida' USING ERRCODE = '22023'; END IF;
  saved_unit_id := coalesce(nullif(trim(_id), ''), 'un' || replace(gen_random_uuid()::text, '-', ''));
  INSERT INTO public.units(id, name, address, lat, lng, active, updated_at)
  VALUES (saved_unit_id, unit_name, unit_address, _lat, _lng, coalesce(_active, true), now())
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, address = EXCLUDED.address,
    lat = EXCLUDED.lat, lng = EXCLUDED.lng, active = EXCLUDED.active, updated_at = now();

  -- Unit edits refresh only future, untouched executions. Started and historic
  -- routes keep their original point snapshots for auditability.
  FOR occurrence IN
    SELECT r.id, r.version, r.subroute_id
    FROM public.routes r
    WHERE EXISTS (
      SELECT 1 FROM public.route_subroute_stops s
      WHERE s.subroute_id = r.subroute_id AND s.unit_id = saved_unit_id
    )
      AND r.scheduled_at >= now()
      AND r.status IN ('atribuida','disponivel')
      AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id)
    FOR UPDATE OF r
  LOOP
    next_version := occurrence.version + 1;
    UPDATE public.routes SET version = next_version, updated_at = now() WHERE id = occurrence.id;
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address, lat, lng, arrival_time, departure_time)
    SELECT s.id, occurrence.id, next_version, s.position, u.name, u.address, u.lat, u.lng, s.arrival_time, s.departure_time
    FROM public.route_subroute_stops s
    JOIN public.units u ON u.id = s.unit_id
    WHERE s.subroute_id = occurrence.subroute_id
    ORDER BY s.position;
  END LOOP;
  RETURN jsonb_build_object('id', saved_unit_id);
END $$;

CREATE OR REPLACE FUNCTION public.admin_save_route_group(_id text, _code text, _name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  group_id text;
  route_code text := upper(trim(_code));
  route_name text := trim(_name);
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF route_code IS NULL OR route_code !~ '^[A-Z0-9][A-Z0-9-]{1,29}$'
    OR route_name IS NULL OR char_length(route_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'rota_invalida' USING ERRCODE = '22023';
  END IF;
  group_id := coalesce(nullif(trim(_id), ''), 'rg' || replace(gen_random_uuid()::text, '-', ''));
  IF EXISTS (SELECT 1 FROM public.route_groups WHERE upper(code) = route_code AND id <> group_id) THEN
    RAISE EXCEPTION 'codigo_duplicado' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.route_groups(id, code, name, updated_at)
  VALUES (group_id, route_code, route_name, now())
  ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name,
    version = public.route_groups.version + 1, updated_at = now();
  UPDATE public.routes r SET name = route_name || ' · ' || s.name, updated_at = now()
  FROM public.route_subroutes s
  WHERE r.subroute_id = s.id AND s.route_group_id = group_id
    AND r.scheduled_at >= now() AND r.status = 'atribuida'
    AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id);
  RETURN jsonb_build_object('id', group_id);
END $$;

CREATE OR REPLACE FUNCTION public.admin_save_subroute(
  _id uuid,
  _route_group_id text,
  _name text,
  _weekdays integer[],
  _starts_on date,
  _ends_on date,
  _active boolean,
  _stops jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_subroute_id uuid;
  parent public.route_groups;
  subroute_name text := trim(_name);
  stop_record jsonb;
  stop_count integer;
  stop_index integer := 0;
  stop_id text;
  unit_id text;
  arrival text;
  departure text;
  old_version integer := 0;
  occurrence record;
  next_version integer;
  effective_collaborator text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO parent FROM public.route_groups WHERE id = _route_group_id AND archived_at IS NULL FOR UPDATE;
  IF parent.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF subroute_name IS NULL OR char_length(subroute_name) NOT BETWEEN 2 AND 120
    OR _weekdays IS NULL OR cardinality(_weekdays) NOT BETWEEN 1 AND 6
    OR EXISTS (SELECT 1 FROM unnest(_weekdays) day WHERE day < 1 OR day > 6)
    OR cardinality(_weekdays) <> (SELECT count(DISTINCT day) FROM unnest(_weekdays) day)
    OR _starts_on IS NULL OR (_ends_on IS NOT NULL AND _ends_on < _starts_on)
    OR _stops IS NULL OR jsonb_typeof(_stops) IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'subrota_invalida' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(_stops) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'subrota_invalida' USING ERRCODE = '22023';
  END IF;

  stop_count := jsonb_array_length(_stops);
  IF (SELECT count(DISTINCT item->>'id') FROM jsonb_array_elements(_stops) item) <> stop_count THEN
    RAISE EXCEPTION 'paradas_subrota_invalidas' USING ERRCODE = '22023';
  END IF;
  FOR stop_record IN SELECT * FROM jsonb_array_elements(_stops) LOOP
    stop_index := stop_index + 1;
    stop_id := stop_record->>'id';
    unit_id := stop_record->>'unitId';
    arrival := nullif(stop_record->>'arrivalTime', '');
    departure := nullif(stop_record->>'departureTime', '');
    IF stop_id IS NULL OR stop_id !~ '^[A-Za-z0-9_-]{1,64}$'
      OR unit_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.units WHERE id = unit_id AND active)
      OR (stop_index = 1 AND (arrival IS NOT NULL OR departure IS NULL OR departure !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      OR (stop_index = stop_count AND (arrival IS NULL OR arrival !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR departure IS NOT NULL))
      OR (stop_index > 1 AND stop_index < stop_count AND
        (arrival IS NULL OR arrival !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          OR departure IS NULL OR departure !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    THEN RAISE EXCEPTION 'paradas_subrota_invalidas' USING ERRCODE = '22023'; END IF;
  END LOOP;

  IF _id IS NULL THEN
    v_subroute_id := gen_random_uuid();
    INSERT INTO public.route_subroutes(id, route_group_id, name, weekdays, starts_on, ends_on, active, updated_by)
    VALUES (v_subroute_id, _route_group_id, subroute_name, _weekdays, _starts_on, _ends_on, coalesce(_active, true), auth.uid());
  ELSE
    SELECT version INTO old_version FROM public.route_subroutes WHERE id = _id AND route_group_id = _route_group_id FOR UPDATE;
    IF old_version IS NULL THEN RAISE EXCEPTION 'subrota_inexistente' USING ERRCODE = 'P0002'; END IF;
    v_subroute_id := _id;
    UPDATE public.route_subroutes SET name = subroute_name, weekdays = _weekdays, starts_on = _starts_on,
      ends_on = _ends_on, active = coalesce(_active, true), version = version + 1,
      updated_by = auth.uid(), updated_at = now() WHERE id = v_subroute_id;
  END IF;
  DELETE FROM public.route_subroute_stops stops WHERE stops.subroute_id = v_subroute_id;
  stop_index := 0;
  FOR stop_record IN SELECT * FROM jsonb_array_elements(_stops) LOOP
    stop_index := stop_index + 1;
    INSERT INTO public.route_subroute_stops(id, subroute_id, unit_id, position, arrival_time, departure_time)
    VALUES (stop_record->>'id', v_subroute_id, stop_record->>'unitId', stop_index,
      nullif(stop_record->>'arrivalTime', '')::time, nullif(stop_record->>'departureTime', '')::time);
  END LOOP;

  effective_collaborator := coalesce(
    (SELECT collaborator_override_id FROM public.route_subroutes WHERE id = v_subroute_id),
    parent.collaborator_id
  );
  IF NOT EXISTS (SELECT 1 FROM public.collaborators WHERE id = effective_collaborator AND status = 'ativo') THEN
    effective_collaborator := NULL;
  END IF;
  UPDATE public.routes r
  SET collaborator_id = CASE WHEN coalesce(_active, true) AND parent.active THEN effective_collaborator ELSE NULL END,
      vehicle_id = parent.vehicle_id,
      status = CASE WHEN coalesce(_active, true) AND parent.active AND effective_collaborator IS NOT NULL THEN 'atribuida' ELSE 'disponivel' END,
      assignment_source = CASE WHEN (SELECT collaborator_override_id FROM public.route_subroutes WHERE id = v_subroute_id) IS NULL THEN 'herdada' ELSE 'individual' END,
      name = parent.name || ' · ' || subroute_name,
      version = version + 1,
      scheduled_at = ((r.scheduled_for + (SELECT departure_time FROM public.route_subroute_stops WHERE route_subroute_stops.subroute_id = v_subroute_id AND position = 1)) AT TIME ZONE 'America/Sao_Paulo'),
      updated_at = now()
  WHERE r.subroute_id = v_subroute_id AND r.scheduled_at >= now()
    AND r.status IN ('atribuida','disponivel')
    AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id)
    AND coalesce(_active, true) AND parent.active AND r.scheduled_for >= _starts_on
    AND (_ends_on IS NULL OR r.scheduled_for <= _ends_on)
    AND extract(isodow FROM r.scheduled_for)::integer = ANY (_weekdays);

  -- Existing future occurrences outside the edited calendar are kept for audit, but removed from mobile assignment.
  UPDATE public.routes r SET collaborator_id = NULL, status = 'disponivel', updated_at = now()
  WHERE r.subroute_id = v_subroute_id AND r.scheduled_at >= now() AND r.status = 'atribuida'
    AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id)
    AND (NOT coalesce(_active, true) OR NOT parent.active OR r.scheduled_for < _starts_on
      OR (_ends_on IS NOT NULL AND r.scheduled_for > _ends_on)
      OR extract(isodow FROM r.scheduled_for)::integer <> ALL (_weekdays));

  -- Refresh immutable point snapshots only for future executions that have no events.
  FOR occurrence IN
    SELECT r.id, r.version FROM public.routes r
    WHERE r.subroute_id = v_subroute_id AND r.scheduled_at >= now()
      AND r.status IN ('atribuida','disponivel')
      AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id)
      AND coalesce(_active, true) AND parent.active AND r.scheduled_for >= _starts_on
      AND (_ends_on IS NULL OR r.scheduled_for <= _ends_on)
      AND extract(isodow FROM r.scheduled_for)::integer = ANY (_weekdays)
    FOR UPDATE
  LOOP
    next_version := occurrence.version;
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address, lat, lng, arrival_time, departure_time)
    SELECT s.id, occurrence.id, next_version, s.position, u.name, u.address, u.lat, u.lng, s.arrival_time, s.departure_time
    FROM public.route_subroute_stops s JOIN public.units u ON u.id = s.unit_id
    WHERE s.subroute_id = v_subroute_id ORDER BY s.position;
  END LOOP;
  RETURN jsonb_build_object('id', v_subroute_id);
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_route_group(_route_group_id text, _collaborator_id text, _vehicle_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parent public.route_groups;
  next_status text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO parent FROM public.route_groups WHERE id = _route_group_id AND archived_at IS NULL FOR UPDATE;
  IF parent.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF _collaborator_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.collaborators WHERE id = _collaborator_id AND status = 'ativo' FOR SHARE
  ) THEN RAISE EXCEPTION 'colaborador_indisponivel' USING ERRCODE = '55000'; END IF;
  IF _vehicle_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicles WHERE id = _vehicle_id AND status = 'disponivel' FOR SHARE
  ) THEN RAISE EXCEPTION 'veiculo_indisponivel' USING ERRCODE = '55000'; END IF;
  UPDATE public.route_groups SET collaborator_id = _collaborator_id, vehicle_id = _vehicle_id,
    version = version + 1, updated_at = now()
  WHERE id = parent.id;
  next_status := CASE WHEN _collaborator_id IS NULL THEN 'disponivel' ELSE 'atribuida' END;
  UPDATE public.routes r SET collaborator_id = CASE
      WHEN parent.active AND s.active AND s.archived_at IS NULL
        AND r.scheduled_for >= s.starts_on AND (s.ends_on IS NULL OR r.scheduled_for <= s.ends_on)
        AND extract(isodow FROM r.scheduled_for)::integer = ANY (s.weekdays)
        AND EXISTS (SELECT 1 FROM public.collaborators c WHERE c.id = coalesce(s.collaborator_override_id, _collaborator_id) AND c.status = 'ativo')
      THEN coalesce(s.collaborator_override_id, _collaborator_id) ELSE NULL END,
    vehicle_id = _vehicle_id,
    status = CASE WHEN parent.active AND s.active AND s.archived_at IS NULL
      AND r.scheduled_for >= s.starts_on AND (s.ends_on IS NULL OR r.scheduled_for <= s.ends_on)
      AND extract(isodow FROM r.scheduled_for)::integer = ANY (s.weekdays)
      AND EXISTS (SELECT 1 FROM public.collaborators c WHERE c.id = coalesce(s.collaborator_override_id, _collaborator_id) AND c.status = 'ativo')
      THEN 'atribuida' ELSE 'disponivel' END,
    assignment_source = CASE WHEN s.collaborator_override_id IS NULL THEN 'herdada' ELSE 'individual' END,
    updated_at = now()
  FROM public.route_subroutes s
  WHERE r.subroute_id = s.id AND r.route_group_id = parent.id AND r.scheduled_at >= now()
    AND r.status IN ('atribuida','disponivel')
    AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id);
  RETURN jsonb_build_object('id', parent.id, 'status', next_status);
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_subroute(_subroute_id uuid, _collaborator_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  subroute public.route_subroutes;
  parent public.route_groups;
  effective_collaborator text;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO subroute FROM public.route_subroutes WHERE id = _subroute_id AND archived_at IS NULL FOR UPDATE;
  IF subroute.id IS NULL THEN RAISE EXCEPTION 'subrota_inexistente' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO parent FROM public.route_groups WHERE id = subroute.route_group_id FOR SHARE;
  IF _collaborator_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.collaborators WHERE id = _collaborator_id AND status = 'ativo' FOR SHARE
  ) THEN RAISE EXCEPTION 'colaborador_indisponivel' USING ERRCODE = '55000'; END IF;
  UPDATE public.route_subroutes SET collaborator_override_id = _collaborator_id, version = version + 1,
    updated_by = auth.uid(), updated_at = now()
  WHERE id = subroute.id;
  effective_collaborator := coalesce(_collaborator_id, parent.collaborator_id);
  IF NOT subroute.active OR NOT parent.active OR NOT EXISTS (
    SELECT 1 FROM public.collaborators WHERE id = effective_collaborator AND status = 'ativo'
  ) THEN effective_collaborator := NULL; END IF;
  UPDATE public.routes r SET status = CASE WHEN effective_collaborator IS NOT NULL
      AND r.scheduled_for >= subroute.starts_on AND (subroute.ends_on IS NULL OR r.scheduled_for <= subroute.ends_on)
      AND extract(isodow FROM r.scheduled_for)::integer = ANY (subroute.weekdays)
      THEN 'atribuida' ELSE 'disponivel' END,
    collaborator_id = CASE WHEN effective_collaborator IS NOT NULL
      AND r.scheduled_for >= subroute.starts_on AND (subroute.ends_on IS NULL OR r.scheduled_for <= subroute.ends_on)
      AND extract(isodow FROM r.scheduled_for)::integer = ANY (subroute.weekdays)
      THEN effective_collaborator ELSE NULL END,
    assignment_source = CASE WHEN _collaborator_id IS NULL THEN 'herdada' ELSE 'individual' END,
    updated_at = now()
  WHERE r.subroute_id = subroute.id AND r.scheduled_at >= now()
    AND r.status IN ('atribuida','disponivel')
    AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = r.id);
  RETURN jsonb_build_object('id', subroute.id, 'collaborator_id', effective_collaborator,
    'assignment_source', CASE WHEN _collaborator_id IS NULL THEN 'herdada' ELSE 'individual' END);
END $$;

CREATE OR REPLACE FUNCTION public._materialize_route_subroute_occurrences(_days integer DEFAULT 14)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  definition record;
  run_day date;
  first_day date;
  last_day date;
  occurrence_id text;
  occurrence_code text;
  created_count integer := 0;
  effective_collaborator text;
BEGIN
  IF _days IS NULL OR _days < 1 OR _days > 30 THEN RAISE EXCEPTION 'dias_invalidos' USING ERRCODE = '22023'; END IF;
  FOR definition IN
    SELECT g.id AS group_id, g.code AS group_code, g.name AS group_name, g.collaborator_id AS parent_collaborator_id,
      g.vehicle_id, g.active AS group_active, s.id AS subroute_id, s.name AS subroute_name, s.weekdays,
      s.starts_on, s.ends_on, s.active AS subroute_active, s.collaborator_override_id,
      first_stop.departure_time AS scheduled_time
    FROM public.route_groups g
    JOIN public.route_subroutes s ON s.route_group_id = g.id
    JOIN public.route_subroute_stops first_stop ON first_stop.subroute_id = s.id AND first_stop.position = 1
    WHERE g.active AND g.archived_at IS NULL AND s.active AND s.archived_at IS NULL
    ORDER BY g.code, s.name
  LOOP
    effective_collaborator := coalesce(definition.collaborator_override_id, definition.parent_collaborator_id);
    IF effective_collaborator IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.collaborators WHERE id = effective_collaborator AND status = 'ativo'
    ) THEN CONTINUE; END IF;
    first_day := greatest((now() AT TIME ZONE 'America/Sao_Paulo')::date, definition.starts_on);
    last_day := least((now() AT TIME ZONE 'America/Sao_Paulo')::date + _days - 1,
      coalesce(definition.ends_on, (now() AT TIME ZONE 'America/Sao_Paulo')::date + _days - 1));
    IF first_day > last_day THEN CONTINUE; END IF;
    FOR run_day IN SELECT day_value::date FROM generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') days(day_value)
    LOOP
      IF extract(isodow FROM run_day)::integer <> ALL (definition.weekdays) THEN CONTINUE; END IF;
      occurrence_code := 'SR-' || substr(md5(definition.subroute_id::text || ':' || run_day::text), 1, 24);
      INSERT INTO public.routes(id, code, name, status, collaborator_id, vehicle_id, version,
        route_group_id, subroute_id, assignment_source, scheduled_for, scheduled_at)
      VALUES ('r' || replace(gen_random_uuid()::text, '-', ''), occurrence_code,
        definition.group_name || ' · ' || definition.subroute_name,
        'atribuida', effective_collaborator, definition.vehicle_id, 1,
        definition.group_id, definition.subroute_id,
        CASE WHEN definition.collaborator_override_id IS NULL THEN 'herdada' ELSE 'individual' END,
        run_day, ((run_day + definition.scheduled_time) AT TIME ZONE 'America/Sao_Paulo'))
      ON CONFLICT (subroute_id, scheduled_for) WHERE subroute_id IS NOT NULL AND scheduled_for IS NOT NULL
      DO UPDATE SET name = EXCLUDED.name,
        collaborator_id = CASE WHEN routes.status IN ('atribuida','disponivel') AND NOT EXISTS (
          SELECT 1 FROM public.route_events e WHERE e.route_id = routes.id
        ) THEN EXCLUDED.collaborator_id ELSE routes.collaborator_id END,
        status = CASE WHEN routes.status IN ('atribuida','disponivel') AND EXCLUDED.collaborator_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.route_events e WHERE e.route_id = routes.id
        ) THEN 'atribuida' ELSE routes.status END,
        vehicle_id = EXCLUDED.vehicle_id,
        assignment_source = EXCLUDED.assignment_source,
        scheduled_at = EXCLUDED.scheduled_at,
        updated_at = now()
      RETURNING id INTO occurrence_id;
      IF occurrence_id IS NULL THEN CONTINUE; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = occurrence_id AND route_version = 1) THEN
        INSERT INTO public.route_points(id, route_id, route_version, position, name, address, lat, lng, arrival_time, departure_time)
        SELECT s.id, occurrence_id, 1, s.position, u.name, u.address, u.lat, u.lng, s.arrival_time, s.departure_time
        FROM public.route_subroute_stops s JOIN public.units u ON u.id = s.unit_id
        WHERE s.subroute_id = definition.subroute_id ORDER BY s.position;
      END IF;
      created_count := created_count + 1;
    END LOOP;
  END LOOP;
  RETURN created_count;
END $$;

REVOKE ALL ON FUNCTION public._materialize_route_subroute_occurrences(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_materialize_route_occurrences()
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN public._materialize_route_occurrences(14) + public._materialize_route_subroute_occurrences(14);
END $$;
REVOKE ALL ON FUNCTION public.admin_materialize_route_occurrences() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_materialize_route_occurrences() TO authenticated;

CREATE OR REPLACE FUNCTION public.mobile_pull(_since timestamp with time zone DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c text := public.my_collaborator_id();
  materialized integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  materialized := public._materialize_route_occurrences(14) + public._materialize_route_subroute_occurrences(14);
  RETURN jsonb_build_object(
    'server_time', now(),
    'collaborator', (SELECT to_jsonb(x) FROM (SELECT id, name, matricula, status FROM public.collaborators WHERE id = c) x),
    'routes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.code, 'name', r.name, 'status', r.status, 'version', r.version,
        'vehicle_plate', v.plate, 'scheduled_at', r.scheduled_at,
        'parent_route_code', g.code, 'parent_route_name', g.name,
        'subroute_id', s.id, 'subroute_name', s.name,
        'weekday', CASE WHEN r.scheduled_for IS NULL THEN NULL ELSE extract(isodow FROM r.scheduled_for)::integer END,
        'points', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id', p.id, 'position', p.position, 'name', p.name,
            'address', p.address, 'lat', p.lat, 'lng', p.lng,
            'arrival_time', p.arrival_time, 'departure_time', p.departure_time) ORDER BY p.position)
          FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version
        ), '[]'::jsonb)
      ) ORDER BY r.scheduled_at NULLS LAST, r.code)
      FROM public.routes r
      LEFT JOIN public.vehicles v ON v.id = r.vehicle_id
      LEFT JOIN public.route_groups g ON g.id = r.route_group_id
      LEFT JOIN public.route_subroutes s ON s.id = r.subroute_id
      WHERE r.collaborator_id = c AND r.status IN ('atribuida','em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.route_schedules legacy_schedule WHERE legacy_schedule.route_id = r.id)
    ), '[]'::jsonb),
    'changes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'route_id', ch.route_id, 'description', ch.description,
        'new_points', ch.new_points, 'status', ch.status, 'expires_at', ch.expires_at))
      FROM public.route_changes ch JOIN public.routes r ON r.id = ch.route_id
      WHERE r.collaborator_id = c AND ch.status IN ('pendente','recebida') AND (ch.expires_at IS NULL OR ch.expires_at > now())
    ), '[]'::jsonb),
    'confirmed_event_ids', COALESCE((
      SELECT jsonb_agg(e.id) FROM public.route_events e WHERE e.collaborator_id = c AND (_since IS NULL OR e.received_at > _since)
    ), '[]'::jsonb)
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_save_unit(text, text, text, double precision, double precision, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_route_group(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_subroute(uuid, text, text, integer[], date, date, boolean, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_assign_route_group(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_assign_subroute(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_unit(text, text, text, double precision, double precision, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_route_group(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_subroute(uuid, text, text, integer[], date, date, boolean, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_route_group(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_subroute(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.mobile_pull(timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobile_pull(timestamp with time zone) TO authenticated;

-- Sub-route start is the departure from the first unit; intermediate stops need
-- arrival and departure; the final stop needs arrival only. Optional first/last
-- extra visit events remain accepted for older mobile clients.
CREATE OR REPLACE FUNCTION public.mobile_push_events(_events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c text := public.my_collaborator_id();
  ev jsonb;
  r public.routes;
  result jsonb := '[]'::jsonb;
  reason text;
  eid uuid;
  et text;
  expected_point text;
  open_point text;
  open_at timestamptz;
  last_position integer;
  origin_point text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  IF _events IS NULL OR jsonb_typeof(_events) <> 'array' THEN RAISE EXCEPTION 'Invalid batch'; END IF;
  IF jsonb_array_length(_events) > 200 THEN RAISE EXCEPTION 'Invalid batch'; END IF;

  FOR ev IN SELECT * FROM jsonb_array_elements(_events) LOOP
    reason := NULL;
    expected_point := NULL;
    open_point := NULL;
    open_at := NULL;
    last_position := NULL;
    origin_point := NULL;
    BEGIN
      eid := (ev->>'id')::uuid;
      et := ev->>'type';
      SELECT * INTO r FROM public.routes WHERE id = ev->>'route_id' FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.route_events WHERE id = eid) THEN
        result := result || jsonb_build_object('id', eid, 'status', 'confirmado');
        CONTINUE;
      END IF;

      IF r.id IS NULL OR r.collaborator_id IS DISTINCT FROM c THEN
        reason := 'rota_nao_atribuida';
      ELSIF et NOT IN ('inicio','marcador','ocorrencia','localizacao','finalizacao','chegada_unidade','saida_unidade') THEN
        reason := 'tipo_invalido';
      ELSIF r.status IN ('finalizada','incompleta') THEN
        reason := 'rota_encerrada';
      ELSIF et = 'inicio' AND r.subroute_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.route_events s WHERE s.route_id = r.id AND s.event_type = 'inicio'
      ) THEN
        reason := 'rota_ja_iniciada';
      ELSIF et = 'inicio' AND r.subroute_id IS NOT NULL AND (ev->>'point_id') IS DISTINCT FROM (
        SELECT p.id FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version ORDER BY p.position LIMIT 1
      ) THEN
        reason := 'ponto_origem_invalido';
      ELSIF et <> 'inicio' AND r.status <> 'em_andamento' THEN
        reason := 'rota_nao_iniciada';
      ELSIF (ev->>'occurred_at')::timestamptz > now() + interval '10 minutes' THEN
        reason := 'data_futura';
      ELSIF et IN ('marcador','chegada_unidade','saida_unidade')
        AND NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = r.id AND route_version = r.version AND id = ev->>'point_id') THEN
        reason := 'ponto_inexistente';
      ELSIF et = 'ocorrencia' AND coalesce(char_length(trim(ev->>'note')),0) = 0 THEN
        reason := 'descricao_obrigatoria';
      ELSIF et IN ('chegada_unidade','saida_unidade') AND (
        nullif(ev->>'lat','') IS NULL OR nullif(ev->>'lng','') IS NULL OR nullif(ev->>'accuracy','') IS NULL
      ) THEN
        reason := 'localizacao_obrigatoria';
      ELSIF et IN ('chegada_unidade','saida_unidade') AND (
        (ev->>'lat')::double precision NOT BETWEEN -90 AND 90
        OR (ev->>'lng')::double precision NOT BETWEEN -180 AND 180
        OR (ev->>'accuracy')::double precision NOT BETWEEN 0.1 AND 10000
      ) THEN
        reason := 'localizacao_invalida';
      ELSIF et = 'chegada_unidade' AND r.subroute_id IS NOT NULL THEN
        SELECT max(position), (array_agg(id ORDER BY position))[1]
          INTO last_position, origin_point
        FROM public.route_points WHERE route_id = r.id AND route_version = r.version;
        IF ev->>'point_id' = origin_point AND NOT EXISTS (
          SELECT 1 FROM public.route_events a WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade' AND a.point_id = origin_point
        ) THEN
          -- Compatibility for older APKs that marked arrival at the origin.
          expected_point := origin_point;
        ELSE
          SELECT p.id INTO expected_point
          FROM public.route_points p
          WHERE p.route_id = r.id AND p.route_version = r.version AND p.position > 1
            AND NOT EXISTS (SELECT 1 FROM public.route_events a WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade' AND a.point_id = p.id)
          ORDER BY p.position LIMIT 1;
          IF EXISTS (
            SELECT 1 FROM public.route_events a
            JOIN public.route_points p ON p.route_id = a.route_id AND p.route_version = r.version AND p.id = a.point_id
            WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade' AND p.position < last_position
              AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = a.route_id AND d.event_type = 'saida_unidade' AND d.point_id = a.point_id AND d.occurred_at >= a.occurred_at)
          ) THEN
            reason := 'saida_unidade_pendente';
          ELSIF expected_point IS NULL OR ev->>'point_id' IS DISTINCT FROM expected_point THEN
            reason := 'chegada_fora_de_sequencia';
          END IF;
        END IF;
      ELSIF et = 'chegada_unidade' THEN
        SELECT p.id INTO expected_point FROM public.route_points p
        WHERE p.route_id = r.id AND p.route_version = r.version
          AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = r.id AND d.event_type = 'saida_unidade' AND d.point_id = p.id)
        ORDER BY p.position LIMIT 1;
        IF EXISTS (
          SELECT 1 FROM public.route_events a WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade'
            AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = a.route_id AND d.event_type = 'saida_unidade' AND d.point_id = a.point_id AND d.occurred_at >= a.occurred_at)
        ) THEN
          reason := 'saida_unidade_pendente';
        ELSIF expected_point IS NULL OR ev->>'point_id' IS DISTINCT FROM expected_point THEN
          reason := 'chegada_fora_de_sequencia';
        END IF;
      ELSIF et = 'saida_unidade' THEN
        SELECT a.point_id, a.occurred_at INTO open_point, open_at
        FROM public.route_events a
        WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade'
          AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = a.route_id AND d.event_type = 'saida_unidade' AND d.point_id = a.point_id AND d.occurred_at >= a.occurred_at)
        ORDER BY a.occurred_at DESC LIMIT 1;
        IF open_point IS NULL THEN
          reason := 'saida_sem_chegada';
        ELSIF ev->>'point_id' IS DISTINCT FROM open_point THEN
          reason := 'saida_unidade_divergente';
        ELSIF (ev->>'occurred_at')::timestamptz < open_at THEN
          reason := 'data_antes_da_chegada';
        END IF;
      ELSIF et = 'finalizacao' AND r.subroute_id IS NOT NULL AND (
        NOT EXISTS (
          SELECT 1 FROM public.route_events s
          WHERE s.route_id = r.id AND s.event_type = 'inicio'
            AND s.point_id = (SELECT p.id FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version ORDER BY p.position LIMIT 1)
        )
        OR EXISTS (
          SELECT 1 FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version AND p.position > 1
            AND NOT EXISTS (SELECT 1 FROM public.route_events a WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade' AND a.point_id = p.id)
        )
        OR EXISTS (
          SELECT 1 FROM public.route_points p
          WHERE p.route_id = r.id AND p.route_version = r.version AND p.position > 1
            AND p.position < (SELECT max(last_point.position) FROM public.route_points last_point WHERE last_point.route_id = r.id AND last_point.route_version = r.version)
            AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = r.id AND d.event_type = 'saida_unidade' AND d.point_id = p.id)
        )
      ) THEN
        reason := 'unidades_pendentes';
      ELSIF et = 'finalizacao' AND r.subroute_id IS NULL AND EXISTS (
        SELECT 1 FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version
          AND NOT EXISTS (SELECT 1 FROM public.route_events d WHERE d.route_id = r.id AND d.event_type = 'saida_unidade' AND d.point_id = p.id)
      ) THEN
        reason := 'unidades_pendentes';
      END IF;

      IF reason IS NULL THEN
        INSERT INTO public.route_events(id, route_id, collaborator_id, event_type, point_id, note, category,
          lat, lng, accuracy, occurred_at, device_id, submitted_by)
        VALUES (eid, r.id, c, et, ev->>'point_id', left(ev->>'note', 1000), left(ev->>'category', 80),
          (ev->>'lat')::double precision, (ev->>'lng')::double precision, (ev->>'accuracy')::double precision,
          (ev->>'occurred_at')::timestamptz, left(ev->>'device_id', 80), auth.uid());
        IF et = 'inicio' AND r.status = 'atribuida' THEN
          UPDATE public.routes SET status = 'em_andamento', started_at = (ev->>'occurred_at')::timestamptz, updated_at = now() WHERE id = r.id;
        END IF;
        IF et = 'finalizacao' THEN
          UPDATE public.routes SET status = 'finalizada', finished_at = now(), updated_at = now() WHERE id = r.id;
        END IF;
        result := result || jsonb_build_object('id', eid, 'status', 'confirmado');
      ELSE
        result := result || jsonb_build_object('id', eid, 'status', 'rejeitado', 'reason', reason);
      END IF;
    EXCEPTION WHEN others THEN
      result := result || jsonb_build_object('id', ev->>'id', 'status', 'rejeitado', 'reason', 'dados_invalidos');
    END;
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.mobile_push_events(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mobile_push_events(jsonb) TO authenticated;
