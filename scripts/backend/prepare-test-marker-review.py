"""Offline only. Compile the privately held, graded workbook to a separate review step.

Requires openpyxl. No network, login, database connection or write to the input.
The schema migration is independent and marks no records on install.
"""
import argparse
import hashlib
import io
import json
import pathlib
import uuid

import openpyxl

WORKBOOK = "60abfa9c6d897cf46c46bf5bd2b8909ae3d3400998d74211c1cabcb9d7c84dab"
COHORT = "e937283f9f62e0faefa7a40fd68db42bfc0046c5e2888f3392f1906a5d4d2e6a"
# Review decisions, Excel row numbers. No fuzzy matching or name-based selection.
# Five rows have only a name signal. The other 21 reviews are outside this decision.
INCLUDE = {13, *range(15, 39), 41, *range(51, 55), *range(56, 61)}
HOLD = {42, 49, 55, 61, 62}


def digest(value):
    return hashlib.sha256(value).hexdigest()


def read_review(source):
    data = source.read_bytes()
    if digest(data) != WORKBOOK:
        raise ValueError("The input is not the reviewed workbook.")
    book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    try:
        coverage = {r[13]: r for r in book["Contact coverage"].iter_rows(min_row=6, values_only=True)}
        decisions = {n: r for n, r in enumerate(book["Review decisions"].values, 1)
                     if r[1] == "Test signal"}
    finally:
        book.close()
    if len(coverage) != 139 or set(decisions) != INCLUDE | HOLD or INCLUDE & HOLD:
        raise ValueError("Review rows differ from the approved selection.")
    chosen = []
    for n in sorted(INCLUDE):
        r = decisions[n]
        key = str(uuid.UUID(r[10]))
        if r[0] != coverage[key][0]:
            raise ValueError("Contact mismatch on row %d" % n)
        evidence = r[4]
        signal = next((code for phrase, code in [
            ("Reserved email domain", "reserved"), ("Test-like email", "test"),
            ("Email alias", "alias")] if phrase in evidence), None)
        if not signal:
            raise ValueError("Missing corroboration on row %d" % n)
        reason = "DT review, Advocate-audit.xlsx, Review decisions row %d. %s. %s" % (n, r[0], evidence)
        if n == 59:
            reason += ". Retain live financial history."
        chosen.append(dict(contact_id=key, sheet_row=n, label=r[0], created=coverage[key][2].date().isoformat(),
                           signal=signal, reason=reason))
    ids = sorted(x["contact_id"] for x in chosen)
    if len(set(ids)) != 35 or digest(",".join(ids).encode("ascii")) != COHORT:
        raise ValueError("The contact set does not match the approved IDs.")
    return chosen


def render(rows):
    payload = json.dumps(rows, ensure_ascii=True, separators=(",", ":"))
    if "$review$" in payload or "$batch$" in payload:
        raise ValueError("Invalid review data.")
    template = pathlib.Path(__file__).with_name("test-marker-review.sql.in").read_text()
    return template.replace("@workbook@", WORKBOOK).replace("@cohort@", COHORT).replace("@rows@", payload)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    args = parser.parse_args()
    if args.output.resolve().is_relative_to(pathlib.Path(__file__).resolve().parents[2]):
        parser.error("Keep all private review files outside the repository.")
    content = render(read_review(args.workbook))
    # Never overwrite a file or follow an existing output symlink.
    with args.output.open("x", encoding="utf8") as handle:
        args.output.chmod(0o600)
        handle.write(content)
    print("35 selected, 5 held, 21 outside the test group. No database connection.")
    print("SQL SHA-256", digest(content.encode()))
