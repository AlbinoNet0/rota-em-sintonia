-- Critical follow-up 2026-11-19: don't materialize incomplete sub-route templates.
-- Reproduced ERROR 23514 routes_schedule_occurrence_fields_check from an active
-- sub-route whose initial stop lacked departure_time.
-- Some incomplete slots are intentional drafts; retain all existing data.
BEGIN;

CREATE OR REPLACE FUNCTION public._materialize_route_subroute_occurrences(_days integer DEFAULT 14)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      -- A template can contain blank stop slots while it is being configured.
      -- It must not materialize before it has a complete timed sequence.
      AND first_stop.departure_time IS NOT NULL
      AND (SELECT count(*) FROM public.route_subroute_stops st WHERE st.subroute_id=s.id) >= 2
      AND NOT EXISTS (
        SELECT 1 FROM public.route_subroute_stops st
        WHERE st.subroute_id=s.id
          AND (
            (st.position=1 AND (st.departure_time IS NULL OR st.arrival_time IS NOT NULL))
            OR (
              st.position=(SELECT max(st2.position) FROM public.route_subroute_stops st2 WHERE st2.subroute_id=s.id)
              AND (st.arrival_time IS NULL OR st.departure_time IS NOT NULL)
            )
            OR (
              st.position>1
              AND st.position<(SELECT max(st2.position) FROM public.route_subroute_stops st2 WHERE st2.subroute_id=s.id)
              AND (st.arrival_time IS NULL OR st.departure_time IS NULL)
            )
          )
      )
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
      WHERE (
        routes.name,
        routes.vehicle_id,
        routes.assignment_source,
        routes.scheduled_at,
        routes.collaborator_id,
        routes.status
      ) IS DISTINCT FROM (
        EXCLUDED.name,
        EXCLUDED.vehicle_id,
        EXCLUDED.assignment_source,
        EXCLUDED.scheduled_at,
        CASE WHEN routes.status IN ('atribuida','disponivel') AND NOT EXISTS (
          SELECT 1 FROM public.route_events e WHERE e.route_id = routes.id
        ) THEN EXCLUDED.collaborator_id ELSE routes.collaborator_id END,
        CASE WHEN routes.status IN ('atribuida','disponivel') AND EXCLUDED.collaborator_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.route_events e WHERE e.route_id = routes.id
        ) THEN 'atribuida' ELSE routes.status END
      )
      RETURNING id INTO occurrence_id;
      -- Even on a conflict with no update, preserve the missing-points repair.
      IF occurrence_id IS NULL THEN
        SELECT id INTO occurrence_id FROM public.routes
        WHERE subroute_id = definition.subroute_id AND scheduled_for = run_day;
      END IF;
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
END $function$;

COMMIT;
