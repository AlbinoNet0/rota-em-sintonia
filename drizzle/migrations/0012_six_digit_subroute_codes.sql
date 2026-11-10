-- Migracao idempotente. Registro do backfill ja executado no ambiente ativo.
BEGIN;
LOCK TABLE public.route_subroutes, public.routes IN ACCESS EXCLUSIVE MODE;
DO $preflight$
BEGIN
 IF EXISTS (
   SELECT 1 FROM public.route_subroutes
   WHERE code !~ '^SR-[0-9]{4,6}$' OR substring(code from 4)::integer NOT BETWEEN 1 AND 999999
 ) THEN RAISE EXCEPTION 'subroute_code_invalid'; END IF;
 IF EXISTS (
   SELECT 1 FROM (
      SELECT 'SR-'||lpad(substring(code from 4)::integer::text,6,'0') AS normalized FROM public.route_subroutes
   ) t GROUP BY normalized HAVING count(*)>1
 ) THEN RAISE EXCEPTION 'subroute_code_collision'; END IF;
 IF EXISTS (
   SELECT 1 FROM (
      SELECT 'SR-'||lpad(display_number::text,6,'0') AS normalized FROM public.routes WHERE subroute_id IS NOT NULL
   ) t GROUP BY normalized HAVING count(*)>1
 ) THEN RAISE EXCEPTION 'occurrence_code_collision'; END IF;
END $preflight$;

CREATE OR REPLACE FUNCTION public.allocate_route_identifier()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 n integer;
 prefix text;
 number_part integer;
BEGIN
 PERFORM pg_advisory_xact_lock(20261110,1);
 IF TG_TABLE_NAME = 'routes' THEN
   IF TG_OP = 'INSERT' THEN
     IF NEW.subroute_id IS NOT NULL THEN
       SELECT display_number INTO n FROM public.routes
       WHERE subroute_id=NEW.subroute_id AND scheduled_for=NEW.scheduled_for;
     ELSIF NEW.schedule_id IS NOT NULL THEN
       SELECT display_number INTO n FROM public.routes
       WHERE schedule_id=NEW.schedule_id AND scheduled_for=NEW.scheduled_for;
     END IF;
     IF n IS NULL THEN
       SELECT min(x) INTO n FROM generate_series(1,9999) x
       WHERE NOT EXISTS (SELECT 1 FROM public.routes r WHERE r.display_number = x);
     END IF;
     IF n IS NULL THEN
       RAISE EXCEPTION 'identificadores_esgotados' USING ERRCODE='54000';
     END IF;
     NEW.display_number := n;
   END IF;
   IF NEW.subroute_id IS NOT NULL THEN
     NEW.code := 'SR-' || lpad(NEW.display_number::text, 6, '0');
     RETURN NEW;
   END IF;
   IF NEW.route_group_id IS NOT NULL OR NEW.schedule_id IS NOT NULL THEN RETURN NEW; END IF;
   prefix := 'RT-';
 ELSIF TG_TABLE_NAME = 'route_groups' THEN
   prefix := 'RT-';
 ELSE
   prefix := 'SR-';
   IF TG_OP = 'UPDATE' AND NEW.code IS DISTINCT FROM OLD.code
      AND NOT (
         OLD.code ~ '^SR-[0-9]{4}$' AND NEW.code ~ '^SR-[0-9]{6}$'
         AND substring(OLD.code from 4)::integer = substring(NEW.code from 4)::integer
      ) THEN RAISE EXCEPTION 'codigo_subrota_imutavel'; END IF;
 END IF;

 IF prefix = 'SR-' THEN
   IF coalesce(trim(NEW.code),'') = '' THEN
     SELECT coalesce(max(substring(code from 4)::integer),0)+1 INTO n
     FROM public.route_subroutes;
     IF n > 999999 THEN RAISE EXCEPTION 'identificadores_esgotados' USING ERRCODE='54000'; END IF;
     NEW.code := 'SR-' || lpad(n::text,6,'0');
   ELSIF NEW.code ~ '^SR-[0-9]{1,6}$' THEN
     number_part := substring(NEW.code from 4)::integer;
     IF number_part NOT BETWEEN 1 AND 999999 THEN
       RAISE EXCEPTION 'codigo_invalido' USING ERRCODE='22023';
     END IF;
     NEW.code := 'SR-' || lpad(number_part::text,6,'0');
   ELSE
     RAISE EXCEPTION 'codigo_invalido' USING ERRCODE='22023';
   END IF;
 ELSE
   IF coalesce(trim(NEW.code),'') = '' THEN
     SELECT min(x) INTO n FROM generate_series(1,9999) x
     WHERE NOT EXISTS (SELECT 1 FROM public.route_groups g
       WHERE g.code='RT-'||lpad(x::text,4,'0'))
       AND NOT EXISTS (SELECT 1 FROM public.routes r
       WHERE r.route_group_id IS NULL AND r.schedule_id IS NULL
         AND r.code='RT-'||lpad(x::text,4,'0'));
     IF n IS NULL THEN RAISE EXCEPTION 'identificadores_esgotados' USING ERRCODE='54000'; END IF;
     NEW.code := 'RT-' || lpad(n::text,4,'0');
   ELSIF NEW.code ~ '^RT-[0-9]{1,4}$'
     AND substring(NEW.code from 4)::integer BETWEEN 1 AND 9999 THEN
     NEW.code := 'RT-' || lpad(substring(NEW.code from 4)::integer::text,4,'0');
   ELSE
     RAISE EXCEPTION 'codigo_invalido' USING ERRCODE='22023';
   END IF;
   IF EXISTS (SELECT 1 FROM public.route_groups
              WHERE code=NEW.code AND (TG_TABLE_NAME<>'route_groups' OR id<>NEW.id))
     OR EXISTS (SELECT 1 FROM public.routes
                WHERE route_group_id IS NULL AND schedule_id IS NULL
                 AND code=NEW.code AND (TG_TABLE_NAME<>'routes' OR id<>NEW.id)) THEN
       RAISE EXCEPTION 'codigo_duplicado' USING ERRCODE='23505';
   END IF;
 END IF;
 RETURN NEW;
END
$function$
;

ALTER TABLE public.route_subroutes DROP CONSTRAINT IF EXISTS route_subroutes_four_digit_code;
UPDATE public.route_subroutes SET code='SR-'||lpad(substring(code from 4)::integer::text,6,'0')
WHERE code ~ '^SR-[0-9]{4}$';
DO $constraint$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.route_subroutes'::regclass AND conname='route_subroutes_six_digit_code') THEN
  ALTER TABLE public.route_subroutes ADD CONSTRAINT route_subroutes_six_digit_code
    CHECK (code ~ '^SR-[0-9]{6}$' AND code <> 'SR-000000');
 END IF;
END $constraint$;

UPDATE public.routes SET code='SR-'||lpad(display_number::text,6,'0')
WHERE subroute_id IS NOT NULL AND code IS DISTINCT FROM 'SR-'||lpad(display_number::text,6,'0');
DO $constraint$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.routes'::regclass AND conname='routes_subroute_six_digit_code') THEN
   ALTER TABLE public.routes ADD CONSTRAINT routes_subroute_six_digit_code
     CHECK (subroute_id IS NULL OR (code ~ '^SR-[0-9]{6}$' AND code <> 'SR-000000'));
 END IF;
END $constraint$;
COMMIT;
