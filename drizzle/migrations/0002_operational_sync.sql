CREATE TABLE public.collaborators (id text PRIMARY KEY, name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120), matricula text NOT NULL UNIQUE CHECK (char_length(matricula) BETWEEN 2 AND 30), phone text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','inativo')), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.collaborator_accounts (user_id uuid PRIMARY KEY, collaborator_id text NOT NULL UNIQUE REFERENCES public.collaborators(id) ON DELETE CASCADE, linked_by uuid NOT NULL, linked_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.vehicles (id text PRIMARY KEY, plate text NOT NULL UNIQUE, model text NOT NULL DEFAULT '', capacity text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel','em_uso','manutencao','inativo')), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.routes (id text PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL, status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','disponivel','atribuida','em_andamento','finalizada','incompleta')), collaborator_id text REFERENCES public.collaborators(id), vehicle_id text REFERENCES public.vehicles(id), version integer NOT NULL DEFAULT 1, started_at timestamptz, finished_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.route_points (id text NOT NULL, route_id text NOT NULL REFERENCES public.routes(id) ON DELETE CASCADE, route_version integer NOT NULL, position integer NOT NULL, name text NOT NULL, address text NOT NULL DEFAULT '', lat double precision, lng double precision, PRIMARY KEY (route_id, route_version, id));
CREATE TABLE public.route_events (id uuid PRIMARY KEY, route_id text NOT NULL REFERENCES public.routes(id), collaborator_id text NOT NULL REFERENCES public.collaborators(id), event_type text NOT NULL CHECK (event_type IN ('inicio','marcador','ocorrencia','localizacao','finalizacao')), point_id text, note text CHECK (char_length(note) <= 1000), category text CHECK (char_length(category) <= 80), lat double precision, lng double precision, accuracy double precision, occurred_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), device_id text, submitted_by uuid NOT NULL);
CREATE INDEX route_events_route_idx ON public.route_events(route_id, occurred_at);
CREATE INDEX route_events_received_idx ON public.route_events(received_at);
CREATE TABLE public.route_changes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), route_id text NOT NULL REFERENCES public.routes(id), base_version integer NOT NULL, description text NOT NULL, new_points jsonb NOT NULL, status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','recebida','aplicada','recusada','expirada')), expires_at timestamptz, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), responded_at timestamptz);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collaborators, public.vehicles, public.routes, public.route_points, public.route_changes TO authenticated;
GRANT SELECT ON public.collaborator_accounts, public.route_events TO authenticated;
GRANT ALL ON public.collaborators, public.collaborator_accounts, public.vehicles, public.routes, public.route_points, public.route_events, public.route_changes TO service_role;

ALTER TABLE public.collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collaborator_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_changes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_operational_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT public.has_role(auth.uid(), 'admin') AND public.account_mfa_satisfied() $$;
CREATE OR REPLACE FUNCTION public.my_collaborator_id() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT collaborator_id FROM public.collaborator_accounts WHERE user_id = auth.uid() AND public.account_mfa_satisfied() $$;
REVOKE EXECUTE ON FUNCTION public.is_operational_admin(), public.my_collaborator_id() FROM anon;

CREATE POLICY "Admin manages collaborators" ON public.collaborators FOR ALL TO authenticated USING (public.is_operational_admin()) WITH CHECK (public.is_operational_admin());
CREATE POLICY "Linked collaborator reads self" ON public.collaborators FOR SELECT TO authenticated USING (id = public.my_collaborator_id());
CREATE POLICY "Admin reads links" ON public.collaborator_accounts FOR SELECT TO authenticated USING (public.is_operational_admin());
CREATE POLICY "User reads own link" ON public.collaborator_accounts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admin manages vehicles" ON public.vehicles FOR ALL TO authenticated USING (public.is_operational_admin()) WITH CHECK (public.is_operational_admin());
CREATE POLICY "Collaborator reads assigned vehicles" ON public.vehicles FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.routes r WHERE r.vehicle_id = vehicles.id AND r.collaborator_id = public.my_collaborator_id()));
CREATE POLICY "Admin manages routes" ON public.routes FOR ALL TO authenticated USING (public.is_operational_admin()) WITH CHECK (public.is_operational_admin());
CREATE POLICY "Collaborator reads assigned routes" ON public.routes FOR SELECT TO authenticated USING (collaborator_id = public.my_collaborator_id());
CREATE POLICY "Admin manages points" ON public.route_points FOR ALL TO authenticated USING (public.is_operational_admin()) WITH CHECK (public.is_operational_admin());
CREATE POLICY "Collaborator reads assigned points" ON public.route_points FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.routes r WHERE r.id = route_points.route_id AND r.collaborator_id = public.my_collaborator_id()));
CREATE POLICY "Admin reads events" ON public.route_events FOR SELECT TO authenticated USING (public.is_operational_admin());
CREATE POLICY "Collaborator reads own events" ON public.route_events FOR SELECT TO authenticated USING (collaborator_id = public.my_collaborator_id());
CREATE POLICY "Admin manages changes" ON public.route_changes FOR ALL TO authenticated USING (public.is_operational_admin()) WITH CHECK (public.is_operational_admin());
CREATE POLICY "Collaborator reads own changes" ON public.route_changes FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.routes r WHERE r.id = route_changes.route_id AND r.collaborator_id = public.my_collaborator_id()));

