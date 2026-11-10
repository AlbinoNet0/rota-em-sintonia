LOCK TABLE public.route_groups,public.route_subroutes,public.routes IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.route_groups ADD COLUMN IF NOT EXISTS original_code text;
ALTER TABLE public.route_subroutes ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.routes ADD COLUMN IF NOT EXISTS original_display_number integer;
ALTER TABLE public.routes ALTER COLUMN display_number DROP IDENTITY IF EXISTS;
DO $$ BEGIN IF (SELECT count(*) FROM public.routes)>9999 OR (SELECT count(*) FROM public.route_subroutes)>9999 OR (SELECT count(*) FROM public.route_groups)>9999 THEN RAISE EXCEPTION 'identificadores_esgotados'; END IF; END $$;
UPDATE public.routes SET original_display_number=display_number WHERE original_display_number IS NULL;
UPDATE public.routes SET display_number=900000+t.n FROM(SELECT id,row_number() OVER(ORDER BY original_display_number,id)::integer n FROM public.routes)t WHERE routes.id=t.id;
UPDATE public.routes SET display_number=t.n FROM(SELECT id,row_number() OVER(ORDER BY original_display_number,id)::integer n FROM public.routes)t WHERE routes.id=t.id;
UPDATE public.route_groups SET original_code=code WHERE original_code IS NULL;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.route_groups WHERE original_code ~ '^RT-[0-9]{1,4}$' GROUP BY substring(original_code from 4)::integer HAVING count(*)>1) THEN RAISE EXCEPTION 'codigo_duplicado_normalizacao'; END IF; END $$;
UPDATE public.route_groups SET code='RT-'||lpad(t.n::text,4,'0') FROM(SELECT id,row_number() OVER(ORDER BY created_at,id) n FROM public.route_groups)t WHERE route_groups.id=t.id;
UPDATE public.route_subroutes SET code='SR-'||lpad(t.n::text,4,'0') FROM(SELECT id,row_number() OVER(ORDER BY updated_at,id) n FROM public.route_subroutes)t WHERE route_subroutes.id=t.id AND code IS NULL;
ALTER TABLE public.routes ADD CONSTRAINT routes_display_number_four_digits CHECK(display_number BETWEEN 1 AND 9999);
ALTER TABLE public.route_groups ADD CONSTRAINT route_groups_four_digit_code CHECK(code ~ '^RT-[0-9]{4}$' AND code<>'RT-0000');
ALTER TABLE public.route_subroutes ADD CONSTRAINT route_subroutes_four_digit_code CHECK(code IS NOT NULL AND code ~ '^SR-[0-9]{4}$' AND code<>'SR-0000');
CREATE UNIQUE INDEX IF NOT EXISTS route_subroutes_code_unique ON public.route_subroutes(code);
CREATE OR REPLACE FUNCTION public.allocate_route_identifier() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE n integer; prefix text; BEGIN
PERFORM pg_advisory_xact_lock(20261110,1);
IF TG_TABLE_NAME='routes' THEN
 IF TG_OP='INSERT' THEN
 IF NEW.subroute_id IS NOT NULL THEN SELECT display_number INTO n FROM public.routes WHERE subroute_id=NEW.subroute_id AND scheduled_for=NEW.scheduled_for; ELSIF NEW.schedule_id IS NOT NULL THEN SELECT display_number INTO n FROM public.routes WHERE schedule_id=NEW.schedule_id AND scheduled_for=NEW.scheduled_for; END IF;
 IF n IS NULL THEN SELECT min(x) INTO n FROM generate_series(1,9999)x WHERE NOT EXISTS(SELECT 1 FROM public.routes WHERE display_number=x); END IF;
 IF n IS NULL THEN RAISE EXCEPTION 'identificadores_esgotados' USING ERRCODE='54000'; END IF; NEW.display_number:=n; END IF;
 IF NEW.route_group_id IS NOT NULL OR NEW.schedule_id IS NOT NULL THEN RETURN NEW; END IF; prefix:='RT-';
