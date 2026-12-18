"""Validate the November 3 rubric locators offline without printing private answers."""
import hashlib
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

CONFIG = Path(__file__).resolve().parents[2] / 'config'


def verify(path):
    recovery = json.loads((CONFIG / 'roadmap-v4-recovery.json').read_bytes())
    receipt = json.loads((CONFIG / 'roadmap-v4-proposal-evidence.json').read_bytes())
    expected = recovery['knowledge']['novemberResponses']['sha256']
    with path.open('rb') as stream:
        if hashlib.sha256(stream.read()).hexdigest() != expected:
            raise ValueError('Unexpected document digest')
        with ZipFile(stream) as source:
            root = ElementTree.fromstring(source.read('word/document.xml'))
    paragraphs = [''.join(t.text or '' for t in p.findall('.//{*}t')).strip()
                  for p in root.findall('.//{*}p')]
    lookup = {}
    section = None
    for index, text in enumerate(paragraphs):
        heading = re.fullmatch(r'Driver \d+: (.+)', text)
        if heading:
            section = heading[1]
        elif text.startswith('Across all 12 drivers'):
            break
        elif section and (question := re.match(r'^(\d+)\. ', text)):
            key = section, int(question[1])
            if key in lookup:
                raise ValueError('Ambiguous question')
            lookup[key] = paragraphs[index + 1]
    verified = set()
    for driver in receipt['drivers']:
        name, numbers = driver['november'].split(' Q')
        for item in numbers.split(','):
            span = list(map(int, item.removeprefix('Q').split('–')))
            for number in range(span[0], span[-1] + 1):
                key = name, number
                if not re.match(r'^Response:\s*\S', lookup[key]):
                    raise ValueError('Missing response')
                verified.add(key)
    if len(receipt['drivers']) != 12 or len(verified) != 40:
        raise ValueError('Unexpected reference coverage')
    return {'drivers': len(receipt['drivers']), 'locatedResponses': len(verified),
            'sourceSha256': expected, 'adoptionVerified': False}


if __name__ == '__main__':
    try:
        print(json.dumps(verify(Path(sys.argv[1]))))
    except Exception:
        sys.exit('November 3 source verification failed.')
