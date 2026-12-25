"""Build a fictional non-client preview offline. Only lead.json is for the browser.

The private feedback directory holds att.json, att2.json and the pinned
pending/saved_edit_learning.py loader. No case, contact or login is an input.
All outputs belong in a private evidence directory outside the repository.
"""
import argparse
import importlib.util
import os
from pathlib import Path

from v4_feedback import HeldReview, canonical, check, sha
from v4_output import DRIVERS, lead_preview
from v4_sources import catalog, active

ROOT = Path(__file__).resolve().parents[2]
AUDIENCE = 'synthetic-non-client'
INDEX = '941399c7333f6c04b9dc0ccb001e7f720d62bce23fac341cbfc24ab0f485ffe6'
LOADER = 'ca03c6240f4e1b2f764f8cd2397585c9149131028a3109f4c884d17c907c821e'
QUESTIONS = [
    '92. Are your bowel movements consistent in quality and frequency throughout the average week?',
    '123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)',
]
# Fixed synthetic inputs, illustrative scores and authored choices in Driver order.
EXAMPLES = (
    ('water_intake_consistency', 74, 'Your water bottle often stays indoors while you garden.',
     'A reminder outdoors makes a drink easier to remember.',
     ['Keep a water bottle near your gardening gloves.',
      'Use a break between meals to drink to thirst within your usual fluid limits.']),
    ('walking_regularity', 80, 'You enjoy walking around the garden after work.',
     'A familiar route gives you a reason to move on a busy day.',
     ['Walk your usual garden path at a comfortable pace when you finish work.']),
    ('sleep_wake_consistency', 76, 'You tend to wake later on weekends.',
     'A familiar morning rhythm leaves more time for your garden.',
     ['Open the curtains when you wake up.',
      'Step outside for morning daylight while you check the plants.',
      'Set a reminder to dim the lights before bed.']),
    ('eating_eat_without_significant_distraction', 68, 'You often answer messages during lunch.',
     'A quieter lunch gives you time to notice when you feel satisfied.',
     ['Put your phone out of reach for the first few bites of lunch.',
      'Pause halfway through the meal to notice how hungry you feel.']),
    ('training_program', 78, 'Carrying a full watering can feels awkward.',
     'A lighter load makes watering easier to fit into a short visit.',
     ['Fill the watering can halfway for a lighter, more comfortable carry.']),
    ('recovery_behavior_relaxation_decompression', 70, 'You take few quiet breaks on workdays.',
     'A break leaves room to enjoy the evening outdoors.',
     ['Set aside five quiet minutes after your last work task.',
      'Leave a chair in a shady spot for breaks in the garden.',
      'Notice how rested you feel the next morning.']),
    ('fiber_whole_foods', 82, 'You enjoy oats and fruit for breakfast.',
     'Familiar foods make it easier to keep a comfortable routine.',
     ['Choose a familiar source of fiber you tolerate well, such as oats.',
      'Write down how comfortable you feel after breakfast.']),
    ('qol_energy', 81, 'You want to understand your usual afternoon energy.',
     'Comparing similar days keeps the focus on your experience.',
     ['Compare your afternoon energy on two days with similar sleep and meals.']),
    ('challenging_learning', 75, 'You enjoy learning the names of new plants.',
     'A hands-on interest gives you a natural way to practice recall.',
     ['Choose one new plant to learn about this week.',
      'Describe its leaves from memory before you check the label.',
      'Share one thing you learned with a friend.']),
    ('daily_habit_consistency', 65, 'A late meeting often cuts into your garden time.',
     'A short visit keeps a busy afternoon from costing you a whole week.',
     ['Reserve a short garden break on your busiest weekday.',
      'If you miss a visit, restart with one small task at your next break.']),
    ('gratitude', 85, 'You enjoy watching a seedling grow.',
     'Noticing what went well gives you a reason to return.',
     ['At the end of your visit, name one small change you enjoyed seeing.']),
    ('wellness_budget', 71, 'You want to keep garden costs predictable.',
     'A clear spending limit protects the activities you enjoy.',
     ['Check which seeds and tools you already have.',
      'Set a spending limit before your next trip to the garden center.',
      'Ask a neighbor about sharing a tool you rarely use.']),
)
PHASES = (
    ('Build the Base', 'Practice and adjust. A short visit gives you a starting point.'),
    ('Continue and Review | Find a rhythm', 'Compare workdays and days off to find a reliable time.'),
    ('Continue and Review | Handle interruptions', 'A shorter visit keeps the routine manageable.'),
    ('Continue and Review | Choose what lasts', 'Keep the reminder that worked on the busiest days.'),
)


