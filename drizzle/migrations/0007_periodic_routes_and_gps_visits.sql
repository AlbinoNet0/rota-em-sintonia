-- Recurring route definitions, dated executions, and GPS-confirmed unit visits.
CREATE TABLE IF NOT EXISTS public.route_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id text NOT NULL UNIQUE REFERENCES public.routes(id) ON DELETE CASCADE,
  weekdays integer[] NOT NULL CHECK (cardinality(weekdays) BETWEEN 1 AND 7),
  starts_on date NOT NULL,
  ends_on date,
  scheduled_time time without time zone NOT NULL,
  time_zone text NOT NULL DEFAULT 'America/Sao_Paulo',
  active boolean NOT NULL DEFAULT true,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT route_schedules_dates_check CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS schedule_id uuid REFERENCES public.route_schedules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_for date,
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

ALTER TABLE public.routes DROP CONSTRAINT IF EXISTS routes_schedule_occurrence_fields_check;
ALTER TABLE public.routes ADD CONSTRAINT routes_schedule_occurrence_fields_check CHECK (
  (schedule_id IS NULL AND scheduled_for IS NULL AND scheduled_at IS NULL)
  OR (schedule_id IS NOT NULL AND scheduled_for IS NOT NULL AND scheduled_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS routes_schedule_occurrence_unique_idx
  ON public.routes(schedule_id, scheduled_for)
  WHERE schedule_id IS NOT NULL AND scheduled_for IS NOT NULL;
CREATE INDEX IF NOT EXISTS route_schedules_active_start_idx
  ON public.route_schedules(starts_on)
  WHERE active;
CREATE INDEX IF NOT EXISTS route_events_unit_visit_idx
  ON public.route_events(route_id, event_type, point_id, occurred_at)
  WHERE event_type IN ('chegada_unidade', 'saida_unidade');

ALTER TABLE public.route_events DROP CONSTRAINT IF EXISTS route_events_event_type_check;
ALTER TABLE public.route_events ADD CONSTRAINT route_events_event_type_check
  CHECK (event_type = ANY (ARRAY['inicio','marcador','ocorrencia','localizacao','finalizacao','chegada_unidade','saida_unidade']));

ALTER TABLE public.route_schedules ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.route_schedules TO authenticated;
DROP POLICY IF EXISTS "Admins read route schedules" ON public.route_schedules;
CREATE POLICY "Admins read route schedules" ON public.route_schedules
  FOR SELECT TO authenticated
  USING ((SELECT public.is_operational_admin()));

CREATE OR REPLACE FUNCTION public.admin_save_route(
  _id text,
  _code text,
  _name text,
  _points jsonb,
  _expected_version integer DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.routes;
  rid text;
  nv integer;
  p jsonb;
  i integer := 0;
  c text := upper(trim(_code));
  n text := trim(_name);
  sid uuid;
  occurrence record;
  occurrence_version integer;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF c !~ '^[A-Z0-9][A-Z0-9-]{1,29}$' THEN RAISE EXCEPTION 'codigo_invalido' USING ERRCODE = '22023'; END IF;
  IF char_length(n) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'nome_invalido' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(_points) <> 'array' OR jsonb_array_length(_points) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'pontos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_points) x
    WHERE coalesce(char_length(trim(x->>'name')),0) NOT BETWEEN 1 AND 120
      OR coalesce(char_length(trim(x->>'address')),0) NOT BETWEEN 1 AND 200
      OR coalesce(x->>'id','') !~ '^[A-Za-z0-9_-]{1,64}$'
  ) OR (
    SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(_points) x
  ) <> jsonb_array_length(_points) THEN
    RAISE EXCEPTION 'pontos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.routes WHERE upper(code) = c AND id IS DISTINCT FROM _id) THEN
    RAISE EXCEPTION 'codigo_duplicado' USING ERRCODE = '23505';
  END IF;

  IF _id IS NULL THEN
    rid := 'r' || replace(gen_random_uuid()::text, '-', '');
    nv := 1;
    INSERT INTO public.routes(id, code, name, status, version) VALUES (rid, c, n, 'disponivel', 1);
  ELSE
    SELECT * INTO r FROM public.routes WHERE id = _id FOR UPDATE;
    IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
    IF r.schedule_id IS NOT NULL THEN RAISE EXCEPTION 'execucao_programada_nao_editavel' USING ERRCODE = '55000'; END IF;
    IF _expected_version IS NOT NULL AND r.version <> _expected_version THEN
      RAISE EXCEPTION 'versao_desatualizada' USING ERRCODE = '40001';
    END IF;
    IF r.status NOT IN ('rascunho','disponivel','atribuida') OR EXISTS (
      SELECT 1 FROM public.route_events WHERE route_id = r.id
    ) THEN
      RAISE EXCEPTION 'rota_nao_editavel' USING ERRCODE = '55000';
    END IF;
    rid := r.id;
    nv := r.version + 1;
    UPDATE public.routes
      SET code = c, name = n, version = nv,
          status = CASE WHEN status = 'rascunho' THEN 'disponivel' ELSE status END,
          updated_at = now()
      WHERE id = rid;
  END IF;

  FOR p IN SELECT * FROM jsonb_array_elements(_points) LOOP
    i := i + 1;
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address)
    VALUES (p->>'id', rid, nv, i, trim(p->>'name'), trim(p->>'address'));
  END LOOP;

  -- Pending dated executions receive a new immutable point version with the edited definition.
  SELECT id INTO sid FROM public.route_schedules WHERE route_id = rid;
  IF sid IS NOT NULL THEN
    FOR occurrence IN
      SELECT id, code, version, scheduled_for
      FROM public.routes run
      WHERE run.schedule_id = sid
        AND run.scheduled_at >= now()
        AND run.status = 'atribuida'
        AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = run.id)
      FOR UPDATE
    LOOP
      occurrence_version := occurrence.version + 1;
      UPDATE public.routes
        SET name = n,
            code = left(c, 8) || '-' || substr(md5(sid::text), 1, 12) || '-' || to_char(occurrence.scheduled_for, 'YYYYMMDD'),
            version = occurrence_version,
            updated_at = now()
        WHERE id = occurrence.id;
      i := 0;
      FOR p IN SELECT * FROM jsonb_array_elements(_points) LOOP
        i := i + 1;
        INSERT INTO public.route_points(id, route_id, route_version, position, name, address)
        VALUES (p->>'id', occurrence.id, occurrence_version, i, trim(p->>'name'), trim(p->>'address'));
      END LOOP;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('id', rid, 'version', nv);
