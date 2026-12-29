"""Verify a synthetic held.json against submitted.json without loading the generator."""

import hashlib
import json
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / 'supabase/environment-migrations/member-profile/20261214201050_member_health_questions.sql'
FORM = ROOT / 'member/intake/health-questions.js'
WHOLE = 'Whole Person snapshot'
RELATED = 'Related answers used in this review'
NOTES = 'FOUNDER-ONLY REVIEW NOTES'

# Independent copy of the Founder display captions, in the expected reading order.
CAPTIONS = {
    'primary_goals': 'Primary goals',
    'ninety_day_goal': '90-day goal in your words',
    'primary_goals_other': 'Other goals in your words',
    'most_concerning_symptoms': 'Main concerns in your words',
    'overall_quality_of_life': 'Overall quality of life out of 10',
    'qol_energy': 'Energy out of 10',
    'qol_sleep': 'Sleep out of 10',
    'qol_digestion': 'Digestion out of 10',
    'qol_physical_comfort': 'Physical comfort out of 10',
    'qol_strength_mobility': 'Strength and mobility out of 10',
    'qol_mental_clarity': 'Mental clarity out of 10',
    'qol_emotional_well_being': 'Emotional well-being out of 10',
    'qol_ability_to_handle_stress': 'Handling stress out of 10',
    'qol_ability_to_work_parent_study': 'Work, parenting or study out of 10',
    'qol_ability_to_enjoy_life': 'Ability to enjoy life out of 10',
    'health_interference': 'Effect on daily life',
    'diagnosed_conditions': 'Diagnosed conditions reported',
    'diagnosed_conditions_details': 'Condition details',
    'prescription_medications': 'Prescription medications reported',
    'prescription_medications_details': 'Medication details',
    'regular_supplements': 'Regular supplements reported',
    'regular_supplements_details': 'Supplement details',
    'surgeries_injuries': 'Surgeries or injuries reported',
    'surgeries_injuries_details': 'Surgery or injury details',
    'self_perceived_spectrum': 'Self-rated Health Spectrum stage',
    'urgent_safety_flag': 'Urgent concern reported on the questionnaire',
}


