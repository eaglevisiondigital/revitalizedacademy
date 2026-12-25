"""Derive private V4 evidence from one complete submitted questionnaire."""
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re

from v4_output import (DRIVERS, NOTES, SOURCE, INLINE, RELATED, SNAPSHOT_LABELS,
                       answer_text, require, snapshot)

ROOT = Path(__file__).resolve().parents[2]
FORM = '5a2c1b104f67aba940314e977779bd43cd9aabd5f5ae9c508825721cbc74ab02'
MAP = '2f67c193c2e69b54d61a44599bf9308ca27d317f2bdb748adbeaedfdabe92ced'
ALIASES = {'Electrobiology Rhythms': 'Electrobiology Regulation',
           'Hormone Balancing': 'Hormonal Balancing'}


def pinned(path, digest):
    data = (ROOT / path).read_bytes()
    require(hashlib.sha256(data).hexdigest() == digest, 'Review questionnaire edition: ' + path)
    return data.decode()


def catalog():
    """Expand the same follow-ups as the intake. Keep the registry's display order."""
    registry = json.loads(pinned('config/roadmap-b4/source-map.json', MAP))['fields']
    js = pinned('member/intake/health-questions.js', FORM)
    sections = json.loads(re.search(r'^sections:(\[.*\]),?$', js, re.M)[1])
    require(tuple(ALIASES.get(n, n) for n in sections[2:14]) == DRIVERS, 'Driver labels changed')
    specs = {k: json.loads(v) for k, v in re.findall(r'^  "([^"]+)":(\{.*\}),?$', js, re.M)}
    details = {k: specs.pop(k) for k in ('frequency', 'disruption', 'duration')}
    for key, spec in list(specs.items()):
        if not spec.get('symptom'):
            continue
        for choice in spec['options']:
            if choice in ('', 'None of these', 'Prefer not to answer'):
                continue
            slug = re.sub('[^a-z0-9]+', '_', choice.lower()).strip('_')
            for part, detail in details.items():
                field = key.removesuffix('_symptoms') + '_' + slug + '_' + part
                require(field not in specs, 'Duplicate symptom detail')
                specs[field] = dict(detail, section=spec['section'], topic=spec.get('topic'),
                                    detail=part,
                                    label=choice + ' · ' + detail['label'],
                                    when={'key': key, 'values': [choice]})
    require({k for k, s in specs.items() if s['section'] == 1} == SNAPSHOT_LABELS.keys(),
            'Whole Person mapping changed')
    require(specs.keys() <= registry.keys() and
            all(k in specs or r['section'] == sections[0] for k, r in registry.items()),
            'Unmapped questionnaire item')
    for k, s in specs.items():
        ref = registry[k]
        require(ref['section'] == sections[s['section']] and ref['kind'] == s['kind'] and
                (s['section'] == 0 or ref['options'] == s.get('options', [])),
                'Form and source map disagree: ' + k)
    return {k: specs[k] for k in registry if k in specs}


def active(spec, answers):
    condition = spec.get('when')
    return not condition or bool(set(condition['values']).intersection(answers.get(condition['key'], [])))


def display_values(submitted):
    """Earlier assessment snapshots can contain integer choices, including zero."""
    require(isinstance(submitted, dict), 'Expected submitted questionnaire answers')
    for k, values in submitted.items():
        require(isinstance(values, list), 'Expected an answer list: ' + k)
        submitted[k] = [str(v) if type(v) is int else v for v in values]
    return submitted


def validate(specs, answers):
    """Use the complete active answer object. Never infer values from the prose."""
    require(isinstance(answers, dict) and answers.keys() <= specs.keys(), 'Unknown questionnaire field')
    for k, s in specs.items():
        if not active(s, answers):
            require(k not in answers, 'Inactive questionnaire field: ' + k)
            continue
        if k not in answers and s['section'] in (0, 14):
            continue
        values = answers.get(k)
        require(isinstance(values, (list, tuple)) and 0 < len(values) <= s.get('max', 100)
                and all(isinstance(v, str) and v.strip() and len(v) <= 3000 for v in values)
                and len(set(values)) == len(values), 'Missing or malformed response: ' + k)
        require(len(values) == 1 or (s['kind'] == 'checkbox' and
                not {'None of these', 'Prefer not to answer'}.intersection(values)),
                'Conflicting response: ' + k)
        if s.get('optional') and list(values) == ['Prefer not to answer']:
            continue
        if s['kind'] == 'range':
            require(re.fullmatch('[1-9]|10', values[0]), 'Invalid rating: ' + k)
        elif s['kind'] != 'textarea':
            require(set(values) <= set(s['options']), 'Unexpected choice: ' + k)


