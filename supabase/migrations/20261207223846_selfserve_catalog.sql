-- Academy catalog administration. This migration leaves provider and agreement configuration held.
BEGIN;

-- Each offer has a stable ID. A change to its terms points it at a new plan and price,
-- leaving historical enrollment, agreement, and payment references intact.
CREATE TABLE private.selfserve_plan_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  price_id uuid NOT NULL UNIQUE REFERENCES public.program_plan_prices(id),
  active boolean NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  display_order integer NOT NULL DEFAULT 100,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.program_plan_prices
  ADD COLUMN selfserve_offer_id uuid REFERENCES private.selfserve_plan_offers(id);
CREATE INDEX program_plan_prices_selfserve_offer_idx
  ON public.program_plan_prices(selfserve_offer_id) WHERE selfserve_offer_id IS NOT NULL;

CREATE TABLE private.selfserve_catalog_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 2000),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000),
  currency text NOT NULL CHECK (currency IN ('CAD','USD')),
  active boolean NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.selfserve_plan_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.selfserve_catalog_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.selfserve_plan_offers, private.selfserve_catalog_items
  FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.program_product_plans (
  plan_code, program_code, display_name, billing_cadence, minimum_commitment_months,
  coverage_months, minimum_contract_amount_cents, post_commitment_behavior, active, metadata
) VALUES (
  'holistic_foundations_3_month_prepaid', 'holistic-foundations', 'Holistic Foundations 3-Month Prepaid',
  'annual', 3, 3, 26700, 'ends', true,
  '{"description":"Pay once for three months of Holistic Foundations.","agreement_status":"held"}'
);

INSERT INTO public.program_plan_prices (
  plan_code, market_code, country_code, currency, amount_cents, merchant_route, checkout_state, metadata
)
SELECT 'holistic_foundations_3_month_prepaid', market_code, country_code, currency, 26700,
       route_key, 'held', '{"payment_release":"held","no_fx_conversion":true}'
FROM public.payment_merchant_routes
WHERE currency IN ('CAD','USD');

WITH seeded AS (
  INSERT INTO private.selfserve_plan_offers (price_id, active, display_order)
  SELECT id, active, CASE WHEN plan_code='holistic_foundations_3_month' THEN 1 ELSE 2 END
  FROM public.program_plan_prices
  WHERE plan_code IN ('holistic_foundations_3_month','holistic_foundations_3_month_prepaid')
    AND currency IN ('CAD','USD')
  RETURNING id, price_id
)
UPDATE public.program_plan_prices price
SET selfserve_offer_id=seeded.id
FROM seeded
WHERE price.id=seeded.price_id;

CREATE VIEW private.selfserve_plan_catalog_rows WITH (security_invoker=true) AS
SELECT offer.id, offer.revision, offer.active, plan.plan_code, plan.display_name AS title,
       plan.metadata->>'description' AS description, price.amount_cents, price.currency,
       CASE WHEN plan.billing_cadence='monthly' THEN 'monthly' ELSE 'prepaid' END AS billing_type,
       plan.minimum_commitment_months AS minimum_term_months,
       offer.display_order, offer.created_at,
       offer.active AND plan.active AND price.active
         AND plan.effective_from<=now() AND (plan.effective_until IS NULL OR plan.effective_until>now())
         AND price.effective_from<=now() AND (price.effective_until IS NULL OR price.effective_until>now())
         AS published
FROM private.selfserve_plan_offers offer
JOIN public.program_plan_prices price ON offer.price_id=price.id
JOIN public.program_product_plans plan ON price.plan_code=plan.plan_code;

