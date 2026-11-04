-- Give each route a stable, sequential six-digit identifier for administrative display.
ALTER TABLE public.routes
  ADD COLUMN IF NOT EXISTS display_number integer GENERATED ALWAYS AS IDENTITY
    (START WITH 1 INCREMENT BY 1 MINVALUE 1 MAXVALUE 999999 NO CYCLE);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.routes'::regclass
      AND conname = 'routes_display_number_range'
  ) THEN
    ALTER TABLE public.routes
      ADD CONSTRAINT routes_display_number_range
      CHECK (display_number BETWEEN 1 AND 999999);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS routes_display_number_uidx
  ON public.routes (display_number);