def synthetic_submission(marker='RVA_PRIVATE_SNAPSHOT', pathway='Male'):
    """Complete a fictional intake separately from the coaching prose and citations."""
    selected = {
        'primary_goals': ['Energy', 'Other'], 'primary_goals_other': [marker],
        'ninety_day_goal': ['Enjoy my garden after work.'],
        'most_concerning_symptoms': ['No symptoms interfering with daily life.'],
        'hydration_symptoms': ['Dry mouth', 'Other'], 'hydration_other': ['Dry lips after weeding.'],
        'water_intake_consistency': ['Sometimes'], 'walking_regularity': ['Often'],
        'device_habits': ['Use screens in bed', 'Sleep beside my phone'],
        'sleep_wake_consistency': ['Sometimes'], 'training_program': ['Basic routine'],
        'eating_eat_without_significant_distraction': ['Rarely'],
        'recovery_behavior_relaxation_decompression': ['Rarely'], 'fiber_whole_foods': ['Often'],
        'reproductive_screen_path': ['Male' if pathway == 'Male' else 'Female'],
        'hormone_pathway': [pathway], 'challenging_learning': ['Often'],
        'daily_habit_consistency': ['Sometimes'], 'gratitude': ['Often'],
        'wellness_budget': ['Somewhat / informal'],
        'additional_context': ['RVA_PRIVATE_CLOSING'],
    }
    submitted = {}
    for key, spec in catalog().items():
        if not active(spec, submitted):
            continue
        if key in selected:
            submitted[key] = selected[key]
        elif spec.get('symptom'):
            submitted[key] = ['None of these']
        elif spec['kind'] == 'textarea':
            submitted[key] = ['Prefer not to answer']
        elif spec['kind'] == 'range':
            submitted[key] = [str(len(submitted) % 10 + 1)]
        else:
            submitted[key] = [spec['options'][0]]
    return submitted


def example(feedback_dir, markers, *, submission=None):
    path = feedback_dir / 'pending' / 'saved_edit_learning.py'
    check(sha(path.read_bytes()) == LOADER, 'Review the saved edit loader')
    spec = importlib.util.spec_from_file_location('saved_edit_learning', path)
    edits = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(edits)
    scores = {'Overall Health Score': 77}
    answers = synthetic_submission(markers[-1]) if submission is None else submission
    for name, (_, score, *_) in zip(DRIVERS, EXAMPLES, strict=True):
        scores[name] = score
    v = HeldReview([feedback_dir / 'att.json', feedback_dir / 'att2.json'], scores, answers)
    v.manifest_hash = edits.SAVED_EDITS_PIN
    check(len(edits.attach_saved_edits(v)) == 16 and len(v.book) == 518, 'Wrong source count')
    check(sha(canonical({k: sha(canonical(x)) for k, x in v.book.items()})) == INDEX,
          'Wrong feedback edition')
    v.cite('Opening', ['JO24-01', 'JO24-02', 'JO24-03', 'JO24-04', 'JO24-08'], ['ninety_day_goal'])
    parts = [
        'YOUR ROADMAP',
        'You want time in the garden after work. We recommend you judge progress by how often '
        'you enjoy a visit on a busy day. RVA uses your answers to find routines that fit.',
        'This educational example does not diagnose or treat disease or replace professional care.',
        'STRENGTHS', 'You enjoy a familiar walk and learning about plants.',
        'YOUR HEALTH SCORE', 'These sample scores illustrate fictional questionnaire answers.',
        v.score_list(),
        v.supply_stage('Peace', 'RVA uses Peace here because you report no symptoms affecting daily life.',
                       ROOT / 'js/vitality55.js',
                       ['primary_goals', 'most_concerning_symptoms', 'health_interference']),
        v.priorities([(DRIVERS[i], EXAMPLES[i][3], [EXAMPLES[i][0]]) for i in (9, 0, 5)]),
        'HOW YOUR DRIVERS WORK TOGETHER', 'Protecting a quiet break leaves room for a walk.',
        'THE TWELVE DRIVERS | Choose a step that fits your day.',
    ]
    for i, (name, (field, _, finding, why, steps)) in enumerate(zip(DRIVERS, EXAMPLES, strict=True)):
        refs = [f'D{i + 1:02}']
        if i == 0:
            refs.extend(['JO24-13', 'JO24-14'])
        parts.append(v.card(name, refs, [field], finding, why, steps,
                            'Compare how the practice fits on a busy day and a day off.'))
    parts.extend(['FOUNDER-ONLY REVIEW NOTES | Fictional exercise', markers[-2], *QUESTIONS])
    phases = []
    for index, (title, why) in enumerate(PHASES):
        days = [(DRIVERS[d % 12], f'Record what you noticed during your garden visit. {markers[d]}')
                for d in range(index * 10, index * 10 + 10)]
        phases.append((title, why, days))
    plan = v.plan('Compare time outdoors during the first and last ten days.',
                  ['Leave time for reflection.', 'Name one win.', 'Keep walking comfortable.',
                   'Pack a familiar meal.', 'No change.', 'Keep a regular wake time.'],
                  'Mark each garden visit.', phases, 'Which reminder worked best for you?')
    return v.finish('\n\n'.join(parts), plan, QUESTIONS)


