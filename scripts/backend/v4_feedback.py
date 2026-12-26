"""Private operator input for one held Founder review. No data access or publication."""
import hashlib
import json
import re
from pathlib import Path

import v4_output
import v4_sources
from v4_output import DRIVERS

# Hash the inputs before parsing. The attachments are private, outside the site.
SOURCE_FILES = (
    ('a59d9027d33ca650f13fd71933eeffe76cccdcf39ae6e7b4264f9c52f09a1482', 332),
    ('2250ea3d8d4e404f5347bb052cc73cf07e2330a4e14153effb2fe179dd33720a', 170),
)


def check(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def load_feedback(files):
    check(len(files) == 2, 'Two verified source files required')
    sources = {}
    for path, (pin, count) in zip(files, SOURCE_FILES):
        content = Path(path).read_bytes()
        check(sha(content) == pin, 'Wrong source revision')
        items = json.loads(content)['records']
        check(len(items) == count, 'Incomplete source')
        for item in items:
            record = item['record']
            key = record['id']
            check(key not in sources and sha(canonical(record)) == item['sha256'],
                  'Duplicate or corrupt feedback')
            sources[key] = record
    return sources


def check_text(text):
    check(isinstance(text, str) and text.strip(), 'Empty text')
    check(not re.search(r"\b(consider(?:ing)?|may|might|perhaps|possibly|probably|could|maybe|suggests?|seems?|try to|if useful|as appropriate|it is worth|it['’]s worth|can help)\b|—", text, re.I),
          'Review wording')


class HeldReview:
    """Format reviewed writing. Never infer a stage, recalculate or authorize a release."""

    def __init__(self, files, scores, answers, *, learning=None):
        self.book = load_feedback(files)
        self.learning = {}
        self.manifest_hash = None
        if learning is not None:
            from roadmap_learning import load_manifest
            self.manifest_hash = learning['pin']
            load_manifest(self.book, learning['path'], self.manifest_hash, learning['batches'],
                          [s[0] for s in SOURCE_FILES], simulation=learning.get('simulation', False))
            self.learning = {k:v for k,v in self.book.items() if 'change_hashes' in v}
        check(set(scores) == {'Overall Health Score', *DRIVERS}
              and all(type(v) is int and 0 <= v <= 100 for v in scores.values()),
              'Expected all 13 existing scores')
        self.scores = dict(scores)
        submitted = canonical(answers)
        self.submission_sha256 = sha(submitted)
        self.answers = v4_sources.display_values(json.loads(submitted))
        self.answer_sha256 = sha(canonical(self.answers))
        self.citations = {}
        self.used = set()
        self.cards = {}
        self.action_plan = None
        self.habit_evidence = {}
        self.stage = None
        self.ranked = False
        self.cite('structure', ['J133', 'J135', 'J136', 'J137', 'J174', 'R14',
                               'R15', 'R16', 'R20', 'P10', 'P16', 'W17', 'W19',
                               'N095', 'N097', 'N098', 'N105', 'N106'])
        self.milestone, self.end = re.findall('Milestone|End Goal', self.rule('J174'))
        self.review_days = [int(n) for n in re.findall(r'\d+', self.rule('W19'))]
        self.regimen = re.split(',? and |, ', self.rule('P16').removeprefix('Cover ').rstrip('.'))
        check(self.review_days == [10, 20, 30, 40] and len(self.regimen) == 6,
              'Review the plan policy')
        check('before selecting' in self.rule('R14') and 'three' in self.rule('N105'),
              'Review the ordering policy')

    def rule(self, key):
        self.used.add(key)
        return self.book[key]['instruction']

    def cite(self, section, ids, fields=()):
        check(section not in self.citations and ids, 'Duplicate or empty citation')
        for key in ids:
            record = self.book[key]
            check('withheld example' not in record['scope'], 'Withheld instruction')
            if key.startswith('A'):
                cond = record['v4WritingCondition']
                check(cond and not record['ownerDecision'] and cond['field'] in fields
                      and set(cond['values']).intersection(self.answers[cond['field']]),
                      'Unsupported example')
            self.rule(key)
        check(all(self.answers.get(k) for k in fields), 'Missing assessment evidence')
        self.citations[section] = dict(rules=ids, fields=list(fields))

    def supply_stage(self, name, rationale, source_path, fields):
        """Accept an explicit, sourced coaching assessment for one held report.

        This is an operator decision. No score bands, inference from answer text,
        self-rating fallback, clinical diagnosis or automatic staging of members.
        """
        check(self.stage is None and not self.ranked, 'Stage already supplied')
        source = Path(source_path).read_bytes()
        check(sha(source) == 'f37245fe91407b8e2b02fbbebf91cf4af32f468ef67e321753f8d91ce0c4af59',
              'Check Health Spectrum edition')
        check(name in ('Peace', 'Impaired', 'Dysregulated', 'Chronic', 'Chaos')
              and f'<dt>{name}</dt>' in source.decode(), 'Unknown coaching stage')
        check('health_interference' in fields and 'most_concerning_symptoms' in fields
              and 'primary_goals' in fields and 'self_perceived_spectrum' not in fields,
              'Stage requires direct evidence')
        check_text(rationale)
        self.cite('Coaching stage', ['R14', 'R15', 'F06', 'W16', 'J131'], fields)
        self.stage = name
        self.stage_source = sha(source)
        self.stage_text = 'HEALTH SPECTRUM STAGE\n\n' + name + '\n\n' + rationale
        return self.stage_text

    def priorities(self, choices):
        check(self.stage and not self.ranked, 'Supply the stage first')
        check(len(choices) in (3, 4) and len({n for n, _, _ in choices}) == len(choices),
              'Expected three or four different Drivers')
        lines = ['YOUR PRIMARY HEALTH DRIVERS']
        for i, (name, reason, fields) in enumerate(choices, 1):
            check(name in DRIVERS[:-1] and fields, 'Health Driver evidence required')
            check_text(reason)
            self.cite('Priority ' + str(i), ['J055', 'J123', 'J127', 'J132', 'J136',
                                           'N104', 'F07', 'W17'], fields)
            lines.append(f'{i}. {name} ({self.scores[name]})\n{reason}')
        self.ranked = [n for n, _, _ in choices]
        self.priority_text = '\n\n'.join(lines)
        return self.priority_text

    def score_list(self):
        return '\n'.join(f'{name}: {self.scores[name]} / 100' for name in ('Overall Health Score', *DRIVERS))

    def card(self, name, ids, fields, findings, why, steps, review):
        check(name in DRIVERS and name not in self.cards, 'Unknown or duplicate Driver')
        v4_output.check_steps(steps)
        index = DRIVERS.index(name)
        key = f'D{index + 1:02}'
        check([k for k in ids if k.startswith('D')] == [key] and fields,
              'Driver direction and evidence required')
        direction = self.book[key]
        check(all(self.book[k]['driver'] == direction['driver'] for k in ids if k.startswith('A')),
              'Example is for another Driver')
        relevant = sorted(set(direction['habits']).intersection(fields))
        check(not direction['habits'] or relevant, 'No linked habit for this Driver')
        self.habit_evidence[name] = relevant
        self.cite(name, ids, fields)
        for text in (findings, why, *steps, review):
            check_text(text)
            v4_output.check_safety(text)
        title = f'{name} | {self.scores[name]}'
        if name == 'Wise Budgeting':
            title += ' | separate planning score'
        numbered = '\n'.join(f'{n}. {x}' for n, x in enumerate(steps, 1))
        self.cards[name] = '\n\n'.join((title, 'What your answers suggest\n' + findings,
                            'Why this matters\n' + why, "Coach\u2019s recommendations\n" + numbered,
                            'How we review\n' + review))

        return self.cards[name]

    def plan(self, goal, regimen, tracker, blocks, coach):
        check(len(regimen) == len(self.regimen) and len(blocks) == len(self.review_days),
              'Incomplete plan')
        check(blocks[0][0] == 'Build the Base' and 'Practice and adjust' in blocks[0][1]
              and all(b[0].startswith('Continue and Review') for b in blocks[1:]),
              'Unexpected plan sequence')
        parts = ['40-DAY REVITALIZATION PLAN', 'Private coaching plan. Client access requires enrollment and approval.',
                 'END GOAL', goal, 'P.A.T.H.S | DAILY REGIMEN']
        parts.extend(name[0]+' | '+name+': '+entry for name, entry in zip(self.regimen, regimen))
        parts.append('Daily tracker: '+tracker)
        start = 1
        for index, (last, block) in enumerate(zip(self.review_days, blocks), 1):
            title, coaching, days = block
            check(len(days) == last-start+1 and coaching.strip(), 'Incomplete phase')
            parts.extend([f'DAYS {start}–{last} | {title}', coaching])
            for day, (driver, action) in enumerate(days, start):
                check(driver in DRIVERS and driver in self.citations, 'Missing day reference')
                self.citations[f'Day {day}'] = dict(self.citations[driver], driver=driver)
                check_text(action)
                label = ''
                if day == last:
                    label = (self.end.upper() if last == self.review_days[-1]
                             else self.milestone.upper()+' '+str(index)) + '. '
                parts.append(f'Day {day}: {label}{action}')
            start = last+1
        parts.extend(['COACH REVIEW', coach])
        plan = '\n\n'.join(parts)
        v4_output.check_safety(plan)
        self.action_plan = plan
        return self.action_plan

    def finish(self, body, plan, prompts):
        check(sha(canonical(self.answers)) == self.answer_sha256, 'Submission changed during generation')
        fields = [key for key in v4_output.SNAPSHOT_LABELS if self.answers.get(key) not in (None, [], [''])]
        if 'Whole Person snapshot' not in self.citations:
            self.cite('Whole Person snapshot', ['J005', 'J021', 'W02', 'R14'], fields)
        check(self.citations['Whole Person snapshot']['fields'] == fields, 'Snapshot fields changed')
        check(body.startswith('YOUR ROADMAP\n') and
              all(body.count(h+'\n') == 12 for h in ('What your answers suggest', 'Why this matters',
                                                      'Coach\u2019s recommendations', 'How we review')),
              'Incomplete report')
        check(all(name in self.citations for name in DRIVERS) and
              all(f'Day {i}' in self.citations for i in range(1,41)), 'Missing section evidence')
        check(plan == self.action_plan and self.score_list() in body
              and '\n\n'.join(self.cards[name] for name in DRIVERS) in body
              and all(body.count(text) == 1 for text in self.cards.values()), 'Content changed')
        check(100 <= len(body) <= 60000 and 100 <= len(plan) <= 60000
              and [int(x) for x in re.findall(r'^Day (\d+):', plan, re.M)] == list(range(1, 41)),
              'Invalid queue document')
        headings = re.findall(r'^(?:YOUR PRIMARY HEALTH DRIVERS|PRIORITY DRIVERS)$', body, re.M)
        ranks = re.findall(r'^[1-4]\. (' + '|'.join(map(re.escape, DRIVERS)) + r') \(', body, re.M)
        if self.stage is not None:
            check(self.ranked and ranks == self.ranked and headings == ['YOUR PRIMARY HEALTH DRIVERS']
                  and body.count(self.stage_text + '\n\n' + self.priority_text) == 1
                  and body.index(self.stage_text) < body.index(self.cards[DRIVERS[0]]),
                  'Missing or misplaced stage and priorities')
        else:
            check(not headings and not ranks and not self.ranked, 'Cannot rank without a stage')
        # Basecamp Part 2, December 18. Pin the approved question text and endpoint order.
        check(sha(canonical(prompts)) == '629a7bc61884f63506592350e7c5607e0471106c9b794ae6d28f5317acd59981',
              'Check the question edition')
        check(len(prompts) == 2 and all(q.startswith(f'{n}. ') and body.count(q) == 1
                                      for n,q in zip([92,123],prompts)), 'Missing edition wording')
        # Validate the authored report before inserting verbatim private answers.
        check_text(body.replace('What your answers suggest\n', ''))
        check_text(plan)
        body, sources = v4_sources.generate(body, self.cards, self.answers, self.citations)
        doc = dict(body=body, plan=plan, scores=self.scores, stage=self.stage or '', q92='', q123='')
        output = v4_output.output_checks(doc)
        check(output['driver_source_sha256'] == {k: v['sha256'] for k, v in sources.items()} and
              output['snapshot_sha256'] == sha(v4_output.snapshot(self.answers).encode()),
              'Source readback differs from submission')
        checks = {}
        if self.learning:
            from roadmap_learning import audit
            for key, entry in self.learning.items():
                self.rule(key)
                checks[key] = audit(entry['rule'],body,plan)
                check(not checks[key], 'Founder learning check failed ' + key)
            self.cite('Founder edit checks', sorted(self.learning))
        item_hashes = {k:sha(canonical(v)) for k,v in self.book.items()}
        return doc, dict(member_release='held', inputs=[s[0] for s in SOURCE_FILES],
                         learning_manifest_sha256=self.manifest_hash, learning_checks=checks,
                         submission_sha256=self.submission_sha256, driver_sources=sources,
                         form_sha256=v4_sources.FORM, source_map_sha256=v4_sources.MAP,
                         source_policy_sha256=sha(Path(v4_sources.__file__).read_bytes()),
                         generator_sha256=sha(Path(__file__).read_bytes()),
                         output_checks=output, output_policy_sha256=sha(Path(v4_output.__file__).read_bytes()),
                         verified=len(self.book), corpus_sha256=sha(canonical(item_hashes)),
                         entries=item_hashes, habit_evidence=self.habit_evidence,
                         referenced=sorted(self.used), sections=self.citations,
                         body_sha256=sha(body.encode()), plan_sha256=sha(plan.encode()),
                         document_sha256=sha(canonical(doc)), stage=self.stage, priorities=self.ranked or None,
                         stage_source_sha256=getattr(self, 'stage_source', None))
