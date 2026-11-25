-- Synthetic contract fixture only. Never execute on a live database.
DO $$ BEGIN
  IF current_database() <> 'rota_regression' THEN RAISE EXCEPTION 'isolated fixture only'; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.my_collaborator_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'test-collab'::text $$;
CREATE TABLE public.collaborators(id text PRIMARY KEY,name text,matricula text,status text);
CREATE TABLE public.vehicles(id text PRIMARY KEY,plate text);
CREATE TABLE public.route_groups(id text PRIMARY KEY,code text,name text);
CREATE TABLE public.route_subroutes(id uuid PRIMARY KEY,code text,name text);
CREATE TABLE public.route_schedules(id uuid PRIMARY KEY,route_id text);
CREATE TABLE public.routes(id text PRIMARY KEY, code text, display_number integer,name text,status text,collaborator_id text,vehicle_id text,version integer,scheduled_for date,scheduled_at timestamptz,route_group_id text,subroute_id uuid,schedule_id uuid,started_at timestamptz,finished_at timestamptz,updated_at timestamptz);
CREATE TABLE public.route_points(id text,route_id text,route_version integer,position integer,name text,address text,lat double precision,lng double precision,arrival_time time,departure_time time,PRIMARY KEY(route_id,route_version,id));
CREATE TABLE public.route_events(id uuid PRIMARY KEY,route_id text,collaborator_id text,event_type text,point_id text,note text,category text,lat double precision,lng double precision,accuracy double precision,occurred_at timestamptz,received_at timestamptz DEFAULT now(),device_id text,submitted_by uuid);
CREATE TABLE public.route_changes(id uuid PRIMARY KEY,route_id text,description text,new_points jsonb,status text,expires_at timestamptz);
INSERT INTO public.collaborators VALUES ('test-collab','Synthetic','OP-1000','ativo');
INSERT INTO public.routes(id,code,display_number,name,status,collaborator_id,version) VALUES ('r-test','RT-1000',1,'Synthetic','atribuida','test-collab',1),('r-other','RT-1001',2,'Other','atribuida','other',1);
INSERT INTO public.route_points(id,route_id,route_version,position,name,address,lat,lng) VALUES ('p1','r-test',1,1,'Unit','Synthetic',0,0);