REVOKE ALL ON private.selfserve_plan_catalog_rows FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.require_selfserve_catalog_admin()
RETURNS void LANGUAGE plpgsql STABLE SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.staff_access
    WHERE user_id=auth.uid() AND role IN ('owner','admin') AND status='active'
      AND onboarding_status='complete'
  ) THEN
    RAISE EXCEPTION 'Catalog management requires an active Owner or Admin account'
      USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE FUNCTION private.read_selfserve_catalog(p_admin boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF p_admin THEN PERFORM private.require_selfserve_catalog_admin(); END IF;

  RETURN jsonb_build_object(
    'plans', (
      SELECT coalesce(jsonb_agg(
        to_jsonb(row) - ARRAY['display_order','created_at','published']
        ORDER BY display_order, created_at, currency, id
      ), '[]'::jsonb)
      FROM private.selfserve_plan_catalog_rows row
      WHERE p_admin OR published
    ),
    'items', (
      SELECT coalesce(jsonb_agg(
        to_jsonb(row) - ARRAY['created_by','updated_by','created_at','updated_at']
        ORDER BY created_at, id
      ), '[]'::jsonb)
      FROM private.selfserve_catalog_items row
      WHERE p_admin OR active
    )
  );
END;
$$;

CREATE FUNCTION public.selfserve_catalog()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.read_selfserve_catalog(false);
$$;

CREATE FUNCTION public.selfserve_catalog_admin()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT private.read_selfserve_catalog(true);
$$;

CREATE FUNCTION private.validate_selfserve_catalog_fields(
  p_title text, p_description text, p_amount_cents integer, p_currency text, p_active boolean
)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
  IF p_title IS NULL OR length(trim(p_title)) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'Title must be between 1 and 160 characters' USING ERRCODE='22023';
  END IF;
  IF p_description IS NULL OR length(trim(p_description)) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Description must be between 1 and 2000 characters' USING ERRCODE='22023';
  END IF;
  IF p_amount_cents IS NULL OR p_amount_cents NOT BETWEEN 1 AND 10000000
    OR p_currency IS NULL OR p_currency NOT IN ('CAD','USD') OR p_active IS NULL THEN
    RAISE EXCEPTION 'Provide an active status and a CAD or USD price between 0.01 and 100,000'
      USING ERRCODE='22023';
  END IF;
END;
$$;

CREATE FUNCTION private.save_selfserve_catalog_plan(
  p_id uuid, p_title text, p_description text, p_amount_cents integer, p_currency text,
  p_billing_type text, p_minimum_term_months integer, p_active boolean, p_revision integer
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  offer private.selfserve_plan_offers%ROWTYPE;
  current_terms private.selfserve_plan_catalog_rows%ROWTYPE;
  route public.payment_merchant_routes%ROWTYPE;
  next_price_id uuid;
  next_plan_code text;
BEGIN
  PERFORM private.require_selfserve_catalog_admin();
  PERFORM private.validate_selfserve_catalog_fields(p_title,p_description,p_amount_cents,p_currency,p_active);
  IF p_billing_type IS NULL OR p_billing_type NOT IN ('monthly','prepaid')
    OR p_minimum_term_months IS NULL OR p_minimum_term_months NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Choose monthly or prepaid billing and a term between 1 and 120 months'
      USING ERRCODE='22023';
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT * INTO offer FROM private.selfserve_plan_offers WHERE id=p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Plan offer not found' USING ERRCODE='22023'; END IF;
    IF offer.revision IS DISTINCT FROM p_revision THEN
      RAISE EXCEPTION 'Plan changed. Reload the catalog before saving.' USING ERRCODE='40001';
    END IF;
    SELECT * INTO current_terms FROM private.selfserve_plan_catalog_rows WHERE id=p_id;
  END IF;

  IF p_id IS NOT NULL AND ROW(
    current_terms.title,current_terms.description,current_terms.amount_cents,current_terms.currency,
    current_terms.billing_type,current_terms.minimum_term_months
  ) IS NOT DISTINCT FROM ROW(
    trim(p_title),trim(p_description),p_amount_cents,p_currency,p_billing_type,p_minimum_term_months
  ) THEN
    -- Availability alone does not change enrolled terms.
    next_price_id:=offer.price_id;
    UPDATE public.program_plan_prices SET active=p_active,updated_at=now() WHERE id=next_price_id;
  ELSE
    SELECT * INTO STRICT route FROM public.payment_merchant_routes WHERE currency=p_currency;
    next_plan_code:='selfserve_' || replace(gen_random_uuid()::text,'-','');
    INSERT INTO public.program_product_plans (
      plan_code, program_code, display_name, billing_cadence, minimum_commitment_months,
      coverage_months, minimum_contract_amount_cents, post_commitment_behavior, active, metadata
    ) VALUES (
      next_plan_code, 'holistic-foundations', trim(p_title),
      CASE p_billing_type WHEN 'monthly' THEN 'monthly' ELSE 'annual' END,
      p_minimum_term_months, CASE WHEN p_billing_type='prepaid' THEN p_minimum_term_months END,
      p_amount_cents * CASE p_billing_type WHEN 'monthly' THEN p_minimum_term_months ELSE 1 END,
      CASE p_billing_type WHEN 'monthly' THEN 'continues_month_to_month' ELSE 'ends' END,
      true, jsonb_build_object('description', trim(p_description), 'agreement_status', 'held', 'selfserve', true)
    );
    IF offer.price_id IS NOT NULL THEN
      UPDATE public.program_plan_prices SET active=false,updated_at=now() WHERE id=offer.price_id;
    END IF;
    INSERT INTO public.program_plan_prices (
      plan_code, market_code, country_code, currency, amount_cents, merchant_route, checkout_state,
      active, metadata, selfserve_offer_id
    ) VALUES (
      next_plan_code, route.market_code, route.country_code, p_currency, p_amount_cents, route.route_key,
      'held', p_active, '{"payment_release":"held","no_fx_conversion":true}', p_id
    ) RETURNING id INTO next_price_id;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO private.selfserve_plan_offers (price_id,active,created_by,updated_by)
    VALUES (next_price_id,p_active,auth.uid(),auth.uid())
    RETURNING id INTO p_id;
    UPDATE public.program_plan_prices SET selfserve_offer_id=p_id WHERE id=next_price_id;
  ELSE
    UPDATE private.selfserve_plan_offers SET price_id=next_price_id,active=p_active,
      revision=revision+1,updated_by=auth.uid(),updated_at=now()
    WHERE id=p_id;
  END IF;
  RETURN (
    SELECT to_jsonb(row) - ARRAY['display_order','created_at','published']
    FROM private.selfserve_plan_catalog_rows row WHERE id=p_id
  );
END;
$$;

CREATE FUNCTION public.save_selfserve_catalog_plan(
  p_id uuid, p_title text, p_description text, p_amount_cents integer, p_currency text,
  p_billing_type text, p_minimum_term_months integer, p_active boolean, p_revision integer DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.save_selfserve_catalog_plan(
    p_id,p_title,p_description,p_amount_cents,p_currency,p_billing_type,p_minimum_term_months,p_active,p_revision
  );
$$;

CREATE FUNCTION private.save_selfserve_catalog_item(
  p_id uuid, p_title text, p_description text, p_amount_cents integer, p_currency text,
  p_active boolean, p_revision integer
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item private.selfserve_catalog_items%ROWTYPE;
BEGIN
  PERFORM private.require_selfserve_catalog_admin();
  PERFORM private.validate_selfserve_catalog_fields(p_title,p_description,p_amount_cents,p_currency,p_active);

  IF p_id IS NULL THEN
    INSERT INTO private.selfserve_catalog_items (title,description,amount_cents,currency,active,created_by,updated_by)
    VALUES (trim(p_title),trim(p_description),p_amount_cents,p_currency,p_active,auth.uid(),auth.uid())
    RETURNING * INTO item;
  ELSE
    UPDATE private.selfserve_catalog_items SET title=trim(p_title),description=trim(p_description),
      amount_cents=p_amount_cents,currency=p_currency,active=p_active,revision=revision+1,
      updated_by=auth.uid(),updated_at=now()
    WHERE id=p_id AND revision=p_revision
    RETURNING * INTO item;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item changed. Reload the catalog before saving.' USING ERRCODE='40001';
    END IF;
  END IF;
  RETURN to_jsonb(item) - ARRAY['created_by','updated_by','created_at','updated_at'];
END;
$$;

CREATE FUNCTION public.save_selfserve_catalog_item(
  p_id uuid, p_title text, p_description text, p_amount_cents integer, p_currency text,
  p_active boolean, p_revision integer DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
  SELECT private.save_selfserve_catalog_item(p_id,p_title,p_description,p_amount_cents,p_currency,p_active,p_revision);
$$;

REVOKE ALL ON FUNCTION private.require_selfserve_catalog_admin(),
  private.validate_selfserve_catalog_fields(text,text,integer,text,boolean),
  private.read_selfserve_catalog(boolean), public.selfserve_catalog(), public.selfserve_catalog_admin(),
  private.save_selfserve_catalog_plan(uuid,text,text,integer,text,text,integer,boolean,integer),
  public.save_selfserve_catalog_plan(uuid,text,text,integer,text,text,integer,boolean,integer),
  private.save_selfserve_catalog_item(uuid,text,text,integer,text,boolean,integer),
  public.save_selfserve_catalog_item(uuid,text,text,integer,text,boolean,integer)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.read_selfserve_catalog(boolean), public.selfserve_catalog()
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.selfserve_catalog_admin(),
  private.save_selfserve_catalog_plan(uuid,text,text,integer,text,text,integer,boolean,integer),
  public.save_selfserve_catalog_plan(uuid,text,text,integer,text,text,integer,boolean,integer),
  private.save_selfserve_catalog_item(uuid,text,text,integer,text,boolean,integer),
  public.save_selfserve_catalog_item(uuid,text,text,integer,text,boolean,integer)
  TO authenticated;

COMMIT;
