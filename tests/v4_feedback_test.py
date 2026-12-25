"""Synthetic cases only. Private source files belong outside the repository."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'backend'))
import v4_feedback as feedback


class CorpusTests(unittest.TestCase):
    def setUp(self):
        self.files = []
        self.pins = []
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        for number in range(2):
            path = Path(directory.name) / str(number)
            self.files.append(path)
            self.pins.append(self.write(path, f'J{number}'))

    def write(self, path, key, digest=None):
        entry = {'id': key, 'instruction': 'Sample'}
        content = feedback.canonical({'records': [
            {'record': entry, 'sha256': digest or feedback.sha(feedback.canonical(entry))}
        ]})
        path.write_bytes(content)
        return feedback.sha(content), 1

    def read(self):
        with patch.object(feedback, 'SOURCE_FILES', tuple(self.pins)):
            return feedback.load_feedback(self.files)

    def test_exact_inputs(self):
        self.assertEqual(set(self.read()), {'J0', 'J1'})
        self.assertEqual(sum(n for _, n in feedback.SOURCE_FILES), 502)

    def test_drift_no_fallback(self):
        with self.assertRaises(ValueError):
            feedback.load_feedback(self.files[:1])
        self.files[1].write_bytes(b'{}')
        with self.assertRaisesRegex(ValueError, 'revision'):
            self.read()

    def test_wrong_count(self):
        self.pins[1] = (self.pins[1][0], 2)
        with self.assertRaisesRegex(ValueError, 'Incomplete'):
            self.read()

    def test_duplicate_key(self):
        self.pins[1] = self.write(self.files[1], 'J0')
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            self.read()

    def test_bad_entry_even_with_matching_file_digest(self):
        self.pins[1] = self.write(self.files[1], 'J1', '0' * 64)
        with self.assertRaisesRegex(ValueError, 'corrupt'):
            self.read()

    def test_coaching_voice(self):
        feedback.check_text('Review how the routine fits.')
        for text in ('Consider this', 'it MAY help', 'You might', 'Perhaps', 'Try to', ' '):
            with self.subTest(text=text), self.assertRaises(ValueError):
                feedback.check_text(text)

    def test_unsupported_directions(self):
        op = feedback.HeldReview.__new__(feedback.HeldReview)
        op.book = {'A01': {'scope': 'review', 'ownerDecision': False,
                            'v4WritingCondition': {'field': 'cue', 'values': ['Sometimes']}},
                   'A02': {'scope': 'withheld example'}}
        op.citations = {}
        op.answers = {'cue': ['Always']}
        for key in op.book:
            with self.subTest(key=key), self.assertRaises(ValueError):
                op.cite('Card', [key], ['cue'])
        self.assertEqual(op.citations, {})


    def test_no_ranking_before_stage(self):
        op = feedback.HeldReview.__new__(feedback.HeldReview)
        op.stage = None
        op.ranked = False
        with self.assertRaisesRegex(ValueError, 'stage first'):
            op.priorities([])

    def test_stage_source_drift(self):
        op = feedback.HeldReview.__new__(feedback.HeldReview)
        op.stage = None
        op.ranked = False
        with self.assertRaisesRegex(ValueError, 'edition'):
            op.supply_stage('Chronic', 'Example', self.files[0], [])

    def test_distinct_health_priorities(self):
        op = feedback.HeldReview.__new__(feedback.HeldReview)
        op.stage = 'Chronic'
        op.ranked = False
        with self.assertRaisesRegex(ValueError, 'different Drivers'):
            op.priorities([('Cellular Hydration', 'Example', ['cue'])] * 3)


if __name__ == '__main__':
    unittest.main()
