-- When members choose a category without typing a query, term is ''. Match
-- the exact ordering in private.browse_my_usda_foods for that case. The
-- custom plan can now stop at the requested page and its lookahead row.
-- Keep both exact-match branches so the sorting also covers empty brands.
CREATE INDEX usda_foods_category_page_order ON private.usda_foods (
  (CASE WHEN lower(name) = '' THEN 0 WHEN lower(brand) = '' THEN 1
        WHEN source_data_type = 'Foundation' THEN 2
        WHEN source_data_type = 'SR Legacy' THEN 3 ELSE 4 END),
  length(name), fdc_id DESC
);