END $$;

CREATE OR REPLACE FUNCTION public.admin_assign_route(_route_id text, _collaborator_id text, _vehicle_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.routes;
  st text;
  sid uuid;
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.routes WHERE id = _route_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF r.schedule_id IS NOT NULL THEN RAISE EXCEPTION 'execucao_programada_nao_editavel' USING ERRCODE = '55000'; END IF;
  IF r.status NOT IN ('rascunho','disponivel','atribuida') OR EXISTS (
    SELECT 1 FROM public.route_events WHERE route_id = r.id
  ) THEN RAISE EXCEPTION 'rota_nao_editavel' USING ERRCODE = '55000'; END IF;
  IF _collaborator_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.collaborators WHERE id = _collaborator_id AND status = 'ativo' FOR SHARE
  ) THEN RAISE EXCEPTION 'colaborador_indisponivel' USING ERRCODE = '55000'; END IF;
  IF _vehicle_id IS NOT NULL AND _vehicle_id IS DISTINCT FROM r.vehicle_id AND NOT EXISTS (
    SELECT 1 FROM public.vehicles WHERE id = _vehicle_id AND status = 'disponivel' FOR SHARE
  ) THEN RAISE EXCEPTION 'veiculo_indisponivel' USING ERRCODE = '55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = r.id AND route_version = r.version) THEN
    RAISE EXCEPTION 'rota_sem_pontos' USING ERRCODE = '55000';
  END IF;

  st := CASE WHEN _collaborator_id IS NULL THEN 'disponivel' ELSE 'atribuida' END;
  UPDATE public.routes
    SET collaborator_id = _collaborator_id, vehicle_id = _vehicle_id, status = st, updated_at = now()
    WHERE id = r.id;

  SELECT id INTO sid FROM public.route_schedules WHERE route_id = r.id;
  IF sid IS NOT NULL THEN
    UPDATE public.routes run
      SET collaborator_id = _collaborator_id, vehicle_id = _vehicle_id,
          status = st, updated_at = now()
      WHERE run.schedule_id = sid
        AND run.scheduled_at >= now()
        AND run.status = 'atribuida'
        AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = run.id);
  END IF;
  RETURN jsonb_build_object('id', r.id, 'status', st);
