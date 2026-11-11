-- A lacuna de unidade é intencional e não recebe nome fictício.
-- A posição da parada e seus horários continuam armazenados.
ALTER TABLE public.route_subroute_stops
  DROP CONSTRAINT IF EXISTS route_subroute_stops_unit_or_pending_check;
ALTER TABLE public.route_subroute_stops
  DROP COLUMN IF EXISTS pending_unit_name;
ALTER TABLE public.route_subroute_stops
  ALTER COLUMN unit_id DROP NOT NULL;
