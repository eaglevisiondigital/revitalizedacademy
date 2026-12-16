BEGIN;

-- Shared FoodData Central reference records belong in the existing RVA food
-- project. Keep millions of provider rows out of the staff-authored diet,
-- recipe editor and the unpaginated day.sources list. Never activate a draft.
CREATE TABLE private.usda_foods (
  fdc_id integer PRIMARY KEY CHECK (fdc_id > 0),
  source_data_type text NOT NULL CHECK (source_data_type IN ('Foundation','SR Legacy','Branded')),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 500),
  brand text CHECK (length(brand) <= 160),
  barcode text CHECK (length(barcode) <= 80),
  nutrition jsonb NOT NULL CHECK (jsonb_typeof(nutrition) = 'object' AND nutrition <> '{}'),
  source_portions jsonb NOT NULL CHECK (jsonb_typeof(source_portions) = 'array'),
  source_version text NOT NULL CHECK (source_version ~ '^[a-f0-9]{64}$'),
  source_metadata jsonb NOT NULL CHECK (source_metadata @> '{"provider":"usda_fdc","basis_grams":100}'
    AND source_metadata @> jsonb_build_object('fdc_id',fdc_id,'data_type',source_data_type)),
  imported_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.usda_foods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.usda_foods FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX usda_foods_gtin ON private.usda_foods (lpad(barcode,14,'0'), fdc_id DESC)
  WHERE source_data_type='Branded' AND barcode ~ '^([0-9]{8}|[0-9]{12,14})$';
CREATE INDEX usda_foods_name ON private.usda_foods
  USING gin(to_tsvector('english',name || ' ' || coalesce(brand,'')));

-- Limit each transaction. FDC IDs identify individual releases. Replaying a
-- batch is a no-op and cannot replace a previously reviewed composition.
CREATE FUNCTION public.import_usda_foods(p_foods jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inserted integer;
BEGIN
  IF jsonb_typeof(p_foods) IS DISTINCT FROM 'array' OR jsonb_array_length(p_foods) NOT BETWEEN 1 AND 100 THEN
    RAISE invalid_parameter_value;
  END IF;
  IF EXISTS (
    SELECT FROM jsonb_array_elements(p_foods) f, jsonb_each(f->'nutrition') n
    WHERE n.key !~ '^[a-z][a-z0-9_]{0,63}$' OR CASE WHEN jsonb_typeof(n.value) <> 'number' THEN true
      ELSE (n.value #>> '{}')::numeric NOT BETWEEN 0 AND 1000000000 END
  ) THEN RAISE EXCEPTION 'Invalid USDA nutrient' USING ERRCODE='22023'; END IF;
  INSERT INTO private.usda_foods(fdc_id,source_data_type,name,brand,barcode,nutrition,source_portions,source_version,source_metadata)
    SELECT fdc_id,source_data_type,name,brand,barcode,nutrition,source_portions,source_version,source_metadata
    FROM jsonb_to_recordset(p_foods) AS f(fdc_id integer,source_data_type text,name text,brand text,
      barcode text,nutrition jsonb,source_portions jsonb,source_version text,source_metadata jsonb)
    ON CONFLICT (fdc_id) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.import_usda_foods(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_usda_foods(jsonb) TO service_role;

-- Use the deployed diary's paid-member check, including on direct RPC calls.
-- The older recovered baseline without that function fails closed.
CREATE FUNCTION public.search_my_usda_foods(p_query text, p_barcode boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_custom_plan AS $$
DECLARE
  term text := lower(btrim(p_query));
  search tsquery;
  gtin text;
BEGIN
  PERFORM private.client_nutrition_membership();
  IF auth.uid() IS NULL OR term IS NULL OR length(term) NOT BETWEEN 2 AND 120 OR p_barcode IS NULL THEN
    RAISE invalid_parameter_value;
  END IF;
  IF p_barcode THEN
    IF term !~ '^([0-9]{8}|[0-9]{12,14})$' OR term !~ '[1-9]' THEN RAISE invalid_parameter_value; END IF;
    gtin := lpad(term,14,'0');
    IF (SELECT sum(substr(gtin,i,1)::integer * CASE WHEN i % 2=1 THEN 3 ELSE 1 END)
        FROM generate_series(1,14) i) % 10 <> 0 THEN RAISE invalid_parameter_value; END IF;
  ELSE
    search := plainto_tsquery('english',term);
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id','usda:' || fdc_id,'fdc_id',fdc_id,'name',name,'brand',brand,'barcode',barcode,
      'source_data_type',source_data_type,'nutrition',nutrition,'source_portions',source_portions,
      'serving_size',100,'serving_unit','g','grams_per_serving',100,'source_version',source_version
    )), '[]'::jsonb)
    FROM (
      SELECT fdc_id,name,brand,barcode,source_data_type,nutrition,source_portions,source_version
      FROM private.usda_foods
      WHERE CASE WHEN p_barcode THEN
          source_data_type='Branded' AND barcode ~ '^([0-9]{8}|[0-9]{12,14})$' AND lpad(barcode,14,'0')=gtin
        ELSE to_tsvector('english',name || ' ' || coalesce(brand,'')) @@ search END
      -- A generic query must not fill the first page with brands named
      -- APPLE. Read the bulky provenance JSON only to resolve UPC revisions.
      ORDER BY CASE WHEN p_barcode THEN 0 WHEN source_data_type='Foundation' THEN 1
        WHEN source_data_type='SR Legacy' THEN 2 ELSE 3 END,
        CASE WHEN NOT p_barcode THEN lower(name) <> term END,
        CASE WHEN NOT p_barcode THEN length(name) END,
        CASE WHEN p_barcode THEN source_metadata->>'publication_date' END DESC NULLS LAST, fdc_id DESC
      LIMIT CASE WHEN p_barcode THEN 1 ELSE 15 END
    ) hits
  );
END;
$$;
REVOKE ALL ON FUNCTION public.search_my_usda_foods(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.search_my_usda_foods(text,boolean) TO authenticated;

COMMIT;
