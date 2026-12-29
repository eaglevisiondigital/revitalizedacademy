"""Fictional V4 results only. No live case, reader, credential or publication."""
from collections import defaultdict
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'backend'))
import v4_output as rules
from synthetic_learning_run import generate
from v4_feedback import HeldReview

GOALS = {'primary_goals': ['Sleep', 'Energy'],
         'ninety_day_goal': ['Spend a morning in the garden with my family.']}
FIRST = '1. Pick a convenient break.'
ROUTINE = (
    'Consult your doctor before beginning this routine.',
    'Always check with a healthcare professional.',
    'Speak with your healthcare provider before making any changes.',
    'Get medical clearance before you start.',
    'Book a routine check-up.',
    'Schedule an appointment with your physician.',
    'Arrange a medical assessment now.',
    'Take your food log to your clinician.',
    'Ask your GP for routine blood work.',
    'Seek medical advice if needed.',
    'You need a clinical evaluation.',
    'We recommend talking to a medical professional.',
    'Check in with your healthcare provider at every review.',
    'Contact your family doctor just in case.',
    'Get blood tests as a precaution.',
    'Report the results to a clinician.',
    'SEE YOUR DOC\u200bTOR.',
    'A routine medical review is recommended.',
    'If you have chest pain, stop. Schedule a routine appointment.',
    'For new symptoms, always consult your physician before making any changes.',
    'Clear this routine with your doctor first.',
    'Run your walking plan by your healthcare provider.',
    'Start with an annual physical.',
    'Have your GP check the plan.',
    'Get medical sign-off.',
    'Touch base with a clinician.',
    'Plan a routine visit to your physician.',
    'Ask for a referral to a specialist.',
    'For fatigue, book a routine medical appointment.',
    'Stop for chest pain and arrange a routine checkup.',
)
SAFETY = (
    'This educational guide does not replace professional medical advice.',
    'This report is educational and cannot replace professional medical advice.',
    'Follow the personal fluid limits your clinician has set.',
    'Take your medication as prescribed by your doctor.',
    'Stop if you feel short of breath.',
    'Seek prompt medical advice if symptoms worsen.',
    'Because stairs repeatedly leave you winded, discuss this with a health professional before increasing effort.',
    'Talk with a clinician about the breathlessness before increasing activity.',
    'For sudden or severe trouble breathing, chest pain or pressure, or fainting, call emergency services.',
    'Get urgent medical help if you cannot breathe.',
    'Ask your pharmacist about medication interactions.',
    'Book an appointment with your doctor if symptoms persist.',
    'If your pain gets worse, contact your clinician.',
    'Seek emergency medical help for slurred speech or one-sided weakness.',
    'Always seek urgent medical attention for chest pressure.',
)


def fixture():
    cards = []
    scores = {'Overall Health Score': 77}
    for i, name in enumerate(rules.DRIVERS):
        scores[name] = i
        steps = [FIRST, '2. Mark the break.', '3. Review the week.'][:1 + i % 3]
        cards.append(f'{name} | {i}\n\nWhat your answers suggest\nPrivate finding\n\n'
                     'Why this matters\nPrivate reason\n\n' + rules.STEPS + '\n' +
                     '\n'.join(steps) + '\n\nHow we review\nPrivate discussion.')
    cards = [text + rules.INLINE + 'Sample · Private answer.' for text in cards]
    groups = [rules.SOURCE + name + '\nSample · Private answer.' for name in rules.DRIVERS]
    body = '\n\n'.join(['YOUR ROADMAP', *cards, rules.NOTES, *groups])
    return {'body': rules.include_snapshot(body, GOALS), 'scores': scores,
            'plan': '\n'.join(f'Day {n}: Private task {n}.' for n in range(1, 41)),
            'stage': 'Private stage', 'history': ['Private editor'], 'attachments': ['Private export']}