def check(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    result = dict(pairs)
    check(len(result) == len(pairs), 'Duplicate JSON key')
    return result


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def catalog():
    # Read the ordered SQL manifest before PostgreSQL converts it to jsonb.
    rules = json.loads(SQL.read_text().split('$catalog$')[1], object_pairs_hook=unique)
    details = rules.pop('_symptomDetails')
    src = FORM.read_text()
    form = json.loads(re.sub(r'^(sections|fields|details|spectrum):', r'"\1":',
                             src[src.index('{'):src.rindex('}') + 1], flags=re.M))
    aliases = {'Electrobiology Rhythms': 'Electrobiology Regulation',
               'Hormone Balancing': 'Hormonal Balancing'}
    drivers = [aliases.get(title, title) for title in form['sections'][2:14]]
    check(len(set(drivers)) == 12, 'Driver titles changed')
    check({k for k, v in rules.items() if v['section'] == 1} == CAPTIONS.keys(), 'Snapshot keys changed')
    fields = {}
    for key, spec in rules.items():
        prompt = form['fields'][key]
        check(prompt['section'] == spec['section'], 'Catalog section mismatch')
        label = prompt['label'].removeprefix('Optional: ')
        if spec.get('symptom') and prompt.get('topic'):
            label = prompt['topic'] + ' · ' + label
        if spec['kind'] == 'range':
            label += ' (1 to 10)'
        if key == 'self_harm_safety_flag':
            label = 'Current safety and thoughts of self-harm'
        fields[key] = spec, CAPTIONS.get(key, label)
        if not spec.get('symptom'):
            continue
        # SQL creates three fields for every selected symptom, including Other.
        for choice in spec['options']:
            if choice in ('', 'None of these', 'Prefer not to answer'):
                continue
            slug = re.sub('[^a-z0-9]+', '_', choice.lower()).strip('_')
            for suffix, rule in details.items():
                name = key.removesuffix('_symptoms') + '_' + slug + '_' + suffix
                detail = dict(rule, section=spec['section'], when={'key': key, 'values': [choice]})
                fields[name] = detail, choice + ' · ' + form['details'][suffix]['label']
    check(len(fields) == 738, 'Check the expanded Adult catalog')
    return drivers, fields


def groups_for(answers, fields):
    check(isinstance(answers, dict) and answers.keys() <= fields.keys(), 'Unknown submitted field')
    groups = [[] for _ in range(15)]
    for key, (spec, _) in fields.items():
        when = spec.get('when')
        active = not when or set(answers.get(when['key'], [])).intersection(when['values'])
        check(bool(active) == (key in answers), 'Missing or inactive fixture field ' + key)
        if not active:
            continue
        values = answers[key]
        check(isinstance(values, list) and 0 < len(values) <= spec.get('max', 100)
              and all(isinstance(v, str) and v.strip() and len(v) <= 3000 for v in values)
              and len(set(values)) == len(values), 'Invalid fixture values for ' + key)
        if len(values) > 1:
            check(spec['kind'] == 'checkbox' and not {'None of these', 'Prefer not to answer'}.intersection(values),
                  'Invalid multiple selections for ' + key)
        if spec['kind'] == 'range':
            check(re.fullmatch('[1-9]|10', values[0]), 'Invalid rating for ' + key)
        elif 'options' in spec:
            check(set(values) <= set(spec['options']) or
                  (spec.get('optional') and values == ['Prefer not to answer']), 'Invalid option for ' + key)
        groups[spec['section']].append(key)
    return groups


def check_row(line, caption, values, separator, group):
    # Multiline values are JSON strings on the card. Decode one
    # token at a time so embedded punctuation cannot change the answer count.
    error = 'Submitted row differs in ' + group
    prefix = caption + ' · '
    check(line.startswith(prefix), error)
    rest = line[len(prefix):]
    for index, expected in enumerate(values):
        if index:
            check(rest.startswith(separator), error)
            rest = rest[len(separator):]
        if rest.startswith('"'):
            actual, length = json.JSONDecoder().raw_decode(rest)
            check(actual == expected, error)
        else:
            check(rest.startswith(expected), error)
            length = len(expected)
        rest = rest[length:]
    check(not rest, error)


def check_grouped(rows, keys, fields, answers, name):
    """Decode a long report by SQL parent and selected symptom, without using registry IDs."""
    children = {}
    for k in keys:
        when = fields[k][0].get('when')
        if when and fields[when['key']][0].get('symptom') and k.endswith(('_frequency','_disruption','_duration')):
            children.setdefault(when['key'], {}).setdefault(when['values'][0], []).append(k)
    seen = set()
    for k in keys:
        if k in seen:
            continue
        if k not in children:
            check_row(rows.pop(0), fields[k][1], answers[k], ' • ', name)
        else:
            check(rows.pop(0) == fields[k][1] + ' · Frequency / disruption / duration', 'Wrong detail header')
            for symptom in answers[k]:
                triple = children[k][symptom]
                check([f.rsplit('_',1)[1] for f in triple] == ['frequency','disruption','duration'],
                      'Wrong symptom details')
                check_row(rows.pop(0), symptom, [answers[f][0] for f in triple], ' / ', name)
                seen.update(triple)
        seen.add(k)
    check(not rows and seen == set(keys), 'Unmatched grouped answers')


def verify(held, answers):
    drivers, fields = catalog()
    groups = groups_for(answers, fields)
    body = held['body']
    check(body.count(NOTES) == 1, 'Expected one Founder notes section')
    cards, _, notes = body.partition(NOTES)
    blocks = notes.split('\nSource answers | ')[1:]
    check([block.partition('\n')[0] for block in blocks] == [WHOLE, *drivers]
          and body.count('Source answers | ') == 13, 'Expected Whole Person first, then all Drivers')
    private = [block.partition('\n')[2].rstrip('\n') for block in blocks]
    snapshot = private[0].split('\n')
    whole = [k for k in CAPTIONS if k in answers]
    check(len(snapshot) == len(whole), 'Snapshot row count differs')
    for line, key in zip(snapshot, whole):
        check_row(line, CAPTIONS[key], answers[key], ', ', WHOLE)

    headers = list(re.finditer(r'^(' + '|'.join(map(re.escape, drivers)) +
                               r') \| [0-9]{1,3}(?: \| separate planning score)?$', cards, re.M))
    check([h[1] for h in headers] == drivers and body.splitlines().count('Your answers') == 12,
          'Expected all twelve cards in order')
    counts = {}
    for i, (name, header) in enumerate(zip(drivers, headers)):
        keys = groups[i + 2]
        related = ['qol_energy'] if name == 'Hormonal Balancing' else []
        check(keys, 'Missing prompts in ' + name)
        rows = private[i + 1].split('\n')
        if related:
            check(rows[-2] == RELATED, 'Related marker missing')
            check_row(rows[-1], CAPTIONS['qol_energy'], answers['qol_energy'], ' • ', name)
            rows = rows[:-2]
        if any(line.endswith(' · Frequency / disruption / duration') for line in rows):
            check_grouped(rows, keys, fields, answers, name)
        else:
            check(len(rows) == len(keys), 'Unexpected row count in ' + name)
            for row, key in zip(rows, keys):
                check_row(row, fields[key][1], answers[key], ' • ', name)
        end = headers[i + 1].start() if i < 11 else len(cards)
        card = cards[header.end():end]
        _, marker, inline = card.partition('\nYour answers\n')
        notice, _, inline = inline.partition('\n')
        check(marker and notice.startswith('Founder review only'), 'Missing staff notice in ' + name)
        check(inline.rstrip('\n') == private[i + 1], 'Inline mismatch in ' + name)
        counts[name] = dict(fields=len(keys), values=sum(len(answers[k]) for k in keys),
                            related_fields=len(related), related_values=len(related), sha256=digest(private[i + 1]))
    return dict(whole_person_first=True, snapshot_fields=len(whole),
                snapshot_values=sum(len(answers[k]) for k in whole),
                snapshot_sha256=digest('Source answers | ' + blocks[0].rstrip('\n')),
                drivers=counts, inline_matches=len(counts), private_matches=len(private),
                fields=sum(c['fields'] for c in counts.values()), values=sum(c['values'] for c in counts.values()),
                related_fields=sum(c['related_fields'] for c in counts.values()),
                related_values=sum(c['related_values'] for c in counts.values()),
                source_sha256=digest(notes[notes.index('Source answers | '):]))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Usage: python3 -B tests/verify_v4_driver_sources.py FIXTURE_DIRECTORY')
    try:
        folder = Path(sys.argv[1])
        report = verify(*(json.loads((folder / filename).read_text(), object_pairs_hook=unique)
                          for filename in ('held.json', 'submitted.json')))
    except (OSError, ValueError, IndexError, KeyError, TypeError, AttributeError) as exc:
        sys.exit(str(exc) if type(exc) is ValueError else 'Invalid synthetic fixture or catalog')
    print(json.dumps(report, ensure_ascii=False))
