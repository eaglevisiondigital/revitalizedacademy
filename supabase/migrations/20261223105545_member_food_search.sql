BEGIN;

-- Search the existing English GIN index. Rank small candidate rows first so
-- nutrition, source portions and provenance stay off the sort path.
CREATE OR REPLACE FUNCTION public.search_my_usda_foods(p_query text, p_barcode boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_custom_plan AS $$
DECLARE
  term text := lower(btrim(p_query));
  original text;
  gtin text;
  search tsquery;
  whole_words tsquery;
  word_count integer;
  ids integer[];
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
    ids := ARRAY(
      SELECT fdc_id FROM private.usda_foods
      WHERE source_data_type='Branded' AND barcode ~ '^([0-9]{8}|[0-9]{12,14})$' AND lpad(barcode,14,'0')=gtin
      ORDER BY source_metadata->>'publication_date' DESC NULLS LAST, fdc_id DESC LIMIT 1
    );
  ELSE
    term := btrim(regexp_replace(term, '[^[:alnum:]]+', ' ', 'g'));
    original := term;
    term := regexp_replace(term, '\myoghurt(s?)\M', 'yogurt\1', 'g');
    term := CASE term
      WHEN 'pb' THEN 'peanut butter' WHEN 'oj' THEN 'orange juice'
      WHEN 'aubergine' THEN 'eggplant' WHEN 'courgette' THEN 'zucchini'
      WHEN 'garbanzo beans' THEN 'chickpeas' ELSE term END;
    whole_words := plainto_tsquery('english', term);
    -- Only dictionary lexemes become query operands. All words are required,
    -- in any order. Keep very short words and numbers exact.
    SELECT string_agg(quote_literal(word) ||
      CASE WHEN length(word) >= 3 AND word !~ '^[0-9]+$' THEN ':*' ELSE '' END, ' & ')::tsquery,
      count(*) INTO search, word_count FROM unnest(tsvector_to_array(to_tsvector('english', term))) AS words(word);
    IF search IS NULL THEN RETURN '[]'::jsonb; END IF;
    -- An alternate spelling or abbreviation can also be on the package.
    -- Keep the entire original phrase so brand qualifiers stay required.
    IF original <> term THEN
      search := search || plainto_tsquery('english', original);
      whole_words := whole_words || plainto_tsquery('english', original);
    ELSIF term ~ '\myogurts?\M' THEN
      original := regexp_replace(term, '\myogurt(s?)\M', 'yoghurt\1', 'g');
      search := search || plainto_tsquery('english', original);
      whole_words := whole_words || plainto_tsquery('english', original);
    END IF;
    IF term = 'oatmeal' THEN
      search := search || plainto_tsquery('english', 'oats');
      whole_words := whole_words || plainto_tsquery('english', 'oats');
    END IF;

    ids := ARRAY(
      WITH hits AS MATERIALIZED (
        SELECT fdc_id, source_data_type, lower(name) AS label, lower(coalesce(brand,'')) AS maker,
          CASE WHEN source_data_type='Branded' THEN
            CASE WHEN barcode ~ '^([0-9]{8}|[0-9]{12,14})$' THEN lpad(barcode,14,'0')
              ELSE 'fdc:' || fdc_id END END AS package,
          CASE WHEN source_data_type='Branded' THEN source_metadata->>'publication_date' END AS published,
          -- Some Foundation entries contain only micronutrients. Prefer an
          -- equivalent generic record with a measured value the diary shows.
          CASE WHEN source_data_type <> 'Branded' THEN
            nutrition ?| ARRAY['energy_kcal','protein_g','fat_g','carbohydrate_g'] END AS has_summary,
          to_tsvector('english',name) AS title,
          regexp_replace(lower(name), '^(fish|cereals|beverages), ', '') AS food
        FROM private.usda_foods
        WHERE to_tsvector('english',name || ' ' || coalesce(brand,'')) @@ search
      ), ranked AS (
        SELECT *,
          -- Keep distinct packages even when the name and brand coincide.
          row_number() OVER (PARTITION BY label,maker,package ORDER BY
            has_summary DESC,
            CASE source_data_type WHEN 'Foundation' THEN 1 WHEN 'SR Legacy' THEN 2 ELSE 3 END,
            published DESC NULLS LAST, fdc_id DESC) AS revision
        FROM hits
      ), names AS MATERIALIZED (
        SELECT *, row_number() OVER (PARTITION BY label,maker ORDER BY published DESC NULLS LAST, fdc_id DESC) AS variant,
          to_tsvector('english', split_part(food, ',', 1)) AS first_part,
          to_tsvector('english', split_part(food, ',', 1) || ' ' || split_part(food, ',', 2)) AS first_two
        FROM ranked WHERE revision=1
      ), classified AS (
        SELECT *,
          -- USDA uses inverted names such as "Yogurt, Greek" and "Rice, brown".
          -- Match the food itself before a product containing it as an ingredient.
          CASE
            WHEN maker <> '' AND (starts_with(term, maker || ' ')
              OR right(term, length(maker)+1) = ' ' || maker) THEN 0
            WHEN source_data_type <> 'Branded' AND
              ((length(first_part)=word_count AND first_part @@ search)
               OR (length(first_two)=word_count AND first_two @@ search)) THEN 1
            WHEN maker = term THEN 2
            WHEN title @@ search THEN 3
            ELSE 4
          END AS intent
        FROM names
      )
      SELECT fdc_id FROM classified
      ORDER BY intent,
        source_data_type='Branded',
        variant,
        CASE WHEN intent IN (1,3) THEN NOT (title @@ whole_words) END,
        label <> term,
        has_summary DESC,
        -- A shorter offcut or prepared dish should not displace the basic food.
        CASE WHEN intent IN (1,3) THEN
          label ~ '\m(frozen|dried|candied|breaded|giblets?|gizzards?|hearts?|livers?|kidneys?|babyfood|with (gravy|sauce|vegetables))\M'
        END,
        CASE WHEN intent=3 THEN
          CASE WHEN first_part @@ search THEN 1
            WHEN first_two @@ search THEN 2 ELSE 3 END
        END,
        CASE WHEN intent IN (1,3) THEN label !~ '^[^,]+, (whole|plain)\M' END,
        label !~ '\m(plain|fresh|raw|cooked|fluid)\M',
        length(split_part(label, ' (includes ', 1)), source_data_type, label, fdc_id DESC
      LIMIT 15
    );
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id','usda:' || fdc_id,'fdc_id',fdc_id,'name',name,'brand',brand,'barcode',barcode,
      'source_data_type',source_data_type,'nutrition',nutrition,'source_portions',source_portions,
      'serving_size',100,'serving_unit','g','grams_per_serving',100,'source_version',source_version
    ) ORDER BY hit.position), '[]'::jsonb)
    FROM unnest(ids) WITH ORDINALITY AS hit(id,position)
    JOIN private.usda_foods ON fdc_id=hit.id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.search_my_usda_foods(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.search_my_usda_foods(text,boolean) TO authenticated;

COMMIT;