def select_preview(audience, doc, receipt):
    """No account switching, case lookup, privileged mode or full-document fallback."""
    check(audience == AUDIENCE, 'Only the synthetic non-client preview is supported')
    check(receipt['member_release'] == 'held' and receipt['document_sha256'] == sha(canonical(doc)),
          'Held source required')
    # Only the exact fictional choices are allowed to leave the private build.
    lead = lead_preview(doc)
    expected = {'drivers': [{'driver': name, 'steps': row[-1]}
                            for name, row in zip(DRIVERS, EXAMPLES, strict=True)]}
    check(lead == expected, 'The preview contains unexpected data')
    check(sha(canonical(lead)) == receipt['output_checks']['lead_preview_sha256'],
          'Projection hash mismatch')
    return lead


def build(feedback_dir, destination, audience):
    check(audience == AUDIENCE, 'Invalid preview audience')
    check(not destination.resolve().is_relative_to(ROOT), 'Keep private output outside the repository')
    markers = [f'RVA_PRIVATE_DAY_{n:02}' for n in range(1, 41)] + [
        'RVA_PRIVATE_FOUNDER_NOTE', 'RVA_PRIVATE_SNAPSHOT']
    submitted = synthetic_submission(markers[-1])
    doc, receipt = example(feedback_dir, markers, submission=submitted)
    check(sha(canonical(submitted)) == receipt['submission_sha256'], 'Submission changed')
    for key, group in [('plan', markers[:40]), ('body', markers[40:])]:
        check(all(doc[key].count(token) == 1 for token in group), 'Missing private marker')
    lead = select_preview(audience, doc, receipt)
    data = canonical(lead)
    check(all(m.encode() not in data for m in markers), 'Private marker in browser data')
    proof = dict(audience=audience, synthetic=True, member_release=receipt['member_release'],
                 canaries=markers, counts=receipt['output_checks']['steps'],
                 held_sha256=sha(canonical(doc)), lead_sha256=sha(data),
                 plan_sha256=receipt['plan_sha256'], plan_days=40,
                 verified=receipt['verified'], kb_index_sha256=receipt['corpus_sha256'],
                 submission_sha256=receipt['submission_sha256'], driver_sources=receipt['driver_sources'],
                 source_map_sha256=receipt['source_map_sha256'], form_sha256=receipt['form_sha256'],
                 source_policy_sha256=receipt['source_policy_sha256'],
                 formatter_sha256=receipt['generator_sha256'],
                 output_policy_sha256=receipt['output_policy_sha256'],
                 fixture_builder_sha256=sha(Path(__file__).read_bytes()))
    destination.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name, contents in [('held.json', canonical(doc)), ('submitted.json', canonical(submitted)),
                           ('proof.json', canonical(proof)), ('lead.json', data)]:
        with (destination / name).open('xb') as stream:
            stream.write(contents)
    return proof


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--feedback-dir', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--audience', choices=[AUDIENCE], required=True)
    args = parser.parse_args()
    os.umask(0o077)
    print(build(args.feedback_dir, args.destination, args.audience)['lead_sha256'])
