# R19-7 Recipe meal types

Elle requested **Remedy** and **Desserts** for Create new content → Recipe → The Living Diet. Both options follow Other, preserving the order and labels of the existing six. The change applies to recipe authoring for any available nutrition methodology because the form draws from one recipe option list.

## Option sources and consumers

| Surface | Evidence |
| --- | --- |
| Create and Edit recipe forms | `portal/portal-programs.js` renders `<select id="content-meal-type">` for recipes. The new options are `<option value="remedy">Remedy</option>` and `<option value="desserts">Desserts</option>`. Edit reuses this form and reads `data.meal_type` by field ID. |
| Save and export | Create and Edit serialize the selected value to `payload.meal_type`. The existing reusable content contract copies `meal_type` as a field. |
| Database | The hosted preview catalog reported `text`, a validated `recipes_meal_type_check`, and `CHECK ((meal_type = ANY (ARRAY['breakfast'::text, 'lunch'::text, 'dinner'::text, 'snack'::text, 'beverage'::text, 'other'::text])))`. The draft migration replaces that check atomically with the eight allowed keys. |
| Recipes list | The recipe title subtext and the row detail both call `contentDetail`, which formats `row.meal_type` with `portal.titleCase`. The recipe list has no meal-type filter or independent label list. |
| Meal planning | Plan composition and member and coach plan views read `meal_plan_template_items.meal_slot`. That scheduling field has its own values and is outside the recipe meal type change. |

The preview catalog read targeted project `ferlxtisjxdvkjkgkqiy` through the Supabase connector. It read schema metadata without writes.

```sql
select c.conname, c.convalidated, pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
where c.conrelid = 'public.recipes'::regclass and c.contype = 'c' and a.attname = 'meal_type'
order by c.conname;
```

## Verification

The required acceptance surface is **HOSTED PREVIEW**. The opening portal probe returned the Cloud proxy denial below (exit 56). The allowlist gap blocks opening the current candidate, creating the two fictional preview recipes, and reopening them in the edit and list views.

```text
$ curl -sS --max-time 20 -o /dev/null -w 'HTTP %{http_code}\n' https://beta.revitalizedacademy.com/portal/
curl: (56) CONNECT tunnel failed, response 403
HTTP 000
```

**Diagnosed and owned.** The R19-7 engineer owns reaching a hosted copy of this branch connected to preview project `ferlxtisjxdvkjkgkqiy`, applying the recipe constraint migration there, and recording the eight choices and both fictional recipe round trips. Production activity for R19-7 totaled zero deployments, migrations, or writes.

**LOCAL supporting evidence.** A focused JSDOM run loaded the portal assets and used an in-process PostgreSQL fixture seeded with the exact six-value check reported by the preview catalog. After applying the migration to that fixture, both fictional recipes were created through the form, then read from the database, rendered in both list placements, and reopened through Edit.

```text
$ node --test /workspace/work/r19g7-tools/verify-meal-types.cjs
Legacy rows preserved: breakfast, lunch, dinner, snack, beverage, other; unsupported value rejected (SQLSTATE 23514)
Create dropdown: Breakfast, Lunch, Dinner, Snack, Beverage, Other, Remedy, Desserts
Remedy: stored=remedy, list copy=Remedy, list detail=Remedy, edit selection=Remedy
Desserts: stored=desserts, list copy=Desserts, list detail=Desserts, edit selection=Desserts
tests 1
pass 1
fail 0
skipped 0
```

```text
$ NODE_PATH=/workspace/revitalizedacademy/node_modules npm run test:production-content
tests 11
pass 11
fail 0
skipped 0
```

## Prior draft relationship

**INDEPENDENT** for the recipe authoring UI, persistence contract, and database constraint. The candidate starts at GitHub `main` commit `79debed92925b920f9052d9c522a796bbf929223`. GitHub changed-file lists for #185–#196 and #200–#208 contained no recipe meal type files or `portal/portal-programs.js`. The R19-1 round register tracks those drafts. [R19-1 establishment record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/codex/r19g-1-reconciliation/docs/operations/r19g-1-reconciliation-20261130.md)
