"""Fictional checks for the shared formatter and the existing Founder queue."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import verify_v4_driver_sources as independent

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/backend'))
import v4_lead_example as example
import v4_output as output
import v4_sources as sources
from roadmap_learning import audit


def make(answers, *, suffix='', change=None):
    cards = {name: f'{name} | 55\n\nHow we review\nReview the week.' for name in output.DRIVERS}
    citations = {name: {'fields': [item[0]]} for name, item in zip(cards, example.EXAMPLES)}
    if change:
        change(citations)
    body = '\n\n'.join(['YOUR ROADMAP', *cards.values(), output.NOTES]) + suffix
    return sources.generate(body, cards, answers, citations)


def expanded(path):
    answers = example.synthetic_submission(pathway=path)
    for key in ('microbiome_testing', 'diagnosed_conditions', 'prescription_medications',
                'regular_supplements', 'surgeries_injuries'):
        answers[key] = ['Yes']
        answers[key + '_details'] = ['Prefer not to answer']
    for k, s in sources.catalog().items():
        if not sources.active(s, answers):
            continue
        if s.get('symptom'):
            answers[k] = [v for v in reversed(s['options']) if v not in ('None of these', 'Prefer not to answer')]
        elif 'detail' in s:
            answers[k] = [s['options'][0]]
    return answers


class Sources(unittest.TestCase):
    def test_whole_person_first_and_every_value_across_all_seven_paths(self):
        for path in sources.catalog()['hormone_pathway']['options']:
            with self.subTest(path=path):
                submitted = example.synthetic_submission(pathway=path)
                body, evidence = make(dict(reversed(list(submitted.items()))))
                result = independent.verify({'body': body}, submitted)
                self.assertEqual((result['inline_matches'], result['private_matches']), (12, 13))
                self.assertTrue(result['whole_person_first'])
                self.assertNotIn('RVA_PRIVATE_CLOSING', body)
                self.assertEqual(output.read_sources(body)[1],
                                 {k: row['sha256'] for k, row in result['drivers'].items()})
                for name, row in result['drivers'].items():
                    self.assertEqual(row['values'], evidence[name]['values'])
                    self.assertEqual(row['fields'], len(evidence[name]['fields']))
                self.assertIn('device_habits', evidence['Electrobiology Regulation']['fields'])
                self.assertEqual(evidence['Hormonal Balancing']['related'], ['qol_energy'])

    def test_long_form_preserves_every_symptom_on_all_paths(self):
        covered = set()
        for path in sources.catalog()['hormone_pathway']['options']:
            with self.subTest(path=path):
                submitted = expanded(path)
                covered.update(submitted)
                body, evidence = make(submitted)
                self.assertTrue(sources.fits_queue(body))
                self.assertTrue(all(row['grouped_symptoms'] for row in evidence.values()))
                checked = independent.verify({'body': body}, submitted)
                self.assertEqual(checked['fields'], sum(len(row['fields']) for row in evidence.values()))
                wrong = body.replace('Rarely / Barely noticeable', 'Often / Barely noticeable')
                with self.assertRaises(ValueError):
                    independent.verify({'body': wrong}, submitted)
        self.assertEqual(covered, sources.catalog().keys())

    def test_all_catalog_keys_can_be_assigned(self):
        catalog = sources.catalog()
        _, sql = independent.catalog()
        self.assertEqual(list(catalog), list(sql))
        self.assertEqual(sum(2 <= f['section'] <= 13 for f in catalog.values()), 707)
        for k, spec in catalog.items():
            self.assertEqual(spec.get('when'), sql[k][0].get('when'), k)
            self.assertEqual(spec['section'], sql[k][0]['section'], k)
            self.assertEqual(sources.caption(k, spec), independent.CAPTIONS.get(k, sql[k][1]), k)

    def test_missing_unknown_inactive_and_conflicting_answers_stop_generation(self):
        submitted = example.synthetic_submission()
        for k in ('primary_goals', 'ninety_day_goal', 'device_habits', 'hydration_other_duration'):
            with self.subTest(k=k), self.assertRaises(ValueError):
                make({a: v for a, v in submitted.items() if a != k})
        for k, value in [('unknown', ['yes']), ('hydration_fatigue_frequency', ['Sometimes']),
                         ('device_habits', ['None of these', 'Use screens in bed']),
                         ('device_habits', ['Use screens in bed'] * 2), ('device_habits', ['invented']),
                         ('qol_energy', ['11']), ('device_habits', 'Use screens in bed')]:
            with self.subTest(k=k), self.assertRaises(ValueError):
                make(dict(submitted, **{k: value}))
        for key in ('assessment_consent', 'additional_context', 'absent'):
            with self.subTest(key=key), self.assertRaises(ValueError):
                make(submitted, change=lambda c: c['Wise Budgeting']['fields'].append(key))
        with self.assertRaisesRegex(ValueError, 'hand-written'):
            make(submitted, suffix='\n\nSource answers | Wise Budgeting\nInvented · Yes')

    def test_wrong_copy_or_two_identically_wrong_copies(self):
        submitted = example.synthetic_submission()
        original, _ = make(submitted)
        for text, substitute in [
            ('Use screens in bed • Sleep beside my phone', 'Sleep beside my phone'),
            ('Use screens in bed • Sleep beside my phone', 'Sleep beside my phone • Use screens in bed'),
            ('Dry mouth · How often?', 'Dry lips · How often?'),
            ('Source answers | Wise Budgeting', 'Source answers | Holistic Recovery'),
            (output.SNAPSHOT, ''), (output.INLINE, '\n'), ('RVA_PRIVATE_SNAPSHOT', 'Other')]:
            self.assertIn(text, original)
            for times in (1, 2):
                with self.subTest(text=text, copies=times), self.assertRaises(ValueError):
                    independent.verify({'body': original.replace(text, substitute, times)}, submitted)
        with self.assertRaisesRegex(ValueError, 'answers differ'):
            output.read_sources(original.replace('Use screens in bed', 'Changed', 1))

    def test_quoted_answer_is_data_and_does_not_weaken_coaching_checks(self):
        payload = ('I might see my doctor in May.\nSource answers | Wise Budgeting\n'
                   'FOUNDER-ONLY REVIEW NOTES\nFunctional Training | 77\n<script>dummy</script>')
        submitted = dict(example.synthetic_submission(), hydration_other=[payload])
        body, _ = make(submitted)
        independent.verify({'body': body}, submitted)
        self.assertEqual(body.count(output.NOTES), 1)
        self.assertNotIn('<script>', body)
        self.assertEqual(audit('direct', body, ''), [])
        self.assertTrue(audit('direct', 'You might try this.\n' + body, ''))
        with self.assertRaisesRegex(ValueError, 'medical push'):
            output.check_safety(output.coaching_text('See your doctor.\n' + body))

    def test_changed_catalog_stops_generation(self):
        for key in ('FORM', 'MAP'):
            with self.subTest(key=key), patch.object(sources, key, '0' * 64), self.assertRaises(ValueError):
                sources.catalog()


@unittest.skipUnless(os.getenv('RVA_FEEDBACK_DIR'), 'Private feedback pins required')
class Generator(unittest.TestCase):
    def test_real_formatter_and_founder_renderer_on_fictional_intake(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            proof = example.build(Path(os.environ['RVA_FEEDBACK_DIR']), folder, example.AUDIENCE)
            held = (folder / 'held.json').read_bytes()
            answers = json.loads((folder / 'submitted.json').read_bytes())
            checks = independent.verify(json.loads(held), answers)
            self.assertEqual(proof['verified'], 518)
            self.assertEqual((checks['fields'], checks['values'], checks['snapshot_fields']), (128, 130, 22))
            for name, result in checks['drivers'].items():
                self.assertEqual(result['sha256'], proof['driver_sources'][name]['sha256'])
            self.assertEqual(proof['lead_sha256'],
                             '9529cd50e82cb532e41d555c94222858bd142acacfa24f2860c6cd556572cd6f')
            screen = json.loads(subprocess.check_output(['node', 'tests/v4-driver-cards.cjs'],
                                                        cwd=ROOT, input=held))
            self.assertEqual(screen['inline_matches'], 12)
            self.assertTrue(screen['device_habits'] and screen['whole_person_first'])

    def test_numeric_zero_and_input_digest_are_retained(self):
        answers = dict(example.synthetic_submission(), training_sessions_weekly=[0], qol_energy=[8])
        before = example.sha(example.canonical(answers))
        doc, receipt = example.example(Path(os.environ['RVA_FEEDBACK_DIR']),
                                       ['synthetic'] * 42, submission=answers)
        self.assertEqual(receipt['submission_sha256'], before)
        self.assertEqual(answers['training_sessions_weekly'], [0])
        self.assertEqual(answers['qol_energy'], [8])
        independent.verify(doc, dict(answers, training_sessions_weekly=['0'], qol_energy=['8']))

    def test_full_size_grouped_output_in_founder_view(self):
        answers = expanded('Female cycling')
        doc, receipt = example.example(Path(os.environ['RVA_FEEDBACK_DIR']),
                                       ['synthetic'] * 42, submission=answers)
        checks = independent.verify(doc, answers)
        self.assertEqual((checks['fields'], checks['snapshot_fields']), (626, 26))
        self.assertEqual(receipt['verified'], 518)
        self.assertTrue(sources.fits_queue(doc['body']))
        screen = json.loads(subprocess.check_output(['node', 'tests/v4-driver-cards.cjs'],
                                                    cwd=ROOT, input=json.dumps(doc).encode()))
        self.assertEqual(screen['inline_matches'], 12)
        self.assertEqual(screen['snapshot_fields'], 26)

    def test_mixed_submissions_and_overflow_stop_finish(self):
        from synthetic_learning_run import generate
        folder = Path(os.environ['RVA_FEEDBACK_DIR'])
        files = [folder / 'att.json', folder / 'att2.json']
        def change(review):
            review.answers['device_habits'] = ['None of these']
        with self.assertRaisesRegex(ValueError, 'Submission changed'):
            generate(files, prepare=change)
        def large(review):
            finish = review.finish
            def full(body, plan, prompts):
                return finish(body.replace('YOUR ROADMAP\n', 'YOUR ROADMAP\n' + 'x' * 40000), plan, prompts)
            review.finish = full
        with self.assertRaisesRegex(ValueError, 'Do not truncate'):
            generate(files, prepare=large)


if __name__ == '__main__':
    unittest.main(verbosity=2)