END $$;

CREATE OR REPLACE FUNCTION public.admin_save_route_schedule(
  _route_id text,
  _active boolean,
  _weekdays integer[],
  _starts_on date,
  _ends_on date,
  _scheduled_time time without time zone
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r public.routes;
  sid uuid;
  v_time_zone text := 'America/Sao_Paulo';
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.routes WHERE id = _route_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'rota_inexistente' USING ERRCODE = 'P0002'; END IF;
  IF r.schedule_id IS NOT NULL THEN RAISE EXCEPTION 'execucao_programada_nao_editavel' USING ERRCODE = '55000'; END IF;
  IF r.status NOT IN ('rascunho','disponivel','atribuida') OR EXISTS (
    SELECT 1 FROM public.route_events WHERE route_id = r.id
  ) THEN RAISE EXCEPTION 'rota_nao_editavel' USING ERRCODE = '55000'; END IF;

  SELECT id INTO sid FROM public.route_schedules WHERE route_id = r.id;
  IF NOT _active AND sid IS NULL THEN
    RETURN jsonb_build_object('active', false);
  END IF;
  IF _active THEN
    IF _weekdays IS NULL OR cardinality(_weekdays) NOT BETWEEN 1 AND 7
      OR EXISTS (SELECT 1 FROM unnest(_weekdays) AS day_number WHERE day_number < 1 OR day_number > 7)
      OR cardinality(_weekdays) <> (SELECT count(DISTINCT day_number) FROM unnest(_weekdays) AS day_number)
    THEN RAISE EXCEPTION 'dias_invalidos' USING ERRCODE = '22023'; END IF;
    IF _starts_on IS NULL OR (_ends_on IS NOT NULL AND _ends_on < _starts_on) THEN
      RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
    END IF;
    IF _scheduled_time IS NULL THEN RAISE EXCEPTION 'horario_invalido' USING ERRCODE = '22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = r.id AND route_version = r.version) THEN
      RAISE EXCEPTION 'rota_sem_pontos' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.route_schedules(route_id, weekdays, starts_on, ends_on, scheduled_time, time_zone, active, updated_by)
  VALUES (r.id, coalesce(_weekdays, ARRAY[1,2,3,4,5,6,7]), coalesce(_starts_on, current_date), _ends_on,
          coalesce(_scheduled_time, time '08:00'), v_time_zone, _active, auth.uid())
  ON CONFLICT (route_id) DO UPDATE SET
    weekdays = EXCLUDED.weekdays,
    starts_on = EXCLUDED.starts_on,
    ends_on = EXCLUDED.ends_on,
    scheduled_time = EXCLUDED.scheduled_time,
    time_zone = EXCLUDED.time_zone,
    active = EXCLUDED.active,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
  RETURNING id INTO sid;

  IF _active THEN
    UPDATE public.routes run
      SET scheduled_at = ((run.scheduled_for + _scheduled_time) AT TIME ZONE v_time_zone),
          updated_at = now()
      WHERE run.schedule_id = sid
        AND run.scheduled_for >= (now() AT TIME ZONE v_time_zone)::date
        AND run.status = 'atribuida'
        AND run.scheduled_for >= _starts_on
        AND (_ends_on IS NULL OR run.scheduled_for <= _ends_on)
        AND extract(isodow FROM run.scheduled_for)::integer = ANY (_weekdays)
        AND NOT EXISTS (SELECT 1 FROM public.route_events e WHERE e.route_id = run.id);
  END IF;

  RETURN jsonb_build_object('id', sid, 'active', _active);
END $$;

CREATE OR REPLACE FUNCTION public._materialize_route_occurrences(_days integer DEFAULT 14)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  schedule_row record;
  run_day date;
  first_day date;
  last_day date;
  instance_id text;
  instance_code text;
  created_count integer := 0;
  window_days integer;
BEGIN
  IF _days IS NULL OR _days < 1 OR _days > 30 THEN RAISE EXCEPTION 'dias_invalidos' USING ERRCODE = '22023'; END IF;
  window_days := _days;
  FOR schedule_row IN
    SELECT s.id, s.route_id, s.weekdays, s.starts_on, s.ends_on, s.scheduled_time, s.time_zone,
           r.code, r.name, r.version, r.collaborator_id, r.vehicle_id
    FROM public.route_schedules s
    JOIN public.routes r ON r.id = s.route_id
    WHERE s.active AND r.status = 'atribuida' AND r.collaborator_id IS NOT NULL
    ORDER BY s.starts_on, s.route_id
  LOOP
    first_day := greatest((now() AT TIME ZONE schedule_row.time_zone)::date, schedule_row.starts_on);
    last_day := least(
      (now() AT TIME ZONE schedule_row.time_zone)::date + window_days - 1,
      coalesce(schedule_row.ends_on, (now() AT TIME ZONE schedule_row.time_zone)::date + window_days - 1)
    );
    IF first_day > last_day THEN CONTINUE; END IF;

    FOR run_day IN
      SELECT day_value::date
      FROM generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') AS days(day_value)
    LOOP
      IF extract(isodow FROM run_day)::integer <> ALL (schedule_row.weekdays) THEN CONTINUE; END IF;
      instance_code := left(schedule_row.code, 8) || '-' || substr(md5(schedule_row.id::text), 1, 12) || '-' || to_char(run_day, 'YYYYMMDD');
      instance_id := NULL;
      INSERT INTO public.routes(
        id, code, name, status, collaborator_id, vehicle_id, version,
        schedule_id, scheduled_for, scheduled_at
      )
      VALUES (
        'r' || replace(gen_random_uuid()::text, '-', ''),
        instance_code,
        schedule_row.name,
        'atribuida',
        schedule_row.collaborator_id,
        schedule_row.vehicle_id,
        1,
        schedule_row.id,
        run_day,
        ((run_day + schedule_row.scheduled_time) AT TIME ZONE schedule_row.time_zone)
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO instance_id;

      IF instance_id IS NULL THEN CONTINUE; END IF;
      INSERT INTO public.route_points(id, route_id, route_version, position, name, address, lat, lng)
      SELECT p.id, instance_id, 1, p.position, p.name, p.address, p.lat, p.lng
      FROM public.route_points p
      WHERE p.route_id = schedule_row.route_id AND p.route_version = schedule_row.version
      ORDER BY p.position;
      created_count := created_count + 1;
    END LOOP;
  END LOOP;
  RETURN created_count;
END $$;

REVOKE ALL ON FUNCTION public._materialize_route_occurrences(integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_materialize_route_occurrences()
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN public._materialize_route_occurrences(14);
END $$;
REVOKE ALL ON FUNCTION public.admin_materialize_route_occurrences() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_materialize_route_occurrences() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_save_route_schedule(text, boolean, integer[], date, date, time without time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_route_schedule(text, boolean, integer[], date, date, time without time zone) TO authenticated;

CREATE OR REPLACE FUNCTION public.mobile_pull(_since timestamp with time zone DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c text := public.my_collaborator_id();
  materialized integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  materialized := public._materialize_route_occurrences(14);
  RETURN jsonb_build_object(
    'server_time', now(),
    'collaborator', (SELECT to_jsonb(x) FROM (SELECT id, name, matricula, status FROM public.collaborators WHERE id = c) x),
    'routes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.code, 'name', r.name, 'status', r.status, 'version', r.version,
        'vehicle_plate', v.plate, 'scheduled_at', r.scheduled_at,
        'points', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id', p.id, 'position', p.position, 'name', p.name, 'address', p.address, 'lat', p.lat, 'lng', p.lng) ORDER BY p.position)
          FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version
        ), '[]'::jsonb)
      ) ORDER BY r.scheduled_at NULLS LAST, r.code)
      FROM public.routes r
      LEFT JOIN public.vehicles v ON v.id = r.vehicle_id
      WHERE r.collaborator_id = c
        AND r.status IN ('atribuida','em_andamento')
        AND NOT EXISTS (SELECT 1 FROM public.route_schedules s WHERE s.route_id = r.id)
    ), '[]'::jsonb),
    'changes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'route_id', ch.route_id, 'description', ch.description, 'new_points', ch.new_points, 'status', ch.status, 'expires_at', ch.expires_at))
      FROM public.route_changes ch
      JOIN public.routes r ON r.id = ch.route_id
      WHERE r.collaborator_id = c AND ch.status IN ('pendente','recebida') AND (ch.expires_at IS NULL OR ch.expires_at > now())
    ), '[]'::jsonb),
    'confirmed_event_ids', COALESCE((
      SELECT jsonb_agg(e.id) FROM public.route_events e
      WHERE e.collaborator_id = c AND (_since IS NULL OR e.received_at > _since)
    ), '[]'::jsonb)
  );
