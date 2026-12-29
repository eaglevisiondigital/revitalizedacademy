"""Generate a fictional held V4 for TEST. No SQL, sign-in or network activity."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts/backend'))
from v4_lead_example import EXAMPLES, synthetic_submission
from v4_output import DRIVERS, NOTES, STEPS, output_checks
from v4_sources import generate


def fixture():
    cards, citations = {}, {}
    scores = {'Overall Health Score': 72}
    for name, (field, score, finding, why, choices) in zip(DRIVERS, EXAMPLES, strict=True):
        # Deliberately vary the fictional values to check both ends of the scale.
        scores[name] = {'Wise Budgeting': 12, 'The Living Diet': 48, 'Mentality Realignment': 96}.get(name, score)
        citations[name] = {'fields': [field]}
        steps = '\n'.join(f'{i}. {step}' for i, step in enumerate(choices, 1))
        cards[name] = (f'{name} | {scores[name]}\n\nWhat your answers suggest\n{finding}'
                       f'\n\nWhy this matters\n{why}\n\n{STEPS}\n{steps}'
                       '\n\nHow we review\nBring a note about what felt easiest this week.')
    overview = 'YOUR ROADMAP\nYour goal is to enjoy the garden after work. Start with a break outside.'
    body = '\n\n'.join([overview, *cards.values(), NOTES])
    body, _ = generate(body, cards, synthetic_submission('A quieter evening.'), citations)
    document = dict(body=body, scores=scores, stage='', q92='', q123='',
                    plan='\n'.join(f'Day {day}: Keep a garden journal for day {day}.' for day in range(1, 41)))
    output_checks(document)
    return document


if __name__ == '__main__':
    print(json.dumps(fixture(), ensure_ascii=False))
