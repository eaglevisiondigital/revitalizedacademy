BEGIN;

-- Separate from the barcode and estimator API. Apply category terms before
-- pagination, so a matching food beyond the old 15-result window is visible.
-- The same food-name vocabulary drives local diary and reference filters.
CREATE FUNCTION private.browse_my_usda_foods(p_query text, p_terms text[], p_offset integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog SET plan_cache_mode = force_custom_plan AS $$
DECLARE
  term text := lower(btrim(p_query));
  category tsquery;
  search tsquery;
  candidates tsquery;
BEGIN
  PERFORM private.client_nutrition_membership();
  IF auth.uid() IS NULL OR term IS NULL OR length(term) > 100 OR length(term) = 1
     OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 10000
     OR p_terms IS NULL OR cardinality(p_terms) > 96 OR coalesce(array_ndims(p_terms),1) <> 1
     OR EXISTS (SELECT FROM unnest(p_terms) t WHERE t IS NULL OR t !~ '^[a-z0-9 ]{2,32}$')
  THEN RAISE invalid_parameter_value; END IF;

  IF term <> '' THEN
    search := plainto_tsquery('english', term);
    IF numnode(search) = 0 THEN RETURN '[]'::jsonb; END IF;
  END IF;
  IF cardinality(p_terms) > 0 THEN
    -- Build an OR of literal food names. Never interpret raw search syntax.
    SELECT string_agg('(' || words::text || ')', ' | ')::tsquery INTO category
    FROM (SELECT phraseto_tsquery('english', t) AS words FROM unnest(p_terms) t) AS terms
    WHERE numnode(words) > 0;
    IF category IS NULL THEN RETURN '[]'::jsonb; END IF;
  END IF;
  candidates := coalesce(search && category, search, category);
  IF candidates IS NULL THEN RAISE invalid_parameter_value; END IF;

  -- First use the combined GIN index. A brand alone cannot qualify a food
  -- for a category. Only fetch nutrient profiles for this page and one
  -- look-ahead row, which the browser uses to display "More results".
  RETURN (
    WITH matches AS MATERIALIZED (
      SELECT fdc_id,
        CASE WHEN lower(name) = term THEN 0 WHEN lower(brand) = term THEN 1
          WHEN source_data_type = 'Foundation' THEN 2
          WHEN source_data_type = 'SR Legacy' THEN 3 ELSE 4 END AS priority,
        length(name) AS size
      FROM private.usda_foods
      WHERE to_tsvector('english',name || ' ' || coalesce(brand,'')) @@ candidates
        AND (category IS NULL OR to_tsvector('english',name) @@ category)
      ORDER BY priority, size, fdc_id DESC
      LIMIT 25 OFFSET p_offset
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id','usda:' || fdc_id,'fdc_id',fdc_id,'name',name,'brand',brand,'barcode',barcode,
      'source_data_type',source_data_type,'nutrition',nutrition,'source_portions',source_portions,
      'serving_size',100,'serving_unit','g','grams_per_serving',100,'source_version',source_version
    ) ORDER BY priority, size, fdc_id DESC), '[]'::jsonb)
    FROM matches JOIN private.usda_foods USING (fdc_id)
  );
END;
$$;
CREATE FUNCTION public.browse_my_usda_foods(p_query text, p_terms text[], p_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
  RETURN private.browse_my_usda_foods(p_query,p_terms,p_offset);
REVOKE ALL ON FUNCTION private.browse_my_usda_foods(text,text[],integer),
  public.browse_my_usda_foods(text,text[],integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.browse_my_usda_foods(text,text[],integer),
  public.browse_my_usda_foods(text,text[],integer) TO authenticated;

COMMIT;
