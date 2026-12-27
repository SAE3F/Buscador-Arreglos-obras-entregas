-- Ficha Escuelas 3F · Tabla de Reclamos de visitas
-- Proyecto Supabase: prode3f (bpiwzlvnhbnvpvyqehoz)
-- RLS forzado con acceso exclusivo para service_role (backend Vercel /api/visitas).

CREATE TABLE IF NOT EXISTS public.fe_reclamos_visitas (
  id          text PRIMARY KEY,
  cuando      timestamptz NOT NULL DEFAULT now(),
  institucion text NOT NULL,
  area        text NOT NULL CHECK (area = ANY (ARRAY['S.A.E'::text, 'Infraestructura'::text, 'Primera Infancia'::text, 'Desarrollo Educativo'::text])),
  categoria   text NOT NULL,
  tipo        text NOT NULL,
  detalle     text NOT NULL,
  prioridad   text NOT NULL CHECK (prioridad = ANY (ARRAY['Crítica'::text, 'Alta'::text, 'Media'::text, 'Baja'::text])),
  relevador   text NOT NULL,
  contacto    text NOT NULL,
  estado      text NOT NULL DEFAULT 'Abierto'::text CHECK (estado = ANY (ARRAY['Abierto'::text, 'En curso'::text, 'Resuelto'::text, 'Descartado'::text])),
  created_by  text NOT NULL,
  updated_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fe_reclamos_visitas_area   ON public.fe_reclamos_visitas USING btree (area);
CREATE INDEX IF NOT EXISTS idx_fe_reclamos_visitas_cuando ON public.fe_reclamos_visitas USING btree (cuando DESC);
CREATE INDEX IF NOT EXISTS idx_fe_reclamos_visitas_estado ON public.fe_reclamos_visitas USING btree (estado);
CREATE INDEX IF NOT EXISTS idx_fe_reclamos_visitas_inst   ON public.fe_reclamos_visitas USING btree (institucion);
CREATE INDEX IF NOT EXISTS idx_fe_reclamos_visitas_pri    ON public.fe_reclamos_visitas USING btree (prioridad);

CREATE OR REPLACE FUNCTION public.fe_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

DROP TRIGGER IF EXISTS trg_fe_reclamos_visitas_updated_at ON public.fe_reclamos_visitas;
CREATE TRIGGER trg_fe_reclamos_visitas_updated_at
  BEFORE UPDATE ON public.fe_reclamos_visitas
  FOR EACH ROW
  EXECUTE FUNCTION public.fe_set_updated_at();

ALTER TABLE public.fe_reclamos_visitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fe_reclamos_visitas FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fe_reclamos_visitas_service_role_all ON public.fe_reclamos_visitas;
CREATE POLICY fe_reclamos_visitas_service_role_all
  ON public.fe_reclamos_visitas
  AS PERMISSIVE
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
