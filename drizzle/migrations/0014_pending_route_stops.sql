-- Permite cadastrar a estrutura de sub-rotas com unidades ainda não localizadas.
-- Definições incompletas permanecem inativas, não são materializadas no APK.
ALTER TABLE public.route_subroute_stops
  ALTER COLUMN unit_id DROP NOT NULL;

ALTER TABLE public.route_subroute_stops
  ADD COLUMN IF NOT EXISTS pending_unit_name text;

ALTER TABLE public.route_subroute_stops
  DROP CONSTRAINT IF EXISTS route_subroute_stop_time_check;

ALTER TABLE public.route_subroute_stops
  ADD CONSTRAINT route_subroute_stops_unit_or_pending_check
  CHECK (
    unit_id IS NOT NULL
    OR (pending_unit_name IS NOT NULL AND length(trim(pending_unit_name)) BETWEEN 2 AND 120)
  );

COMMENT ON COLUMN public.route_subroute_stops.pending_unit_name IS
  'Nome original da unidade ainda não cadastrada; nenhuma localização é inventada. Preencher unit_id ao editar para ativar.';
