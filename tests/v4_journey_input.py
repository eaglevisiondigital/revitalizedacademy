"""Add real V4 source blocks to the fictional Journey cards without private KB files."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts/backend'))
from v4_lead_example import DRIVERS, EXAMPLES, synthetic_submission
from v4_sources import generate, NOTES
from verify_v4_driver_sources import verify

doc = json.load(sys.stdin)
doc.pop('lead_preview')
doc.update(q92='', q123='')
answers = synthetic_submission()
coaching = doc['body'].partition(NOTES)[0]
starts = [coaching.index(name + ' | 60') for name in DRIVERS] + [len(coaching)]
cards = {name: coaching[starts[i]:starts[i + 1]].rstrip() for i, name in enumerate(DRIVERS)}
citations = {name: {'fields': [example[0]]}
             for name, example in zip(DRIVERS, EXAMPLES, strict=True)}
doc['body'], _ = generate(doc['body'], cards, answers, citations)
verify(doc, answers)
print(json.dumps(doc))
