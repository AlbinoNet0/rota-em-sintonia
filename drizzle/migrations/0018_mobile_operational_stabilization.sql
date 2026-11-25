-- Replaces only existing RPC definitions; preserves ownership, grants and history.
-- Captured from production 2026-11-25; review and test in isolated database before deployment.
BEGIN;
CREATE OR REPLACE FUNCTION public.mobile_pull(_since timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c text := public.my_collaborator_id();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  RETURN jsonb_build_object(
    'server_time', now(),
    'collaborator', (SELECT to_jsonb(x) FROM (SELECT id, name, matricula, status FROM public.collaborators WHERE id = c) x),
    'routes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', coalesce(s.code,g.code,source.code,r.code), 'display_number',r.display_number, 'service_date',r.scheduled_for, 'subroute_code',s.code, 'name', r.name, 'status', r.status, 'version', r.version,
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
      LEFT JOIN public.route_subroutes s ON s.id = r.subroute_id LEFT JOIN public.route_schedules rs ON rs.id=r.schedule_id LEFT JOIN public.routes source ON source.id=rs.route_id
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
END $function$;

CREATE OR REPLACE FUNCTION public.mobile_push_events(_events jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  event_at timestamptz;
  target_lat double precision;
  target_lng double precision;
  distance_m double precision;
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
      event_at := (ev->>'occurred_at')::timestamptz;
      SELECT * INTO r FROM public.routes WHERE id = ev->>'route_id' FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.route_events WHERE id = eid AND route_id = r.id AND collaborator_id = c) THEN
        result := result || jsonb_build_object('id', eid, 'status', 'confirmado');
        CONTINUE;
      END IF;

      IF r.id IS NULL OR r.collaborator_id IS DISTINCT FROM c THEN
        reason := 'rota_nao_atribuida';
      ELSIF et NOT IN ('inicio','marcador','ocorrencia','localizacao','finalizacao','chegada_unidade','saida_unidade') THEN
        reason := 'tipo_invalido';
      ELSIF r.status IN ('finalizada','incompleta') AND NOT (r.status = 'finalizada' AND et = 'localizacao') THEN
        reason := 'rota_encerrada';
      ELSIF et = 'inicio' AND r.subroute_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.route_events s WHERE s.route_id = r.id AND s.event_type = 'inicio'
      ) THEN
        reason := 'rota_ja_iniciada';
      ELSIF et = 'inicio' AND r.subroute_id IS NOT NULL AND (ev->>'point_id') IS DISTINCT FROM (
        SELECT p.id FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version ORDER BY p.position LIMIT 1
      ) THEN
        reason := 'ponto_origem_invalido';
      ELSIF et <> 'inicio' AND r.status <> 'em_andamento' AND NOT (et = 'localizacao' AND r.status = 'finalizada') THEN
        reason := 'rota_nao_iniciada';
      ELSIF event_at IS NULL OR NOT isfinite(event_at) THEN
        reason := 'dados_invalidos';
      ELSIF event_at > now() + interval '10 minutes' THEN
        reason := 'data_futura';
      ELSIF et <> 'inicio' AND (r.started_at IS NULL OR event_at < r.started_at) THEN
        reason := 'data_antes_do_inicio';
      ELSIF et = 'localizacao' AND event_at > r.started_at + interval '8 hours' THEN
        reason := 'limite_rastreamento';
      ELSIF et = 'localizacao' AND r.status = 'finalizada' AND (r.finished_at IS NULL OR event_at > r.finished_at) THEN
        reason := 'data_apos_finalizacao';
      ELSIF et = 'finalizacao' AND EXISTS (
        SELECT 1 FROM public.route_events e WHERE e.route_id = r.id AND e.occurred_at > event_at
      ) THEN
        reason := 'data_antes_do_ultimo_evento';
      ELSIF et = 'inicio' AND r.status <> 'atribuida' THEN
        reason := 'rota_ja_iniciada';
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

      -- Validate all location samples, and enforce geofence on visits and the
      -- initial departure of a subroute. Use the immutable current point version.
      IF reason IS NULL AND (et IN ('localizacao','chegada_unidade','saida_unidade') OR (et = 'inicio' AND r.subroute_id IS NOT NULL)) THEN
        IF nullif(ev->>'lat','') IS NULL OR nullif(ev->>'lng','') IS NULL OR nullif(ev->>'accuracy','') IS NULL THEN
          reason := 'localizacao_obrigatoria';
        ELSIF (ev->>'lat')::double precision NOT BETWEEN -90 AND 90
          OR (ev->>'lng')::double precision NOT BETWEEN -180 AND 180
          OR (ev->>'accuracy')::double precision NOT BETWEEN 0.1 AND 10000 THEN
          reason := 'localizacao_invalida';
        ELSIF et <> 'localizacao' THEN
          SELECT p.lat,p.lng INTO target_lat,target_lng FROM public.route_points p
            WHERE p.route_id = r.id AND p.route_version = r.version AND p.id = ev->>'point_id';
          IF target_lat IS NULL OR target_lng IS NULL OR target_lat NOT BETWEEN -90 AND 90 OR target_lng NOT BETWEEN -180 AND 180 THEN
            reason := 'ponto_sem_coordenadas';
          ELSIF (ev->>'accuracy')::double precision > 50 THEN
            reason := 'gps_impreciso';
          ELSE
            distance_m := 6371000 * 2 * asin(sqrt(least(1.0, greatest(0.0,
              power(sin(radians((ev->>'lat')::double precision - target_lat) / 2), 2)
              + cos(radians(target_lat)) * cos(radians((ev->>'lat')::double precision))
                * power(sin(radians((ev->>'lng')::double precision - target_lng) / 2), 2)
            ))));
            IF distance_m > 50 THEN reason := 'fora_da_area'; END IF;
          END IF;
        END IF;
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
          UPDATE public.routes SET status = 'finalizada', finished_at = event_at, updated_at = now() WHERE id = r.id;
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
END $function$;
COMMIT;
