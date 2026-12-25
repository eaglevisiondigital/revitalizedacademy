"""Private save processing. No app endpoint, client export, member writer or release action."""
import hashlib
import json
import os
import re
from pathlib import Path

# A non-simulated learning load must be bound to the approved private destination.
PAGE = os.environ.get('RVA_ROADMAP_KB_PAGE_ID', 'synthetic')
PAGE_DIGEST = '1871a76eba00c265e088f5da0d7212588251f04a98db1adee4fa5480935d97f1'
FOUNDERS = ('Justyn Oliver', 'Elle Sherwood')
HEX = re.compile('[0-9a-f]{64}')
HEDGE = re.compile(r"\b(consider(?:ing)?|may|might|perhaps|maybe|possibly|try to)\b", re.I)
WHY = re.compile(r'\b(because|so that|your goal|your goals)\b', re.I)
# Only approved, case-independent text can leave the private comparison.
# A new rule needs a reviewed catalog entry and a runnable application check.
CATALOG = {
    'direct': ('writing', 'Write coaching directions as direct actions. Remove tentative wording.'),
    'goal': ('methodology', 'Explain how each recommendation supports the stated goal.'),
    'phase': ('methodology', 'Explain the purpose of each phase before listing its daily actions.'),
    'review': ('methodology', 'Include a way to review progress for each Driver.'),
    'stage': ('methodology', 'Explain the health stage before ranking priorities.'),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def encode(x):
    return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(x):
    return hashlib.sha256(x if isinstance(x, bytes) else encode(x)).hexdigest()


def is_hash(x):
    return isinstance(x, str) and bool(HEX.fullmatch(x))


def v4_delta(triple):
    """Input rows come from the locked private event triple. Preserve PostgreSQL's exact bytes."""
    from v4_feedback import DRIVERS
    original, prior, saved = triple
    require(original['version'] == 1 and original['kind'] == 'original' and
            prior['version'] == saved['version'] - 1 and prior['sequence'] < saved['sequence'] and
            saved['kind'] in ('save', 'numeric_save') and saved['actor'] and saved['reason'],
            'Broken revision order')
    require(len({r['report_id'] for r in triple}) == 1 and all(r['proof'] is False for r in triple),
            'Different report or proof mode')
    def project(row):
        data = row['doc_bytes'].encode('utf8')
        require(digest(data) == row['sha256'], 'Document digest mismatch')
        doc = json.loads(data)
        require(set(doc) == {'scores','body','plan','stage','q92','q123'} and
                all(isinstance(doc[k],str) for k in doc if k!='scores') and
                set(doc['scores']) == {'Overall Health Score', *DRIVERS} and
                all(type(v) is int and 0 <= v <= 100 for v in doc['scores'].values()),
                'Unexpected V4 document')
        return {(k,):v for k,v in doc.items() if k!='scores'} | {
            ('scores', k):v for k,v in doc['scores'].items()}
    a, b, c = map(project, triple)
    require(prior['version'] != 1 or a == b, 'Original changed')
    def delta(row, before):
        changes = []
        for path in sorted(before):
            if before[path] == c[path]:
                continue
            score = path[0]=='scores'
            changes.append(dict(path=list(path), type='score' if score else 'text',
                before={'value':before[path]}, after={'value':c[path]},
                beforeSha256=digest(before[path]), afterSha256=digest(c[path]),
                effect='scoring' if score else None))
        return {'from':row['version'], 'to':saved['version'], 'checked':{'text':5, 'score':13},
                'changes':changes}
    return {'source':'saved-v4', 'report':str(saved['report_id']),
            'original':original['sha256'], 'prior':prior['sha256'], 'latest':saved['sha256'],
            'version':saved['version'], 'event':{k:saved[k] for k in
            ('actor','seat','sequence','kind','reason','created_at')},
            'originalToLatest':delta(original, a), 'adjacent':delta(prior, b)}


def v3_delta(result):
    """Use the protected comparator result for the complete prefix ending at each save."""
    versions = result['versions']
    require(result['source'] in ('authorized-gateway-export', 'synthetic') and
            result['private'] and len(versions)>1 and len(versions)==result['versionCount'] and
            [v['version'] for v in versions]==list(range(1,len(versions)+1)) and
            all(v['checkedDocumentBytes'] and v['id'] and v['author'] and v['createdAt']
                and is_hash(v['documentHash']) for v in versions), 'Unverified Gateway history')
    require(len(result['eachSave'])==len(versions)-1 and
            all(d['checked']=={'text':95,'score':13} and d['from']==versions[i] and
                d['to']==versions[i+1] for i,d in enumerate(result['eachSave'])) and
            result['originalToLatest']['from']==versions[0] and
            result['originalToLatest']['to']==versions[-1] and
            result['originalToLatest']['checked']=={'text':95,'score':13}, 'Incomplete comparison')
    return {'source':result['source'],'report':result['reportId'],'version':len(versions),
            'original':versions[0]['documentHash'],'prior':versions[-2]['documentHash'],
            'latest':versions[-1]['documentHash'],'event':versions[-1],
            'originalToLatest':result['originalToLatest'],'adjacent':result['eachSave'][-1],
            'warnings':result['warnings']}


def classify(delta):
    """Each change receives an explicit decision or stays open. Never copy case prose to the KB."""
    items=[]
    for change in delta['adjacent']['changes']:
        path=change['path']
        private=(change['type']=='score' or change['effect'] in ('scoring','priority','coaching')
                 or path[0] in ('q92','q123','stage') or 'priorities' in path)
        suggestions=[]
        if not private:
            a,b=change['before']['value'],change['after']['value']
            if HEDGE.search(a) and not HEDGE.search(b) and b.strip():
                suggestions.append('direct')
            if not WHY.search(a) and WHY.search(b):
                suggestions.append('goal')
            if 'phases' in path and path[-1]=='instruction' and not a.strip() and b.strip():
                suggestions.append('phase')
            if 'How we review' in b and 'How we review' not in a:
                suggestions.append('review')
            def ordered(s):
                return 0 <= s.find('HEALTH SPECTRUM STAGE') < s.find('YOUR PRIMARY HEALTH DRIVERS')
            if not ordered(a) and ordered(b):
                suggestions.append('stage')
        items.append({'change':digest(change),'path':path,'case_only':private,
                      'candidates':suggestions,'state':'case only' if private else 'review required'})
    return {'delta':digest(delta),'items':items}


def extract(delta, decisions):
    """Decisions come from a trusted review record. No role or login is inferred from the delta."""
    review=classify(delta)
    eligible={item['change'] for item in review['items'] if not item['case_only']}
    require(set(decisions)==eligible, 'Review every unclassified change')
    ids=set()
    for key,decision in decisions.items():
        require(decision['reviewer'] in FOUNDERS and is_hash(decision['decision_sha256'])
                and decision['delta']==digest(delta), 'Missing or stale Founder decision')
        rules=decision['rules']
        require(isinstance(rules,list) and set(rules)<=CATALOG.keys() and
                (decision['scope']=='case only' and not rules or
                 decision['scope']=='reusable' and rules), 'Unreviewed rule or scope')
        ids.update(rules)
    # Only opaque source hashes, version numbers and reviewed template IDs travel to Pages.
    proof={'source':delta['source'],'case_sha256':digest(delta['report']),
           'original_sha256':delta['original'],'prior_sha256':delta['prior'],
           'latest_sha256':delta['latest'],'original_version':1,'version':delta['version'],
           'comparison_sha256':digest(delta),'review_sha256':digest(decisions)}
    records=[]
    for name in sorted(ids):
        affected=sorted(k for k,v in decisions.items() if name in v['rules'])
        record=learning_record(name,proof,affected)
        records.append({'record':record,'sha256':digest(record)})
    return {'page_id':PAGE,'schema':'roadmap-learning-v1','source':proof,'records':records}


def learning_record(code, proof, changes):
    require(code in CATALOG and isinstance(changes,list) and changes and
            changes==sorted(set(changes)) and all(map(is_hash,changes)), 'Invalid learning record')
    category,instruction=CATALOG[code]
    return {'id':'L'+digest([proof,code,changes]),'scope':category,'instruction':instruction,
            'rule':code,'provenance':proof,'change_hashes':changes}


def validate_load(batch, *, simulation=False):
    require(simulation or hashlib.sha256(PAGE.encode()).hexdigest() == PAGE_DIGEST,
            'Verified private knowledge base required')
    proof=batch['source']
    hash_fields={'case_sha256','original_sha256','prior_sha256','latest_sha256',
                 'comparison_sha256','review_sha256'}
    require(set(batch)=={'page_id','schema','source','records'} and batch['page_id']==PAGE and
            batch['schema']=='roadmap-learning-v1' and
            set(proof)==hash_fields|{'source','original_version','version'} and
            all(is_hash(proof[k]) for k in hash_fields) and proof['original_version']==1 and
            type(proof['version']) is int and proof['version']>1 and
            proof['source'] in (('synthetic',) if simulation else ('authorized-gateway-export','saved-v4')),
            'Incorrect knowledge base or source')
    seen=set()
    for item in batch['records']:
        record=item['record']
        require(record==learning_record(record['rule'],proof,record['change_hashes']) and
                item=={'record':record,'sha256':digest(record)} and record['id'] not in seen,
                'Corrupt or duplicate learning record')
        seen.add(record['id'])


def verify_readback(batch, raw, location, *, simulation=False):
    """raw must be bytes downloaded independently from the referenced KB block."""
    validate_load(batch,simulation=simulation)
    require(location['page_id']==PAGE and location['sequence']>8 and
            re.fullmatch(r'[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}',location['block_id']) and
            raw==encode(batch),'KB readback differs')
    return {'page_id':PAGE,'sequence':location['sequence'],'block_id':location['block_id'],
            'sha256':digest(raw),'count':len(batch['records']),
            'source':batch['source'],'entries':[x['sha256'] for x in batch['records']]}


def update_manifest(base, previous, receipt):
    """Publish a new private version only after the full KB batch was read back."""
    source=receipt['source']
    require(receipt['page_id']==PAGE and is_hash(receipt['sha256']) and
            receipt['count']==len(receipt['entries']) and all(map(is_hash,receipt['entries'])),
            'Missing KB proof')
    if previous:
        require(previous['base']==base and previous['page_id']==PAGE,'Wrong baseline')
    loads=list(previous['loads']) if previous else []
    same=[r for r in loads if r['source']['case_sha256']==source['case_sha256']]
    if receipt in same:
        return previous
    require(source['version']==len(same)+2 and
            source['prior_sha256']==(same[-1]['source']['latest_sha256'] if same else source['original_sha256'])
            and (not same or same[0]['source']['original_sha256']==source['original_sha256'])
            and (not loads or receipt['sequence']>loads[-1]['sequence']), 'Broken manifest history')
    return {'page_id':PAGE,'base':base,'loads':loads+[receipt],
            'prior_manifest_sha256':digest(previous) if previous else None}


def load_manifest(book, path, pin, batches, base, *, simulation=False):
    raw=Path(path).read_bytes()
    require(digest(raw)==pin,'Wrong generator manifest')
    manifest=json.loads(raw)
    require(len(batches)==len(manifest['loads'])>0 and manifest['base']==base,
            'Incomplete generator manifest')
    reconstructed=None
    for file,receipt in zip(batches,manifest['loads']):
        content=Path(file).read_bytes()
        batch=json.loads(content)
        require(verify_readback(batch,content,receipt,simulation=simulation)==receipt,
                'Wrong KB attachment')
        reconstructed=update_manifest(base,reconstructed,receipt)
        for item in batch['records']:
            record=item['record']
            require(record['id'] not in book,'Duplicate rule ID')
            book[record['id']]=record
    require(manifest==reconstructed,'Manifest chain mismatch')


def audit(code,body,plan):
    """Checks are scoped to the finished coaching text. Return locations without case text."""
    from v4_output import coaching_text
    body=coaching_text(body)
    if code=='direct':
        return [f'{area} line {n}' for area,part in [('report',body),('plan',plan)]
                for n,line in enumerate(part.splitlines(),1) if HEDGE.search(line)]
    if code=='stage':
        return [] if 0<=body.find('HEALTH SPECTRUM STAGE')<body.find('YOUR PRIMARY HEALTH DRIVERS') else ['stage order']
    if code=='phase':
        phases=re.findall(r'^DAYS [^\n]+\n(.*?)^Day \d+:',plan,re.M|re.S)
        return [] if len(phases)==4 and all(x.strip() for x in phases) else ['phase explanations']
    if code in ('goal','review'):
        blocks=body.split('What your answers suggest\n')[1:]
        if len(blocks)!=12:
            return ['Driver count']
        if code=='review':
            return [f'Driver {i}' for i,s in enumerate(blocks,1)
                    if not re.search(r'How we review\n\S',s)]
        return [f'Driver {i}' for i,s in enumerate(blocks,1)
                if not WHY.search(s.partition('Why this matters\n')[2].partition('Coach’s recommendations')[0])]
    raise ValueError('No check for rule')