ELSIF TG_TABLE_NAME='route_groups' THEN prefix:='RT-'; ELSE prefix:='SR-'; IF TG_OP='UPDATE' AND NEW.code IS DISTINCT FROM OLD.code THEN RAISE EXCEPTION 'codigo_subrota_imutavel'; END IF; END IF;
IF coalesce(trim(NEW.code),'')='' THEN
 SELECT min(x) INTO n FROM generate_series(1,9999)x WHERE (prefix='SR-' AND NOT EXISTS(SELECT 1 FROM public.route_subroutes WHERE code=prefix||lpad(x::text,4,'0'))) OR (prefix='RT-' AND NOT EXISTS(SELECT 1 FROM public.route_groups WHERE code=prefix||lpad(x::text,4,'0')) AND NOT EXISTS(SELECT 1 FROM public.routes WHERE route_group_id IS NULL AND schedule_id IS NULL AND code=prefix||lpad(x::text,4,'0')));
 IF n IS NULL THEN RAISE EXCEPTION 'identificadores_esgotados' USING ERRCODE='54000'; END IF; NEW.code:=prefix||lpad(n::text,4,'0');
ELSIF NEW.code ~ ('^'||prefix||'[0-9]{1,4}$') AND substring(NEW.code from 4)::integer BETWEEN 1 AND 9999 THEN NEW.code:=prefix||lpad(substring(NEW.code from 4)::integer::text,4,'0'); ELSE RAISE EXCEPTION 'codigo_invalido' USING ERRCODE='22023'; END IF;
IF prefix='RT-' AND (EXISTS(SELECT 1 FROM public.route_groups WHERE code=NEW.code AND(TG_TABLE_NAME<>'route_groups' OR id<>NEW.id)) OR EXISTS(SELECT 1 FROM public.routes WHERE route_group_id IS NULL AND schedule_id IS NULL AND code=NEW.code AND(TG_TABLE_NAME<>'routes' OR id<>NEW.id))) THEN RAISE EXCEPTION 'codigo_duplicado' USING ERRCODE='23505'; END IF;
RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.allocate_route_identifier() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER bounded_route_identifier BEFORE INSERT OR UPDATE OF code ON public.routes FOR EACH ROW EXECUTE FUNCTION public.allocate_route_identifier();
CREATE TRIGGER bounded_group_identifier BEFORE INSERT OR UPDATE OF code ON public.route_groups FOR EACH ROW EXECUTE FUNCTION public.allocate_route_identifier();
CREATE TRIGGER bounded_subroute_identifier BEFORE INSERT OR UPDATE OF code ON public.route_subroutes FOR EACH ROW EXECUTE FUNCTION public.allocate_route_identifier();
DO $$ DECLARE definition text; BEGIN
SELECT pg_get_functiondef('public.mobile_pull(timestamptz)'::regprocedure) INTO definition;
definition:=replace(definition,'''code'', r.code','''code'', coalesce(s.code,g.code,source.code,r.code), ''display_number'',r.display_number, ''service_date'',r.scheduled_for, ''subroute_code'',s.code');
definition:=replace(definition,'LEFT JOIN public.route_subroutes s ON s.id = r.subroute_id','LEFT JOIN public.route_subroutes s ON s.id = r.subroute_id LEFT JOIN public.route_schedules rs ON rs.id=r.schedule_id LEFT JOIN public.routes source ON source.id=rs.route_id'); EXECUTE definition;
SELECT pg_get_functiondef('public.admin_save_route_group(text,text,text)'::regprocedure) INTO definition;
definition:=replace(definition,'route_code IS NULL OR route_code !~ ''^[A-Z0-9][A-Z0-9-]{1,29}$''','(coalesce(route_code,'''')<>'''' AND route_code !~ ''^RT-[0-9]{1,4}$'')'); EXECUTE definition;
END $$;