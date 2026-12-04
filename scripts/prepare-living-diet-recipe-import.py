#!/usr/bin/env python3
"""Prepare a reviewed, insert-only Living Diet import from a Cronometer ZIP.

The context JSON contains methodology_id, author_id, baseline_checksum,
baseline_titles, active_nutrients, and reviewed_aliases (CSV title to existing
title). Obtain the baseline checksum from the same production snapshot as the
titles using the expression in the generated SQL. Keep source data, context,
generated SQL, and the receipt outside the repository.
"""

import argparse
import csv
import io
import json
import re
import unicodedata
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4


SOURCE_FIELDS = {"Food ID", "Food Name", "Comments", "Amount"}
REQUIRED_NUTRIENTS = {"energy_kcal", "protein_g", "carbohydrate_g", "fat_g"}
NUTRIENT_ALIASES = {
    "b1_thiamine_mg": "thiamin_mg",
    "b2_riboflavin_mg": "riboflavin_mg",
    "b3_niacin_mg": "niacin_mg",
    "b5_pantothenic_acid_mg": "pantothenic_acid_mg",
    "b6_pyridoxine_mg": "vitamin_b6_mg",
    "b12_cobalamin_ug": "vitamin_b12_ug",
    "vitamin_a_ug": "vitamin_a_rae_ug",
    "vitamin_d_iu": "vitamin_d_ug",
    "carbs_g": "carbohydrate_g",
    "monounsaturated_g": "monounsaturated_fat_g",
    "polyunsaturated_g": "polyunsaturated_fat_g",
    "saturated_g": "saturated_fat_g",
    "trans_fats_g": "trans_fat_g",
    "omega_3_g": "omega3_g",
    "omega_6_g": "omega6_g",
    "ala_g": "omega3_ala_g",
    "dha_g": "omega3_dha_g",
    "epa_g": "omega3_epa_g",
    "aa_g": "omega6_aa_g",
    "la_g": "omega6_la_g",
    "phytosterol_mg": "phytosterols_mg",
}


def normalize_title(title):
    return " ".join(unicodedata.normalize("NFKC", title).lower().split())


def map_nutrition(source, active_nutrients):
    nutrition = {}
    for heading, raw_value in source.items():
        if heading in SOURCE_FIELDS or raw_value == "":
            continue
        slug = re.sub(r"[^a-z0-9]+", "_", heading.lower().replace("µ", "u")).strip("_")
        key = NUTRIENT_ALIASES.get(slug, slug)
        value = Decimal(raw_value)
        if key not in active_nutrients or key in nutrition or not value.is_finite():
            raise ValueError(f"Invalid or unmapped nutrient {heading!r}")
        if slug == "vitamin_d_iu":
            value /= 40
        nutrition[key] = format(value, "f")
    if not REQUIRED_NUTRIENTS <= nutrition.keys():
        raise ValueError("Missing energy, protein, carbohydrate, or fat")
    return nutrition