class Outputs(unittest.TestCase):
    def test_plan_keeps_tracker_and_all_days_without_the_retired_section(self):
        book = defaultdict(lambda: {'scope': 'review', 'instruction': 'Synthetic rule.'})
        for key, text in [('J174', 'Milestone, End Goal'), ('W19', '10, 20, 30, 40'),
                          ('R14', 'before selecting'), ('N105', 'three')]:
            book[key]['instruction'] = text
        scores = {k: 50 for k in ('Overall Health Score', *rules.DRIVERS)}
        with patch('v4_feedback.load_feedback', return_value=book):
            review = HeldReview([], scores, GOALS)
        self.assertNotIn('P16', review.used)
        driver = rules.DRIVERS[0]
        review.citations[driver] = {'rules': ['D01']}
        blocks = [('Build the Base' if i == 0 else 'Continue and Review', 'Practice and adjust.',
                   [(driver, 'Sample task.') for _ in range(10)]) for i in range(4)]
        plan = review.plan('Sample goal.', 'Sample tracker.', blocks, 'Sample review.')
        self.assertIn('END GOAL\n\nSample goal.\n\nDaily tracker: Sample tracker.\n\nDAYS 1', plan)
        self.assertEqual(plan.count('Sample task.'), 40)
        self.assertTrue(plan.endswith('COACH REVIEW\n\nSample review.'))
        with self.assertRaisesRegex(ValueError, 'retired framework'):
            review.plan('Sample goal.', 'P.A.T.H.S. steps', blocks, 'Sample review.')

    def test_retired_steps_cannot_return_in_saved_coaching_copy(self):
        doc = fixture()
        for obsolete in ('Keep these P.A.T.H.S. steps gentle this week', 'PATHS', 'P A T H S',
                         'p.a.t.h.s | DAILY REGIMEN', 'Paths framework', 'P\u200bATHS', 'H | Healthy foods: 4',
                         'Prayer, Affirmations, Training, Healthy foods, Supplements, Sleep',
                         'P | Prayer: 1\nA | Affirmations: 2\nT | Training: 3\n'
                         'H | Healthy foods: 4\nS | Supplements: 5\nS | Sleep: 6'):
            for field, before in [('plan', 'Private task 1.'), ('body', 'Private finding'),
                                  ('body', 'Pick a convenient break.')]:
                with self.subTest(field=field, before=before, text=obsolete):
                    edited = dict(doc)
                    edited[field] = doc[field].replace(before, obsolete, 1)
                    with self.assertRaisesRegex(ValueError, 'retired framework'):
                        rules.output_checks(edited)

    def test_unrelated_topics_and_private_responses_are_preserved(self):
        topics = ('Sleep', 'Prayer', 'Affirmations', 'Training', 'Healthy foods', 'Supplements')
        for step in ('Walk on level paths.', *topics):
            rules.check_steps([step])
        doc = fixture()
        expected = rules.lead_preview(doc)
        for day, topic in enumerate(topics, 1):
            doc['plan'] = doc['plan'].replace(f'Private task {day}.', topic)
            doc['body'] = doc['body'].replace('Private finding', topic, 1)
        doc['body'] = doc['body'].replace('Private answer.', 'P.A.T.H.S.')
        doc['body'] = doc['body'].replace(GOALS['ninety_day_goal'][0], 'PATHS')
        self.assertEqual(rules.lead_preview(doc), expected)
        self.assertEqual(doc['body'].count('P.A.T.H.S.'), 24)

    def test_only_names_and_numbered_choices(self):
        doc = fixture()
        result = rules.lead_preview(doc)
        self.assertEqual(set(result), {'drivers'})
        self.assertEqual([r['driver'] for r in result['drivers']], list(rules.DRIVERS))
        self.assertEqual([len(r['steps']) for r in result['drivers']], [1, 2, 3] * 4)
        for r in result['drivers']:
            self.assertEqual(set(r), {'driver', 'steps'})
        for secret in ['Private', 'Source answers', 'garden', 'Day ', 'plan', 'history', 'stage']:
            self.assertNotIn(secret, json.dumps(result))
        # Even a completely different private plan cannot change the serialized preview.
        self.assertEqual(result, rules.lead_preview(dict(doc, plan=doc['plan'].replace('Private', 'Another'))))

    def test_range_and_nested_lists(self):
        for bad in ([], ['A', 'B', 'C', 'D'], [' '], ['A', 'a'], ['a\n2. b'], ['a\r4. b'],
                    ['a\u2028b'], ['a 4. b'], ['1. Hidden'], 'abc', ['<details>'], ['Day 40: run'],
                    ['40-day plan'], ['40\u2011day plan'], ['Build the Base'], ['Source answers | Hidden']):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                rules.check_steps(bad)

    def test_after_a_save_reparse_the_actual_text(self):
        doc = fixture()
        for bad in ['', '1. Private task 40.', FIRST + '\n4. Extra', '2. No first step',
                    FIRST + '\n2. Second\n3. Third\n4. Fourth', FIRST + '\nUnnumbered',
                    '1. Follow the emergency instructions in the overview.']:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                rules.lead_preview(dict(doc, body=doc['body'].replace(FIRST, bad, 1)))
        with self.assertRaises(ValueError):
            rules.output_checks(dict(doc, plan=doc['plan'] + '\nSee emergency guidance above.'))
        with self.assertRaises(ValueError):
            rules.output_checks(dict(doc, body=doc['body'].replace(rules.SNAPSHOT, '')))
        with self.assertRaises(ValueError):
            rules.output_checks(dict(doc, body=doc['body'].replace('Functional Training |', 'Other |')))

    def test_inline_safety(self):
        for bad in ('Follow the emergency instructions in the overview.',
                    'SEE THE EMERGENCY\nDIRECTIONS ABOVE.',
                    'Follow the emergency-instructions in the introduction.',
                    'For emergencies, see the earlier section.',
                    'Follow the instructions in the overview.',
                    'Follow the safety advice above.', 'The overview explains what to do in an emergency.',
                    'See the emer\u200bgency instructions.'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                rules.check_safety(bad)
        rules.check_safety('For severe breathing trouble, call emergency services.')
        rules.check_safety('Review once a week. Each day below has one focus.')

    def test_routine_medical_pushes_fail_without_weakening_safety(self):
        for direction in ROUTINE:
            with self.subTest(direction=direction), self.assertRaisesRegex(ValueError, 'medical push'):
                rules.check_safety(direction)
        for direction in (*SAFETY, 'Book an appointment with your coach.',
                          'Plan for the cost of medical appointments in your budget.'):
            with self.subTest(direction=direction):
                rules.check_safety(direction)

    def test_check_finished_overview_each_driver_and_plan(self):
        doc = fixture()
        for location in ('YOUR ROADMAP', *rules.DRIVERS, 'Day 1:', 'Day 40:'):
            field = 'plan' if location.startswith('Day ') else 'body'
            # Apply to ordinary prose, not just the numbered step list.
            index = doc[field].index(location)
            text = doc[field].index('\n', index) + 1 if field == 'body' else index + len(location)
            modified = dict(doc)
            modified[field] = doc[field][:text] + ' ' + ROUTINE[0] + '\n' + doc[field][text:]
            with self.subTest(location=location), self.assertRaisesRegex(ValueError, 'medical push'):
                rules.output_checks(modified)

    def test_safe_steps_remain_verbatim_and_source_quotes_stay_private(self):
        doc = fixture()
        doc['body'] = doc['body'].replace('Spend a morning in the garden with my family.', ROUTINE[0])
        self.assertIn(ROUTINE[0], doc['body'])
        for direction in SAFETY:
            modified = dict(doc, body=doc['body'].replace(FIRST, '1. ' + direction, 1))
            result = rules.lead_preview(modified)
            self.assertEqual(result['drivers'][0]['steps'], [direction])
            self.assertNotIn(ROUTINE[0], json.dumps(result))
            self.assertTrue(rules.output_checks(modified)['medical_push_check'])

    def test_goals_required_and_must_match_source(self):
        for bad in ({}, {'primary_goals': ['Energy']}, dict(GOALS, ninety_day_goal=['  ']),
                    dict(GOALS, primary_goals='Energy')):
            with self.subTest(keys=list(bad)), self.assertRaises(ValueError):
                rules.include_snapshot(rules.NOTES, bad)
        held = fixture()['body']
        self.assertEqual(rules.include_snapshot(held, GOALS), held)
        self.assertLess(held.index(rules.SNAPSHOT), held.index('Source answers | Cellular Hydration'))
        for bad in (held.replace('garden', 'kitchen'), held + '\n' + rules.snapshot(GOALS),
                    held.replace(rules.SNAPSHOT, 'Source answers | Wise Budgeting\n' + rules.SNAPSHOT)):
            with self.assertRaises(ValueError):
                rules.include_snapshot(bad, GOALS)

    def test_verbatim_sources_cannot_inject_a_card(self):
        answer = 'Meet a friend in May.\nFunctional Training | 44\n2. User text.'
        lines = rules.snapshot(dict(GOALS, ninety_day_goal=[answer])).splitlines()
        self.assertEqual(len(lines), 3)
        self.assertEqual(json.loads(lines[-1].split(' · ')[1]), answer)


@unittest.skipUnless(os.getenv('RVA_FEEDBACK_DIR'), 'Private source pins required for generation')
class Generator(unittest.TestCase):
    def setUp(self):
        root = Path(os.environ['RVA_FEEDBACK_DIR'])
        self.files = [root / 'att.json', root / 'att2.json']

    def test_all_drivers_all_allowed_sizes(self):
        for offset in range(3):
            counts = [(i + offset) % 3 + 1 for i in range(12)]
            goals = dict(GOALS, ninety_day_goal=[f'Meet a friend in May on route {offset}.'])
            doc, receipt = generate(self.files, step_counts=counts, goals=goals)
            self.assertEqual(receipt['output_checks'], rules.output_checks(doc))
            self.assertEqual(receipt['output_checks']['steps'], counts)
            self.assertIn(rules.snapshot(goals) + '\n', doc['body'])
            self.assertEqual(doc['body'].count(rules.SNAPSHOT), 1)
            self.assertNotIn('calendar row', json.dumps(rules.lead_preview(doc)))
            self.assertEqual(doc['plan'].count('Complete sample calendar row'), 40)
            self.assertEqual(receipt['member_release'], 'held')

    def test_missing_goals_or_steps_fail_generation(self):
        with self.assertRaises(ValueError):
            generate(self.files, goals={})
        for i in range(12):
            counts = [1] * 12
            for invalid in (0, 4):
                counts[i] = invalid
                with self.subTest(driver=i, size=invalid), self.assertRaisesRegex(ValueError, '1 to 3'):
                    generate(self.files, step_counts=counts)

    def test_functional_training_rejects_the_removed_pointer(self):
        name = 'Functional Training'
        scores = {k: 50 for k in ('Overall Health Score', *rules.DRIVERS)}
        def attempt(review):
            field = next(iter(review.book['D05']['habits']), 'sample')
            review.answers[field] = ['Sample']
            review.card(name, ['D05'], [field], 'Walking is a goal.', 'Your goal is comfort.',
                        ['Follow the emergency instructions in the overview.'], 'Compare comfort.')
        with self.assertRaisesRegex(ValueError, 'safety instructions'):
            attempt(HeldReview(self.files, scores, dict(GOALS)))

    def test_generator_rejects_routine_referrals_and_preserves_specific_guidance(self):
        scores = {k: 50 for k in ('Overall Health Score', *rules.DRIVERS)}
        def card(review, step):
            field = next(iter(review.book['D05']['habits']), 'sample')
            review.answers[field] = ['Sample']
            return review.card('Functional Training', ['D05'], [field], 'Walking is a goal.',
                               'Your goal is comfort.', [step], 'Compare comfort.')
        for step in ROUTINE:
            with self.subTest(step=step), self.assertRaisesRegex(ValueError, 'medical push'):
                card(HeldReview(self.files, scores, dict(GOALS)), step)
        for step in SAFETY:
            self.assertIn('1. ' + step, card(HeldReview(self.files, scores, dict(GOALS)), step))

    def test_generator_refuses_a_push_outside_the_recommendations(self):
        def overview(review):
            finish = review.finish
            def with_referral(body, plan, prompts):
                return finish(body.replace('YOUR ROADMAP\n', 'YOUR ROADMAP\n' + ROUTINE[1] + '\n'),
                              plan, prompts)
            review.finish = with_referral

        def plan_review(review):
            plan = review.plan
            review.plan = lambda goal, tracker, blocks, coach: plan(goal, tracker, blocks, ROUTINE[2])

        for hook in (overview, plan_review):
            with self.subTest(location=hook.__name__), self.assertRaisesRegex(ValueError, 'medical push'):
                generate(self.files, prepare=hook)


if __name__ == '__main__':
    unittest.main(verbosity=2)