def caption(k, s):
    if k in SNAPSHOT_LABELS:
        return SNAPSHOT_LABELS[k]
    title = s['label'].removeprefix('Optional: ')
    if k.endswith('_symptoms') and s.get('topic'):
        title = s['topic'] + ' · ' + title
    if k == 'self_harm_safety_flag':
        return 'Current safety and thoughts of self-harm'
    return title + (' (1 to 10)' if s['kind'] == 'range' else '')


def fits_queue(text):
    # Match both the private queue limit and the browser's UTF-16 maxlength.
    return len(text.encode('utf-16-le')) <= 120000


def compact_rows(own, specs, titles, rows, answers):
    """Group only complete symptom triples. Retain choice order and all values."""
    parts = defaultdict(lambda: defaultdict(dict))
    for k in own:
        if 'detail' in specs[k]:
            when = specs[k]['when']
            parts[when['key']][when['values'][0]][specs[k]['detail']] = k
    lines, included = [], []
    for k in own:
        if 'detail' in specs[k]:
            continue
        included.append(k)
        if k not in parts:
            lines.append(rows[k])
            continue
        lines.append(titles[k] + ' · Frequency / disruption / duration')
        for choice in answers[k]:
            fields = [parts[k][choice][part] for part in ('frequency', 'disruption', 'duration')]
            included.extend(fields)
            lines.append(choice + ' · ' + ' / '.join(answer_text(answers[f], '') for f in fields))
    require(Counter(included) == Counter(own), 'Incomplete symptom details')
    return lines


def generate(body, cards, answers, citations):
    specs = catalog()
    validate(specs, answers)
    require(body.count(NOTES) == 1 and SOURCE not in body and not re.search(r'(?im)^\s*Your answers(?:\s*$|:)', body),
            'Supply clean coaching copy without hand-written source blocks')
    coaching, _, notes = body.partition(NOTES)
    clean = '\n\n'.join(cards[name] for name in DRIVERS)
    require(coaching.rstrip().endswith(clean), 'Expected complete Driver cards before Founder notes')
    for compact in (False, True):
        result, evidence = assemble(coaching.rstrip().removesuffix(clean), notes, specs, cards,
                                    answers, citations, compact)
        if fits_queue(result):
            return result, evidence
    raise ValueError('Complete sources exceed the queue limit. Do not truncate.')


def assemble(opening, notes, specs, cards, answers, citations, compact):
    groups = [snapshot(answers)]
    rendered = []
    evidence = {}
    for section, name in enumerate(DRIVERS, 2):
        own = [k for k, s in specs.items() if k in answers and s['section'] == section]
        cited = citations[name]['fields']
        require(own and len(cited) == len(set(cited)) and
                all(k in answers and 1 <= specs[k]['section'] <= 13 for k in cited),
                'Missing or invalid Driver evidence: ' + name)
        extra = [k for k in cited if k not in own]
        titles = {k: caption(k, specs[k]) for k in own + extra}
        repeated = Counter(titles.values())
        for k, label in titles.items():
            if repeated[label] > 1:
                parent = DRIVERS[specs[k]['section'] - 2]
                titles[k] = (specs[k].get('topic') or parent) + ' · ' + label
        require(len(set(titles.values())) == len(titles), 'Ambiguous source prompt: ' + name)
        rows = {k: title + ' · ' + answer_text(answers[k], ' • ') for k, title in titles.items()}
        lines = (compact_rows(own, specs, titles, rows, answers) if compact else
                 [rows[k] for k in own])
        if extra:
            lines += [RELATED] + [rows[k] for k in extra]
        block = '\n'.join(lines)
        groups.append(SOURCE + name + '\n' + block)
        rendered.append(cards[name] + INLINE + block)
        evidence[name] = dict(fields=own, grouped_symptoms=compact, values=sum(len(answers[k]) for k in own),
                              related=extra, related_values=sum(len(answers[k]) for k in extra),
                              sha256=hashlib.sha256(block.encode()).hexdigest())
    report = opening + '\n\n'.join(rendered)
    return report + '\n\n' + NOTES + notes.rstrip() + '\n\n' + '\n\n'.join(groups), evidence