END $$;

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
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  IF jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events) > 200 THEN RAISE EXCEPTION 'Invalid batch'; END IF;

  FOR ev IN SELECT * FROM jsonb_array_elements(_events) LOOP
    reason := NULL;
    expected_point := NULL;
    open_point := NULL;
    open_at := NULL;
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
      ELSIF et = 'chegada_unidade' THEN
        SELECT p.id INTO expected_point
        FROM public.route_points p
        WHERE p.route_id = r.id AND p.route_version = r.version
          AND NOT EXISTS (
            SELECT 1 FROM public.route_events d
            WHERE d.route_id = r.id AND d.event_type = 'saida_unidade' AND d.point_id = p.id
          )
        ORDER BY p.position
        LIMIT 1;
        IF EXISTS (
          SELECT 1 FROM public.route_events a
          WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade'
            AND NOT EXISTS (
              SELECT 1 FROM public.route_events d
              WHERE d.route_id = a.route_id AND d.event_type = 'saida_unidade'
                AND d.point_id = a.point_id AND d.occurred_at >= a.occurred_at
            )
        ) THEN
          reason := 'saida_unidade_pendente';
        ELSIF expected_point IS NULL OR ev->>'point_id' IS DISTINCT FROM expected_point THEN
          reason := 'chegada_fora_de_sequencia';
        END IF;
      ELSIF et = 'saida_unidade' THEN
        SELECT a.point_id, a.occurred_at INTO open_point, open_at
        FROM public.route_events a
        WHERE a.route_id = r.id AND a.event_type = 'chegada_unidade'
          AND NOT EXISTS (
            SELECT 1 FROM public.route_events d
            WHERE d.route_id = a.route_id AND d.event_type = 'saida_unidade'
              AND d.point_id = a.point_id AND d.occurred_at >= a.occurred_at
          )
        ORDER BY a.occurred_at DESC
        LIMIT 1;
        IF open_point IS NULL THEN
          reason := 'saida_sem_chegada';
        ELSIF ev->>'point_id' IS DISTINCT FROM open_point THEN
          reason := 'saida_unidade_divergente';
        ELSIF (ev->>'occurred_at')::timestamptz < open_at THEN
          reason := 'data_antes_da_chegada';
        END IF;
      ELSIF et = 'finalizacao' AND EXISTS (
        SELECT 1 FROM public.route_points p
        WHERE p.route_id = r.id AND p.route_version = r.version
          AND NOT EXISTS (
            SELECT 1 FROM public.route_events d
            WHERE d.route_id = r.id AND d.event_type = 'saida_unidade' AND d.point_id = p.id
          )
      ) THEN
        reason := 'unidades_pendentes';
      END IF;

      IF reason IS NULL THEN
        INSERT INTO public.route_events(
          id, route_id, collaborator_id, event_type, point_id, note, category,
          lat, lng, accuracy, occurred_at, device_id, submitted_by
        )
        VALUES (
          eid, r.id, c, et, ev->>'point_id', left(ev->>'note', 1000), left(ev->>'category', 80),
          (ev->>'lat')::double precision, (ev->>'lng')::double precision, (ev->>'accuracy')::double precision,
          (ev->>'occurred_at')::timestamptz, left(ev->>'device_id', 80), auth.uid()
        );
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