def read_archive(path, context):
    baseline_titles = {normalize_title(title): title for title in context["baseline_titles"]}
    aliases = context["reviewed_aliases"]
    if not set(aliases.values()) <= set(baseline_titles.values()):
        raise ValueError("Reviewed aliases must point to existing titles")
    active_nutrients = set(context["active_nutrients"])
    incoming, skipped, failures = [], [], []
    seen_titles, seen_food_ids, used_aliases = set(), set(), set()
    with zipfile.ZipFile(path) as archive:
        entries = sorted(
            (entry for entry in archive.infolist()
             if PurePosixPath(entry.filename).parent == PurePosixPath("Attachments")
             and PurePosixPath(entry.filename).suffix.lower() == ".csv"),
            key=lambda entry: entry.filename,
        )
        for entry in entries:
            try:
                with archive.open(entry) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as stream:
                    fields, values = list(csv.reader(stream, strict=True))
                if len(fields) != len(values) or len(fields) != len(set(fields)) or not SOURCE_FIELDS <= set(fields):
                    raise ValueError("Invalid Cronometer headers or row width")
                source = dict(zip(fields, values))
                title, amount, note, food_id = (source[key] for key in ("Food Name", "Amount", "Comments", "Food ID"))
                title_key = normalize_title(title)
                if not title_key or not amount.strip() or not food_id.isdecimal():
                    raise ValueError("Missing or invalid title, amount, or Food ID")
                if title_key in seen_titles or food_id in seen_food_ids:
                    raise ValueError("Repeated title or Food ID within the ZIP")
                seen_titles.add(title_key)
                seen_food_ids.add(food_id)
                duplicate = baseline_titles.get(title_key) or aliases.get(title)
                if duplicate:
                    if title in aliases:
                        used_aliases.add(title)
                    skipped.append({"title": title, "existing_title": duplicate})
                    continue
                # Nutrition values describe one amount as exported, including a full-recipe amount.
                instructions = f"Amount: {amount}"
                if note:
                    instructions += f"\n\n{note}"
                incoming.append({
                    "id": str(uuid4()), "title": title, "amount": amount, "note": note,
                    "instructions": instructions, "nutrition": map_nutrition(source, active_nutrients),
                })
            except (ValueError, InvalidOperation, csv.Error) as error:
                failures.append(f"{entry.filename}: {error}")
    if failures:
        raise ValueError("\n".join(failures))
    if set(aliases) != used_aliases:
        raise ValueError("Reviewed aliases contain titles absent from the ZIP")
    return incoming, skipped


def dollar_quote(value):
    index = 0
    while f"$rva_{index}$" in value:
        index += 1
    delimiter = f"$rva_{index}$"
    return f"{delimiter}{value}{delimiter}"


def prepare_sql(context, incoming):
    methodology = UUID(context["methodology_id"])
    author = UUID(context["author_id"])
    checksum = context["baseline_checksum"]
    if not re.fullmatch(r"[a-f0-9]{32}", checksum):
        raise ValueError("Invalid baseline checksum")
    payload = dollar_quote(json.dumps(incoming, ensure_ascii=False, allow_nan=False))
    block = f"""
DECLARE
  inserted_count integer;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  LOCK TABLE public.recipes IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT name FROM public.nutrition_methodologies WHERE id = '{methodology}')
      IS DISTINCT FROM 'The Living Diet'
    OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = '{author}') THEN
    RAISE EXCEPTION 'Could not verify the Living Diet methodology and author';
  END IF;
  IF (SELECT md5(string_agg(md5(to_jsonb(r)::text), '' ORDER BY r.id))
      FROM public.recipes r) IS DISTINCT FROM '{checksum}' THEN
    RAISE EXCEPTION 'Production baseline changed; review a fresh snapshot before importing';
  END IF;

  INSERT INTO public.recipes (id, methodology_id, created_by, status, title,
                             servings, instructions, nutrition)
  SELECT src.id, '{methodology}', '{author}', 'draft', src.title, 1, src.instructions,
         (SELECT jsonb_object_agg(n.key, n.value::numeric)
          FROM jsonb_each_text(src.nutrition) AS n)
  FROM jsonb_to_recordset({payload}::jsonb)
    AS src(id uuid, title text, instructions text, nutrition jsonb)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.recipes r
    WHERE lower(trim(regexp_replace(normalize(r.title, NFKC), '[[:space:]]+', ' ', 'g')))
        = lower(trim(regexp_replace(normalize(src.title, NFKC), '[[:space:]]+', ' ', 'g')))
  );
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  IF inserted_count <> {len(incoming)} THEN
    RAISE EXCEPTION 'Expected {len(incoming)} new drafts, inserted %', inserted_count;
  END IF;
END;
"""
    return f"DO {dollar_quote(block)};\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("context", type=Path)
    parser.add_argument("--sql", type=Path, required=True)
    parser.add_argument("--receipt", type=Path, required=True)
    args = parser.parse_args()
    try:
        context = json.loads(args.context.read_text(encoding="utf8"))
        incoming, skipped = read_archive(args.archive, context)
        if len(incoming) + len(skipped) != 99:
            raise ValueError("Expected exactly 99 recipe CSVs")
        sql = prepare_sql(context, incoming)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        parser.exit(1, f"{error}\n")
    args.sql.write_text(sql, encoding="utf8")
    args.receipt.write_text(json.dumps({"inserts": incoming, "skips": skipped}, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