CREATE OR REPLACE FUNCTION public.admin_link_collaborator(_user_id uuid, _collaborator_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_operational_admin() THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _collaborator_id IS NULL THEN
    DELETE FROM public.collaborator_accounts WHERE user_id = _user_id;
    INSERT INTO public.security_events(actor_id, event) VALUES (auth.uid(), 'collaborator_unlinked');
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN RAISE EXCEPTION 'Unknown account'; END IF;
  DELETE FROM public.collaborator_accounts WHERE user_id = _user_id OR collaborator_id = _collaborator_id;
  INSERT INTO public.collaborator_accounts(user_id, collaborator_id, linked_by) VALUES (_user_id, _collaborator_id, auth.uid());
  INSERT INTO public.security_events(actor_id, event) VALUES (auth.uid(), 'collaborator_linked');
END $$;

CREATE OR REPLACE FUNCTION public.mobile_pull(_since timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c text := public.my_collaborator_id();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  RETURN jsonb_build_object(
    'server_time', now(),
    'collaborator', (SELECT to_jsonb(x) FROM (SELECT id, name, matricula, status FROM public.collaborators WHERE id = c) x),
    'routes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'status', r.status, 'version', r.version, 'vehicle_plate', v.plate,
        'points', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'position', p.position, 'name', p.name, 'address', p.address, 'lat', p.lat, 'lng', p.lng) ORDER BY p.position) FROM public.route_points p WHERE p.route_id = r.id AND p.route_version = r.version), '[]'::jsonb)))
      FROM public.routes r LEFT JOIN public.vehicles v ON v.id = r.vehicle_id WHERE r.collaborator_id = c AND r.status IN ('atribuida','em_andamento')), '[]'::jsonb),
    'changes', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ch.id, 'route_id', ch.route_id, 'description', ch.description, 'new_points', ch.new_points, 'status', ch.status, 'expires_at', ch.expires_at))
      FROM public.route_changes ch JOIN public.routes r ON r.id = ch.route_id WHERE r.collaborator_id = c AND ch.status IN ('pendente','recebida') AND (ch.expires_at IS NULL OR ch.expires_at > now())), '[]'::jsonb),
    'confirmed_event_ids', COALESCE((SELECT jsonb_agg(e.id) FROM public.route_events e WHERE e.collaborator_id = c AND (_since IS NULL OR e.received_at > _since)), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.mobile_push_events(_events jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text := public.my_collaborator_id(); ev jsonb; r public.routes; result jsonb := '[]'::jsonb; reason text; eid uuid; et text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  IF jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events) > 200 THEN RAISE EXCEPTION 'Invalid batch'; END IF;
  FOR ev IN SELECT * FROM jsonb_array_elements(_events) LOOP
    reason := NULL;
    BEGIN
      eid := (ev->>'id')::uuid; et := ev->>'type';
      SELECT * INTO r FROM public.routes WHERE id = ev->>'route_id' FOR UPDATE;
      IF EXISTS (SELECT 1 FROM public.route_events WHERE id = eid) THEN result := result || jsonb_build_object('id', eid, 'status', 'confirmado'); CONTINUE; END IF;
      IF r.id IS NULL OR r.collaborator_id IS DISTINCT FROM c THEN reason := 'rota_nao_atribuida';
      ELSIF et NOT IN ('inicio','marcador','ocorrencia','localizacao','finalizacao') THEN reason := 'tipo_invalido';
      ELSIF r.status IN ('finalizada','incompleta') THEN reason := 'rota_encerrada';
      ELSIF et <> 'inicio' AND r.status <> 'em_andamento' THEN reason := 'rota_nao_iniciada';
      ELSIF et = 'marcador' AND NOT EXISTS (SELECT 1 FROM public.route_points WHERE route_id = r.id AND route_version = r.version AND id = ev->>'point_id') THEN reason := 'ponto_inexistente';
      ELSIF et = 'ocorrencia' AND coalesce(char_length(trim(ev->>'note')),0) = 0 THEN reason := 'descricao_obrigatoria';
      ELSIF (ev->>'occurred_at')::timestamptz > now() + interval '10 minutes' THEN reason := 'data_futura';
      END IF;
      IF reason IS NULL THEN
        INSERT INTO public.route_events(id, route_id, collaborator_id, event_type, point_id, note, category, lat, lng, accuracy, occurred_at, device_id, submitted_by)
        VALUES (eid, r.id, c, et, ev->>'point_id', left(ev->>'note', 1000), left(ev->>'category', 80), (ev->>'lat')::double precision, (ev->>'lng')::double precision, (ev->>'accuracy')::double precision, (ev->>'occurred_at')::timestamptz, left(ev->>'device_id', 80), auth.uid());
        IF et = 'inicio' AND r.status = 'atribuida' THEN UPDATE public.routes SET status = 'em_andamento', started_at = (ev->>'occurred_at')::timestamptz, updated_at = now() WHERE id = r.id; END IF;
        IF et = 'finalizacao' THEN UPDATE public.routes SET status = 'finalizada', finished_at = now(), updated_at = now() WHERE id = r.id; END IF;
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

CREATE OR REPLACE FUNCTION public.mobile_respond_change(_change_id uuid, _accept boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text := public.my_collaborator_id(); ch public.route_changes; r public.routes; p jsonb; i integer := 0;
BEGIN
  IF c IS NULL THEN RAISE EXCEPTION 'Not linked'; END IF;
  SELECT * INTO ch FROM public.route_changes WHERE id = _change_id FOR UPDATE;
  SELECT * INTO r FROM public.routes WHERE id = ch.route_id FOR UPDATE;
  IF ch.id IS NULL OR r.collaborator_id IS DISTINCT FROM c THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF ch.status NOT IN ('pendente','recebida') THEN RETURN ch.status; END IF;
  IF ch.expires_at IS NOT NULL AND ch.expires_at <= now() THEN UPDATE public.route_changes SET status = 'expirada', responded_at = now() WHERE id = ch.id; RETURN 'expirada'; END IF;
  IF ch.base_version <> r.version THEN UPDATE public.route_changes SET status = 'expirada', responded_at = now() WHERE id = ch.id; RETURN 'expirada'; END IF;
  IF NOT _accept THEN UPDATE public.route_changes SET status = 'recusada', responded_at = now() WHERE id = ch.id; RETURN 'recusada'; END IF;
  FOR p IN SELECT * FROM jsonb_array_elements(ch.new_points) LOOP
    i := i + 1;
    INSERT INTO public.route_points(id, route_id, route_version, position, name, address) VALUES (p->>'id', r.id, r.version + 1, i, p->>'name', coalesce(p->>'address',''));
  END LOOP;
  UPDATE public.routes SET version = version + 1, updated_at = now() WHERE id = r.id;
  UPDATE public.route_changes SET status = 'aplicada', responded_at = now() WHERE id = ch.id;
  RETURN 'aplicada';
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_link_collaborator(uuid, text), public.mobile_pull(timestamptz), public.mobile_push_events(jsonb), public.mobile_respond_change(uuid, boolean) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_link_collaborator(uuid, text), public.mobile_pull(timestamptz), public.mobile_push_events(jsonb), public.mobile_respond_change(uuid, boolean), public.is_operational_admin(), public.my_collaborator_id() TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.route_events, public.routes, public.route_changes;

INSERT INTO public.collaborators(id, name, matricula, phone, status) VALUES
 ('c1','Marina Alves','OP-1042','(00) 90000-1042','ativo'),('c2','Rafael Souza','OP-1057','(00) 90000-1057','ativo'),
 ('c3','Joana Ribeiro','OP-1063','(00) 90000-1063','ativo'),('c4','Carlos Mendes','OP-0988','(00) 90000-0988','inativo');
INSERT INTO public.vehicles(id, plate, model, capacity, status) VALUES
 ('v1','ABC1D23','Furgão Modelo A','1.200 kg','em_uso'),('v2','DEF4G56','Van Modelo B','900 kg','disponivel'),
 ('v3','GHI7J89','Utilitário Modelo C','600 kg','manutencao'),('v4','KLM0N12','Furgão Modelo A','1.200 kg','disponivel');
INSERT INTO public.routes(id, code, name, status, collaborator_id, vehicle_id, version, started_at) VALUES
 ('r1','RT-101','Circuito Centro','atribuida','c1','v1',1,NULL),('r2','RT-102','Circuito Bairros Sul','atribuida','c1','v4',1,NULL),
 ('r3','RT-103','Linha Industrial','atribuida','c2','v2',1,NULL),('r4','RT-104','Rota Hospitalar','disponivel',NULL,NULL,1,NULL);
INSERT INTO public.route_points(id, route_id, route_version, position, name, address) VALUES
 ('p1','r1',1,1,'Unidade Central','Av. Principal, 100'),('p2','r1',1,2,'Posto Norte','Rua das Acácias, 45'),('p3','r1',1,3,'Unidade Mercado','Praça do Mercado, 12'),('p4','r1',1,4,'Posto Leste','Rua Sete, 300'),('p5','r1',1,5,'Retorno à Base','Av. Principal, 100'),
 ('p6','r2',1,1,'Unidade Sul','Rua do Porto, 8'),('p7','r2',1,2,'Posto Jardim','Av. das Flores, 210'),('p8','r2',1,3,'Unidade Vila Nova','Rua Dois, 77'),
 ('p9','r3',1,1,'Distrito Industrial A','Rodovia Km 4'),('p10','r3',1,2,'Distrito Industrial B','Rodovia Km 9'),
 ('p11','r4',1,1,'Unidade Saúde 1','Rua Esperança, 5'),('p12','r4',1,2,'Unidade Saúde 2','Av. Vida, 90');