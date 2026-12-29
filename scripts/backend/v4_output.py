"""Shared V4 output checks. No database, web route, enrollment or release authority."""
import hashlib
import json
import re
import unicodedata

DRIVERS = (
    'Cellular Hydration', 'Systemic Detoxification', 'Electrobiology Regulation',
    'The Living Diet', 'Functional Training', 'Holistic Recovery', 'G.I. Renovation',
    'Hormonal Balancing', 'Neural Repatterning', 'Momentum Regimens',
    'Mentality Realignment', 'Wise Budgeting'
)
NOTES = 'FOUNDER-ONLY REVIEW NOTES'
SOURCE = 'Source answers | '
SNAPSHOT = SOURCE + 'Whole Person snapshot'
STEPS = 'Coach’s recommendations'
INLINE = '\n\nYour answers\nFounder review only · Submitted questionnaire\n'
RELATED = 'Related answers used in this review'
# Match the intake keys. Missing optional responses are never inferred.
SNAPSHOT_LABELS = {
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


def require(ok, message):
    if not ok:
        raise ValueError(message)


def plain_text(text):
    return ''.join(c for c in unicodedata.normalize('NFKC', text) if unicodedata.category(c) != 'Cf')


def normalized(text):
    return ' '.join(plain_text(text).casefold().split())


def answer_text(values, separator):
    """One reversible line even if the submitted text contains a report delimiter."""
    def quote(value):
        if (value.strip() != value or value.splitlines() != [value] or value.startswith('"')
                or re.search(r'<[/!a-zA-Z]', value)
                or any(x in value for x in ('\r', '\n', ' · ', ' • ', '|', NOTES, STEPS))):
            value = json.dumps(value, ensure_ascii=True)
            for char in ('|', '<', '>'):
                value = value.replace(char, r'\u%04x' % ord(char))
            value = value.replace(NOTES, r'\u0046' + NOTES[1:])
        return value
    return separator.join(quote(v) for v in values)


def snapshot(answers):
    """Keep goal wording verbatim. Quote multiline answers as one escaped source line."""
    lines = [SNAPSHOT]
    for k, label in SNAPSHOT_LABELS.items():
        values = answers.get(k)
        if values in (None, [], ['']) and k not in ('primary_goals', 'ninety_day_goal'):
            continue
        require(isinstance(values, (tuple, list)) and values and
                all(isinstance(x, str) and normalized(x) for x in values),
                'Missing or malformed Whole Person answer: ' + k)
        text = answer_text(values, ', ')
        lines.append(label + ' · ' + text)
    return '\n'.join(lines)


def include_snapshot(body, answers):
    """Insert the verified entry before any Driver source. Reject a stale supplied block."""
    expected = snapshot(answers)
    require(body.count(NOTES) == 1, 'One private notes section is required')
    coaching, _, notes = body.partition(NOTES)
    require(SOURCE not in coaching, 'Source answers outside private notes')
    if SNAPSHOT not in notes:
        intro, marker, rest = notes.partition(SOURCE)
        notes = intro.rstrip() + '\n\n' + expected + ('\n\n' + marker + rest if marker else '')
    require(snapshot_block(notes) == expected, 'Whole Person snapshot differs from input')
    return coaching + NOTES + notes


def snapshot_block(notes):
    require(notes.count(SNAPSHOT) == 1 and notes.find(SOURCE) == notes.find(SNAPSHOT)
            and '\n' + SNAPSHOT + '\n' in notes, 'Whole Person must be the first source')
    block = SNAPSHOT + notes.partition(SNAPSHOT)[2].partition('\n' + SOURCE)[0].rstrip('\n')
    labels = []
    for line in block.split('\n')[1:]:
        label, sep, value = line.partition(' · ')
        require(sep and normalized(value) and label in SNAPSHOT_LABELS.values() and label not in labels,
                'Invalid Whole Person source entry')
        labels.append(label)
    require(labels[:2] == ['Primary goals', '90-day goal in your words'], 'Whole Person goals missing')
    return block


# Justyn's coaching rule applies only to authored text. Return a draft for
# revision and keep any safety limits intact.
_REFERRAL = re.compile(
    r'\b(?:doctors?|docs?|physicians?|clinicians?|gps?|nurses?|specialists?|pharmacists?|practitioners?|'
    r'health(?: ?care)? (?:providers?|professionals?|practitioners?|teams?)|'
    r'(?:care|medical) (?:providers?|professionals?|practitioners?|teams?)|'
    r'(?:medical|clinical) (?:appointments?|assessments?|evaluations?|check ?ups?|'
    r'consultations?|visits?|clearance|review|attention|care|advice|help|guidance|'
    r'work ?ups?|tests?|follow up|conversation|screening|sign off|approval|input)|primary care|check ?up|'
    r'(?:your|a) provider|(?:annual|routine) physical|(?:routine|baseline) labs?|blood (?:work|tests?|panels?)|lab (?:tests?|work))\b')
_DIRECTIVE = re.compile(
    r'\b(?:consult(?:ing)?|see|visit|speak(?:ing)?|talk(?:ing)?|check(?:ing)?|'
    r'call|contact|reach out|seek(?:ing)?|ask(?:ing)?|discuss(?:ing)?|review(?:ing)?(?= .{0,100}\bwith\b)|'
    r'follow up|connect|meet|schedule|scheduling|book(?:ing)?|arrang(?:e|ing)|'
    r'make|set up|request|obtain|get(?:ting)?|take|bring|share|show|send|'
    r'mention|describe|report(?= .{0,100}\bto\b)|tell|needs?|requires?|recommend(?:ed)?|deserves?|'
    r'clear(?:ed)?|run .{1,60} by|have .{1,60} (?:review|check|look at)|follow through with|'
    r'loop in|referral|refer(?:red)? to|touch base|go to|start with|plan (?:a|your|an))\b')
_BOOKING = re.compile(
    r'\b(?:schedule|scheduling|book(?:ing)?|arrang(?:e|ing)|make|set up) '
    r'(?:(?:a|an|your|the|routine|regular|medical|clinical|doctor s|follow up) )*'
    r'(?:appointment|medical (?:assessment|evaluation|consultation|review|visit)|check ?up)\b')
_BLANKET = re.compile(
    r'\b(?:everyone|routinely|routine (?:medical|check ?up|appointment|visit|physical|labs?)|'
    r'as a precaution|just in case|for good measure|'
    r'before (?:you )?(?:making |starting )?(?:any|every) (?:changes?|new habits?|routine))\b')
_RISK = re.compile(
    r'\b(?:chest (?:pain|pressure|tightness)|(?:shortness|loss) of breath|'
    r'(?:difficulty|trouble) breathing|breathing (?:difficulty|trouble)|breathless(?:ness)?|'
    r'(?:cannot|can t|unable to|struggling to) breathe|loss of consciousness|'
    r'short of breath|winded|faint(?:ing|ness)?|passed out|dizz(?:y|iness)|'
    r'(?:symptoms?|pain|bleeding|swelling|fever|fatigue) (?:persist\w*|worsen\w*|return\w*|change\w*)|'
    r'(?:sudden|severe|new|persistent|worsening|unexplained|recurring|changing|heavy) '
    r'(?:neurological |allergic )?(?:symptoms?|pain|bleeding|swelling|fever|fatigue|headache|weakness|reaction)|'
    r'(?:medication|drug) interactions?|(?:prescribed|existing) (?:fluid|activity) (?:limits?|restrictions?)|'
    r'(?:symptoms?|pain|bleeding|swelling|fever|fatigue) (?:get(?:s)? worse|continue\w*|do(?:es)? not improve)|'
    r'(?:slurred speech|one sided weakness|face drooping|signs of (?:a )?stroke)|'
    r'(?:medication|medicine)s? (?:exactly )?as prescribed)\b')


def check_medical_push(text):
    """Require a specific safety reason in the direction itself.

    This is a wording check. It does not diagnose, remove text or certify that
    the source supports a referral. A reviewer handles unrecognized wording.
    """
    for sentence in re.split(r'[.!?;]+|\n{2,}', text):
        words = re.sub(r'[^\w]+', ' ', normalized(sentence))
        booking = _BOOKING.search(words)
        if booking and re.search(r'\b(?:coach|coaching)\b', words) and not _REFERRAL.search(words):
            continue
        if not booking and not (_REFERRAL.search(words) and _DIRECTIVE.search(words)):
            continue
        require(_RISK.search(words) and not _BLANKET.search(words),
                'Routine medical push. Name the specific safety concern or revise the coaching step.')


def check_retired_framework(text):
    # Check authored copy, including edits and saved drafts. Individual topics
    # and ordinary uses of "paths" are still valid. Source answers stay verbatim.
    plain = plain_text(text)
    folded = plain.casefold()
    acronym = (re.search(r'\bPATHS\b', plain) or
               re.search(r'\b(?!paths\b)p[\W_]*a[\W_]*t[\W_]*h[\W_]*s\b', folded) or
               re.search(r'\bpaths[\s_-]+(?:steps?|framework|daily regimen|regimen|checklist|plan)\b', folded))
    error = 'Remove the retired framework from the coaching text'
    require(not acronym, error)
    labels = (r'prayers?', r'affirmations?', 'training', r'healthy[\s_-]*foods?', r'supplements?', 'sleep')
    # A single old "initial | label: action" row can survive a partial edit.
    for label in labels:
        require(not re.search(r'\b' + label[0] + r'\s*\|\s*' + label + r'\s*:', folded), error)
    # Never combine unrelated topics from different Drivers or different days.
    for section in re.split(r'(?m)^(?:.+ \| \d{1,3}(?: \| separate planning score)?$|day \d+:)', folded):
        require(not all(re.search(r'\b' + label + r'\b', section) for label in labels), error)


def check_safety(text):
    check_retired_framework(text)
    # Refuse pointers even if the referenced section happens to exist today.
    # A reviewer can edit or remove that section independently.
    words = re.sub(r'[^\w]+', ' ', normalized(text))
    subject = r'\b(?:emergency|emergencies|urgent|safety|first aid|red flags?)\b'
    pointer = r'\b(?:above|below|overview|introduction|opening|earlier section|elsewhere)\b'
    referenced = r'\b(?:instructions?|directions?|guidance|warnings?|precautions?)\b'
    reference = (subject + r' (?:care |medical |response )?'
                 r'(?:instructions?|directions?|guidance|protocols?|steps?|advice|precautions?)\b'
                 + '|' + subject + '.{0,90}' + pointer + '|' + pointer + '.{0,90}' + subject
                 + '|' + referenced + '.{0,40}' + pointer)
    require(not re.search(reference, words),
            'Put safety instructions here instead of referring elsewhere')
    check_medical_push(text)


def check_steps(steps):
    require(isinstance(steps, (list, tuple)) and 1 <= len(steps) <= 3,
            'Each Driver requires 1 to 3 next steps')
    seen = set()
    for step in steps:
        require(isinstance(step, str) and step.splitlines() == [step] and step == step.strip(),
                'Each next step must occupy a single line')
        text = normalized(step)
        require(text and text not in seen, 'Empty or duplicate step')
        seen.add(text)
        require(not re.search(r'(?:^|\s)(?:\(?\d{1,2}[.)]|[-*•])\s+|[<>]|'
                              r'\b(?:days?\s*\d+|(?:40|forty)[\s\u2010-\u2015-]*days?|'
                              r'build the base|continue and review|daily tracker|revitalization plan|'
                              r'founder.only review notes|source answers)\b', text),
                'A step contains another list, markup, a plan or a private section')
        check_safety(step)


def read_sources(body):
    """Read each card and its Overview copy back from the final queue text."""
    public, _, notes = body.partition(NOTES)
    require(body.count(NOTES) == 1 and SOURCE not in public and public.count(INLINE) == 12,
            'Require all twelve inline answer lists')
    first = snapshot_block(notes)
    groups = notes[notes.index(SNAPSHOT):].split('\n\n' + SOURCE)
    require(len(groups) == 13 and groups[0] == first and notes.count(SOURCE) == 13,
            'Require Whole Person first and twelve Driver sources')
    cards = list(re.finditer(r'(?m)^(' + '|'.join(map(re.escape, DRIVERS)) +
                             r') \| \d{1,3}(?: \| separate planning score)?$', public))
    require([m[1] for m in cards] == list(DRIVERS), 'Expected all Driver headings in order')
    authored = [public[:cards[0].start()]]
    hashes = {}
    for i, card in enumerate(cards):
        name = card[1]
        title, _, rows = groups[i+1].partition('\n')
        lines = rows.split('\n')
        require(title == name and rows and lines[0] != RELATED and lines[-1] != RELATED and
                lines.count(RELATED) <= 1 and all(line == RELATED or
                (line.partition(' · ')[0] and normalized(line.partition(' · ')[2])) for line in lines),
                'Invalid source rows: ' + name)
        end = cards[i+1].start() if i+1 < len(cards) else len(public)
        text, _, inline = public[card.start():end].partition(INLINE)
        require('\nHow we review\n' in text and inline == rows + '\n\n',
                'Driver and Overview answers differ: ' + name)
        hashes[name] = hashlib.sha256(rows.encode()).hexdigest()
        authored.append(text + '\n\n')
    return ''.join(authored), hashes


def coaching_text(body):
    """Legacy drafts have no inline responses. Only exclude matching private rows."""
    if INLINE in body:
        return read_sources(body)[0]
    return body.partition(NOTES)[0]


def lead_preview(document):
    """Private validation only. Project from the actual final text, including after edits.

    The result has no general-purpose text, plan, source, scores, version or history
    field. Never use the full held document as a lead response.
    """
    body = document['body']
    require(body.count(NOTES) == 1, 'Missing or repeated private notes')
    public, _, notes = body.partition(NOTES)
    require(SOURCE not in public, 'Source answers outside private notes')
    snapshot_block(notes)
    public = coaching_text(body)
    check_safety(public)
    check_safety(document['plan'])
    headings = list(re.finditer(r'(?m)^(' + '|'.join(map(re.escape, DRIVERS)) +
                                 r') \| (\d{1,3})(?: \| separate planning score)?$', public))
    require([h[1] for h in headings] == list(DRIVERS) and public.count(STEPS) == 12,
            'Expected one card for each of the twelve Drivers')
    # A copied daily instruction can lose its day label during editing.
    daily_actions = {normalized(line.split(':', 1)[1])
                     for line in document['plan'].splitlines() if re.match(r'^Day [0-9]+:', line)}
    require(re.findall(r'^Day ([0-9]+):', document['plan'], re.M) == [str(n) for n in range(1, 41)],
            'Expected the complete private plan')
    result = []
    for i, heading in enumerate(headings):
        name = heading[1]
        end = headings[i + 1].start() if i + 1 < len(headings) else len(public)
        card = public[heading.end():end]
        require(document['scores'][name] == int(heading[2]) and
                card.count('\n' + STEPS + '\n') == card.count('\nHow we review\n') == 1,
                'Malformed Driver card')
        choices, sep, review = card.partition('\n' + STEPS + '\n')[2].partition('\n\nHow we review\n')
        require(sep and review.strip(), 'Missing review paragraph')
        steps = []
        for j, line in enumerate(choices.split('\n'), 1):
            prefix = f'{j}. '
            require(line.startswith(prefix), 'Extra line or nonsequential step')
            steps.append(line[len(prefix):])
        check_steps(steps)
        require(not any(normalized(step) in daily_actions for step in steps),
                'A private daily instruction was copied into a lead step')
        result.append({'driver': name, 'steps': steps})
    return {'drivers': result}


def output_checks(document):
    lead = lead_preview(document)
    source = snapshot_block(document['body'].partition(NOTES)[2])
    encoded = json.dumps(lead, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    return {'driver_source_sha256': read_sources(document['body'])[1],
            'steps': [len(row['steps']) for row in lead['drivers']],
            'lead_preview_sha256': hashlib.sha256(encoded).hexdigest(),
            'snapshot_sha256': hashlib.sha256(source.encode()).hexdigest(),
            'snapshot_fields': len(source.splitlines()) - 1,
            'inline_safety_check': True, 'medical_push_check': True}
