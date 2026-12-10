CREATE TABLE IF NOT EXISTS public.official_region_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city text NOT NULL,
  district text NOT NULL,
  city_key text NOT NULL,
  district_key text NOT NULL,
  geometry jsonb NOT NULL,
  min_lng double precision NOT NULL,
  min_lat double precision NOT NULL,
  max_lng double precision NOT NULL,
  max_lat double precision NOT NULL,
  point_count integer NOT NULL CHECK (point_count >= 4),
  source text NOT NULL CHECK (source IN ('midas_live', 'founder_upload')),
  source_file_name text,
  loaded_by uuid,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT official_region_boundaries_geometry_type CHECK (geometry->>'type' IN ('Polygon', 'MultiPolygon')),
  CONSTRAINT official_region_boundaries_bounds CHECK (min_lng <= max_lng AND min_lat <= max_lat),
  CONSTRAINT official_region_boundaries_region_key UNIQUE (city_key, district_key)
);
REVOKE ALL ON TABLE public.official_region_boundaries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.official_region_boundaries TO service_role;
ALTER TABLE public.official_region_boundaries ENABLE ROW LEVEL SECURITY;