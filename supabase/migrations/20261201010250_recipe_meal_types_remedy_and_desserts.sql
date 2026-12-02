alter table public.recipes
  drop constraint recipes_meal_type_check,
  add constraint recipes_meal_type_check
    check (meal_type in (
      'breakfast', 'lunch', 'dinner', 'snack', 'beverage', 'other', 'remedy', 'desserts'
    ));
