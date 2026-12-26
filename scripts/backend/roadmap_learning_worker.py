"""Run the private, resumable stages. External storage and credential adapters are injected."""
from pathlib import Path
import tempfile

from roadmap_learning import (audit, classify, digest, encode, extract, require, update_manifest,
                              v3_delta, v4_delta, verify_readback)
from v4_feedback import SOURCE_FILES
from v4_output import DRIVERS, output_checks
import v4_sources

BASE = [s[0] for s in SOURCE_FILES]
STAGES = ('delta','classification','kb_load','manifest','generation','reaudit')


def process(delta, private, knowledge, formatter, target, *, simulation=False):
    """One save. Retain private artifacts before advancing each receipt.

    Adapters provide trusted custody, idempotent KB writes and readback, and an
    atomic manifest compare-and-swap. Missing dependencies leave the job pending.
    """
    require((delta['source']=='synthetic')==simulation,'Mixed simulation and private run')
    key=digest([delta['source'],delta['report'],delta['version']])
    def save(stage,evidence):
        require(private.persist(key,stage,evidence)==digest(evidence),'Private receipt mismatch')
    save('delta',delta)
    candidates=classify(delta)
    private.stage_for_review(key,candidates)
    if delta.get('test_only'):
        return {'state':'test copy excluded','member_release':'held'}
    if delta.get('warnings') and not private.resolved(key,digest(delta['warnings'])):
        return {'state':'missing evidence','member_release':'held'}
    decisions=private.verified_decisions(key,digest(delta))
    if decisions is None:
        return {'state':'awaiting classification','member_release':'held'}
    batch=extract(delta,decisions)
    save('classification',{'decisions':decisions,'candidates':candidates,'batch_sha256':digest(batch)})
    # Never give the knowledge service a raw change, score, citation, author or name.
    from roadmap_learning import validate_load
    validate_load(batch,simulation=simulation)
    require(knowledge.simulation==simulation,'Wrong KB transport')
    location=knowledge.put_once(key,encode(batch))
    receipt=verify_readback(batch,knowledge.download(location),location,simulation=simulation)
    save('kb_load',receipt)
    with private.manifest_lock():
        prior=private.manifest()
        manifest=update_manifest(BASE,prior,receipt)
        pin=digest(manifest)
        private.publish_manifest(prior,manifest)
        require(private.manifest()==manifest,'Manifest readback failed')
    # Pin this save to its first successfully committed manifest across retries.
    manifest=private.bind_once(key,manifest)
    pin=digest(manifest)
    require(receipt in manifest['loads'],'Unbound receipt')
    save('manifest',manifest)
    with tempfile.TemporaryDirectory() as temp:
        manifest_file=Path(temp)/'manifest.json'
        manifest_file.write_bytes(encode(manifest))
        files=[]
        for i,entry in enumerate(manifest['loads']):
            path=Path(temp)/f'batch-{i}.json'
            path.write_bytes(knowledge.download(entry))
            require(digest(path.read_bytes())==entry['sha256'],'KB file changed')
            files.append(path)
        generated,run=formatter(learning={'path':manifest_file,'pin':pin,'batches':files,
                                          'simulation':simulation})
    expected={v['record']['id']:v['sha256'] for v in batch['records']}
    require(run['member_release']=='held' and run['inputs']==BASE and
            run['learning_manifest_sha256']==pin and run['document_sha256']==digest(generated)
            and run['verified']==502+sum(r['count'] for r in manifest['loads'])
            and all(run['entries'][k]==h and k in run['referenced'] and
                    run['learning_checks'].get(k)==[] for k,h in expected.items()),
            'Generation evidence incomplete')
    require(output_checks(generated) == run.get('output_checks'), 'Recheck final Roadmap output')
    sources=run.get('driver_sources',{})
    require(run.get('source_map_sha256')==v4_sources.MAP and run.get('form_sha256')==v4_sources.FORM
            and run.get('source_policy_sha256')==digest(Path(v4_sources.__file__).read_bytes())
            and run.get('submission_sha256') and set(sources)==set(DRIVERS)
            and all(sources[k]['fields'] and sources[k]['sha256']==run['output_checks']['driver_source_sha256'][k]
                    for k in DRIVERS), 'Missing Driver evidence receipt')
    save('generation',run)
    require(target['member_release']=='held' and digest(target['document'])==target['sha256'],
            'Re-audit target changed')
    checks={r['record']['id']:audit(r['record']['rule'],target['document']['body'],
                                   target['document']['plan']) for r in batch['records']}
    result={'state':'comparison and load verified','member_release':'held',
            'audit_sha256':target['sha256'],'manifest_sha256':pin,
            'verdict':'FAIL' if any(checks.values()) else 'PASS' if checks else 'NO REUSABLE RULE',
            'gaps':checks,'simulation':simulation}
    save('reaudit',result)
    return result
