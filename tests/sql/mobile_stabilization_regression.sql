-- Runs only on the synthetic fixture. Uses yesterday for delayed events.
BEGIN;
DO $$
DECLARE
  start_at timestamptz := now() - interval '1 day';
  evt jsonb;
  result jsonb;
  finished timestamptz;
  result_status text;
  reason text;
  before_count bigint;
  after_count bigint;
  step record;
BEGIN
  IF current_database() <> 'rota_regression' THEN RAISE EXCEPTION 'isolated test only'; END IF;
  SELECT count(*) INTO before_count FROM public.routes;
  result := public.mobile_pull(NULL);
  SELECT count(*) INTO after_count FROM public.routes;
  IF before_count <> after_count OR jsonb_array_length(result->'routes') <> 1 THEN
    RAISE EXCEPTION 'pull must be read-only and scoped to caller';
  END IF;

  FOR step IN SELECT * FROM (VALUES
    (1,'r-other','inicio',NULL,0.0,0.0,5.0,0,'rejeitado','rota_nao_atribuida'),
    (2,'r-test','inicio',NULL,0.0,0.0,5.0,0,'confirmado',NULL),
    (3,'r-test','localizacao',NULL,0.0,0.0,5.0,-1,'rejeitado','data_antes_do_inicio'),
    (4,'r-test','chegada_unidade','p1',0.0005,0.0,5.0,60,'rejeitado','fora_da_area'),
    (5,'r-test','chegada_unidade','p1',0.0,0.0,51.0,60,'rejeitado','gps_impreciso'),
    (6,'r-test','chegada_unidade','p1',0.0004,0.0,5.0,60,'confirmado',NULL),
    (7,'r-test','saida_unidade','p1',0.0,0.0,5.0,120,'confirmado',NULL),
    (8,'r-test','localizacao',NULL,0.0,0.0,5.0,28801,'rejeitado','limite_rastreamento'),
    (9,'r-test','finalizacao',NULL,0.0,0.0,5.0,100,'rejeitado','data_antes_do_ultimo_evento'),
    (10,'r-test','finalizacao',NULL,0.0,0.0,5.0,180,'confirmado',NULL),
    (11,'r-test','localizacao',NULL,0.0,0.0,5.0,90,'confirmado',NULL),
    (12,'r-test','localizacao',NULL,0.0,0.0,5.0,181,'rejeitado','data_apos_finalizacao'),
    (11,'r-test','localizacao',NULL,0.0,0.0,5.0,90,'confirmado',NULL)
  ) AS x(seq,rid,kind,point,lat,lng,accuracy,seconds,expected,expected_reason)
  LOOP
    evt := jsonb_build_object('id',lpad(step.seq::text,8,'0') || '-0000-0000-0000-000000000001','route_id',step.rid,
      'type',step.kind,'point_id',step.point,'lat',step.lat,'lng',step.lng,'accuracy',step.accuracy,
      'occurred_at',start_at + make_interval(secs => step.seconds),'device_id','synthetic');
    result := public.mobile_push_events(jsonb_build_array(evt))->0;
    result_status := result->>'status';
    reason := result->>'reason';
    IF result_status IS DISTINCT FROM step.expected OR reason IS DISTINCT FROM step.expected_reason THEN
      RAISE EXCEPTION 'step % expected % / %, got % / %',step.seq,step.expected,step.expected_reason,result_status,reason;
    END IF;
  END LOOP;
  SELECT finished_at INTO finished FROM public.routes WHERE id='r-test';
  IF finished IS DISTINCT FROM start_at + interval '180 seconds' THEN
    RAISE EXCEPTION 'offline finalization timestamp not preserved';
  END IF;
  IF (SELECT count(*) FROM public.route_events WHERE route_id='r-test') <> 5 THEN
    RAISE EXCEPTION 'duplicate or rejected event was stored';
  END IF;
  RAISE NOTICE 'PASS: read-only pull, authorization, chronology, 50m, accuracy, 8h, offline finalization and idempotent late GPS';
END $$;
ROLLBACK;
