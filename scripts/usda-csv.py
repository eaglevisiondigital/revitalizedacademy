"""Stream USDA CSV archives to import-usda.cjs. No network or hosted database."""
import csv
import io
import json
import math
from pathlib import Path
import sqlite3
import sys
import tempfile
import zipfile

# Keep the multi-million-row joins on disk. Never unpack archive paths.
csv.field_size_limit(8 * 1024 * 1024)
TYPES = {"foundation_food": "Foundation", "sr_legacy_food": "SR Legacy", "branded_food": "Branded"}


def rows(archive, name, columns, optional=()):
    entries = [f for f in archive.namelist() if Path(f).name == name + ".csv"]
    if len(entries) != 1:
        raise ValueError("Expected exactly one " + name + ".csv")
    with archive.open(entries[0]) as file:
        reader = csv.reader(io.TextIOWrapper(file, encoding="utf-8-sig", newline=""), strict=True)
        header = next(reader)
        indexes = [header.index(field) if field in header or field not in optional else None
                   for field in columns]
        for row in reader:
            if row:
                yield tuple(row[i] if i is not None else "" for i in indexes)


def number(raw):
    if not raw:
        return None
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError("Nonfinite amount")
    return value


def load(archive, db, kind):
    db.executescript("""
        CREATE TABLE selected(id INTEGER PRIMARY KEY,brand TEXT,owner TEXT,barcode TEXT,
            size REAL,unit TEXT,household TEXT,modified TEXT,available TEXT);
        CREATE TABLE foods(id INTEGER PRIMARY KEY,name TEXT,published TEXT);
        CREATE TABLE nutrients(id INTEGER,nutrient INTEGER,amount REAL);
        CREATE TABLE portions(id INTEGER,portion TEXT);
    """)
    # Use the dataset membership table, not acquisition samples or retired
    # versions that can also be present in food.csv.
    if kind == "branded_food":
        optional = ("brand_name", "modified_date", "available_date")
        cols = ("fdc_id", "brand_name", "brand_owner", "gtin_upc", "serving_size",
                "serving_size_unit", "household_serving_fulltext", "modified_date", "available_date")
        db.executemany("INSERT INTO selected VALUES (?,?,?,?,?,?,?,?,?)", rows(archive, kind, cols, optional))
    else:
        db.executemany("INSERT INTO selected(id) VALUES (?)", rows(archive, kind, ("fdc_id",)))
        measures = dict(rows(archive, "measure_unit", ("id", "name")))
        cols = ("fdc_id", "id", "amount", "gram_weight", "portion_description", "modifier", "measure_unit_id")
        for fdc, pid, amount, grams, desc, modifier, unit in rows(archive, "food_portion", cols):
            # A Foundation modifier like "drained" qualifies a measured
            # unit like "cup". SR Legacy often has only the modifier.
            parts = [measures.get(unit, "").strip(), desc.strip(), modifier.strip()]
            label = ", ".join(dict.fromkeys(p for p in parts if p and p != "undetermined"))
            portion = dict(id=pid, amount=number(amount), gramWeight=number(grams), portionDescription=label)
            db.execute("INSERT INTO portions VALUES (?,?)", (fdc, json.dumps(portion)))
    foods = rows(archive, "food", ("fdc_id", "data_type", "description", "publication_date"))
    db.executemany("INSERT INTO foods VALUES (?,?,?)",
                   ((fid, name, date) for fid, dtype, name, date in foods if dtype == kind))
    if db.execute("SELECT 1 FROM selected LEFT JOIN foods USING(id) WHERE foods.id IS NULL LIMIT 1").fetchone():
        raise ValueError("Missing or inconsistent food.csv rows")
    values = rows(archive, "food_nutrient", ("fdc_id", "nutrient_id", "amount"))
    db.executemany("INSERT INTO nutrients VALUES (?,?,?)", (row for row in values if row[2]))
    db.executescript("CREATE INDEX nutrient_food ON nutrients(id); CREATE INDEX portion_food ON portions(id);")


def emit(archive, db, kind):
    catalog = dict()
    for nid, name, unit in rows(archive, "nutrient", ("id", "name", "unit_name")):
        catalog[nid] = dict(id=int(nid), name=name, unitName=unit)
    print(json.dumps(catalog))
    for row in db.execute("SELECT * FROM selected JOIN foods USING(id) ORDER BY id"):
        fid, brand, owner, code, size, unit, household, modified, available, name, date = row
        nutrients = db.execute("SELECT nutrient,amount FROM nutrients WHERE id=?", (fid,)).fetchall()
        portions = [] if kind == "branded_food" else [
            json.loads(p) for p, in db.execute("SELECT portion FROM portions WHERE id=?", (fid,))
        ]
        print(json.dumps(dict(fdcId=fid, dataType=TYPES[kind], description=name, publicationDate=date,
                              brandName=brand, brandOwner=owner, gtinUpc=code or None,
                              servingSize=number(size), servingSizeUnit=unit,
                              householdServingFullText=household, modifiedDate=modified, availableDate=available,
                              foodNutrients=nutrients, foodPortions=portions), allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    with zipfile.ZipFile(sys.argv[1]) as source, tempfile.TemporaryDirectory() as temp:
        with sqlite3.connect(Path(temp) / "staging.db") as connection:
            load(source, connection, sys.argv[2])
            emit(source, connection, sys.argv[2])
        connection.close()
