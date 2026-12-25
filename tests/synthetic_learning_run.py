"""Generate an anonymous held draft in memory. No database or network calls.

Run with Python -B and the two feedback paths in pinned order. The first
file's directory must also contain receipt.json with the two approved prompts.
"""

import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'backend'))
import v4_feedback as feedback

PROMPT_HASH = '629a7bc61884f63506592350e7c5607e0471106c9b794ae6d28f5317acd59981'


def _questions(first_file):
    path = Path(first_file).with_name('receipt.json')
    questions = json.loads(path.read_bytes())['questions']
    if feedback.sha(feedback.canonical(questions)) != PROMPT_HASH:
        raise ValueError('Unrecognized question edition')
    return questions


def generate(files, *, step_counts=None, goals=None, prepare=None, **kwargs):
    """Forward optional learning settings directly to the real formatter."""
    files = tuple(files)
    book = feedback.load_feedback(files)
    prompts = _questions(files[0])
    scores = {name: 8 * n for n, name in enumerate(
        ('Overall Health Score', *feedback.DRIVERS))}
    fields = {n: tuple(book[f'D{n:02}']['habits']) or (f'fictional_field_{n}',)
              for n in range(1, 13)}
    answers = {field: ['Synthetic response'] for group in fields.values() for field in group}
    answers.update(goals if goals is not None else {
        'primary_goals': ['Sample goal'],
        'ninety_day_goal': ['Private sample target in the next three months.']
    })
    v = feedback.HeldReview(files, scores, answers, **kwargs)
    if prepare is not None:
        prepare(v)

    parts = ['YOUR ROADMAP', 'Fictional exercise for a private review.',
             'STRENGTHS', 'The sample calendar has one completed entry.',
             'YOUR HEALTH SCORE', v.score_list(),
             'HOW YOUR DRIVERS WORK TOGETHER', 'The sample uses one calendar for all 12 entries.',
             'THE TWELVE DRIVERS | personal coaching detail']
    for n, driver in enumerate(feedback.DRIVERS, 1):
        parts.append(v.card(
            driver, [f'D{n:02}'], fields[n],
            f'Sample entry {n} has one mark.',
            f'Entry {n} shows when the practice started.',
            [f'Open sample page {n}.', f'Check the date on page {n}.',
             f'Mark the empty box on page {n}.', f'Extra choice on page {n}.'][:step_counts[n-1] if step_counts else 3],
            f'Count the marks on sample page {n}.'))
    parts.extend(['FOUNDER-ONLY REVIEW NOTES | synthetic exercise', *prompts])

    parts.extend(f'Source answers | {name}\nEntry · Synthetic response' for name in feedback.DRIVERS)
    blocks = []
    for index in range(4):
        days = [(feedback.DRIVERS[(day - 1) % 12], f'Complete sample calendar row {day}.')
                for day in range(10 * index + 1, 10 * index + 11)]
        title = 'Build the Base' if not index else f'Continue and Review {index}'
        blocks.append((title, f'Practice and adjust the example for block {index + 1}.', days))
    plan = v.plan('Fill 40 calendar rows.',
                  [f'Check sample column {i}.' for i in range(1, 7)],
                  'Mark one row each day.', blocks, 'Count the completed sample rows.')
    return v.finish('\n\n'.join(parts), plan, prompts)


def verify(result):
    """Check each slot independently of the formatter, without logging content."""
    doc, receipt = result
    check = feedback.check
    check(receipt['member_release'] == 'held' and receipt['verified'] == 502 and
          len(receipt['entries']) == 502, 'Expected all 502 entries and a held draft')
    check(not doc['stage'] and not doc['q92'] and not doc['q123'] and
          not receipt['priorities'], 'Unexpected decision or ranking')
    check(len(doc['scores']) == 13 and doc['scores']['Overall Health Score'] == 0,
          'Expected all 13 synthetic scores including zero')
    sections = receipt['sections']
    for n, name in enumerate(feedback.DRIVERS, 1):
        check(doc['scores'][name] == 8 * n and doc['body'].count(f'{name} | {8 * n}') == 1,
              'Incorrect Driver score')
        check(f'D{n:02}' in sections[name]['rules'] and sections[name]['fields'],
              'Missing Driver evidence')
    check(receipt['output_checks']['steps'] == [3] * 12 and
          doc['body'].count('Source answers | Whole Person snapshot') == 1, 'Missing audience checks')
    check(doc['body'].count('How we review\n') == 12, 'Missing review section')
    check(len(re.findall(r'^DAYS ', doc['plan'], re.M)) == 4, 'Missing plan phase')
    check(re.findall(r'^Day (\d+):', doc['plan'], re.M) == [str(i) for i in range(1, 41)],
          'Incomplete daily sequence')
    for day in range(1, 41):
        target = feedback.DRIVERS[(day - 1) % 12]
        citation = sections[f'Day {day}']
        check(citation['driver'] == target and citation['fields'] == sections[target]['fields']
              and citation['rules'] == sections[target]['rules'], 'Wrong daily reference')
    check(feedback.sha(feedback.canonical(doc)) == receipt['document_sha256'],
          'Final document digest mismatch')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Supply the two feedback paths in order.')
    verify(generate(sys.argv[1:]))
    print('PASS. Synthetic held draft. 502 feedback entries, 13 scores, 12 cards and 40 days.')
