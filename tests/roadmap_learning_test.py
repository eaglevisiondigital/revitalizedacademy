"""Private fixture tests. No live job, member, Gateway, KB or publication."""
import contextlib
import copy
import json
import os
from pathlib import Path
import unittest
from synthetic_learning_run import generate
from roadmap_learning import PAGE, digest, encode, classify, v4_delta, verify_readback, extract, audit
from roadmap_learning_worker import process, STAGES


class Private:
    def __init__(self):
        self.log={}
        self.index=None
        self.bound={}
        self.decisions=None
    def persist(self,key,stage,value):
        prior=self.log.setdefault(key,{})
        if stage not in prior:
            assert STAGES.index(stage)==len(prior)
        return prior.setdefault(stage,digest(value))
    def stage_for_review(self,key,review):
        self.review=review
    def resolved(self,*args):
        return True
    def verified_decisions(self,*args):
        return self.decisions
    def manifest_lock(self):
        return contextlib.nullcontext()
    def manifest(self):
        return self.index
    def publish_manifest(self,prior,manifest):
        assert self.index==prior
        self.index=manifest
    def bind_once(self,key,value):
        return self.bound.setdefault(key,value)


class TestKB:
    simulation=True
    def __init__(self):
        self.blocks={}
    def put_once(self,key,data):
        assert self.blocks.setdefault(key,data)==data
        assert b'SECRET' not in data and b'coaching name' not in data
        i=list(self.blocks).index(key)+9
        return {'page_id':PAGE,'block_id':f'00000000-0000-0000-0000-{i:012d}','sequence':i}
    def download(self,entry):
        return list(self.blocks.values())[entry['sequence']-9]


def sample():
    scores={'Overall Health Score':62}
    from v4_feedback import DRIVERS
    scores.update({k:44 for k in DRIVERS})
    doc={'body':'You might schedule a break. SECRET','scores':scores,
         'plan':'SECRET','q92':'','q123':'','stage':''}
    def event(n):
        bytes_=encode(doc)
        return dict(report_id='SECRET',proof=False,kind='original' if n==1 else 'save',
                    version=n,sequence=n,actor='coaching name',seat='fictional',reason='SECRET',
                    created_at='2026-01-01T00:00:00Z',doc_bytes=bytes_.decode(),sha256=digest(bytes_))
    a=event(1)
    doc['body']='Schedule a break. SECRET'
    doc['scores']['Overall Health Score']=63
    b=event(2)
    return [a,a,b]


def decide(delta):
    return {row['change']:{'scope':'reusable' if row['candidates'] else 'case only',
         'reviewer':'Justyn Oliver','decision_sha256':digest('fictional'),
         'delta':digest(delta),'rules':row['candidates']}
         for row in classify(delta)['items'] if not row['case_only']}


class LearningTests(unittest.TestCase):
    def setUp(self):
        self.events=sample()
        self.d=v4_delta(self.events)
        self.d['source']='synthetic'
        self.store=Private()
        self.kb=TestKB()
        doc=json.loads(self.events[0]['doc_bytes'])
        self.target={'member_release':'held','document':doc,'sha256':digest(doc)}
    def run_fixture(self,formatter=None):
        return process(self.d,self.store,self.kb,formatter,self.target,simulation=True)
    def test_private_unresolved(self):
        self.assertEqual(self.run_fixture()['state'],'awaiting classification')
        self.assertEqual(self.kb.blocks,{})
        self.assertEqual([x['candidates'] for x in self.store.review['items']],[['direct'],[]])
        self.assertEqual(len(self.store.review['items']),2)
        self.assertTrue(self.store.review['items'][1]['case_only'])
        self.store.decisions={}
        with self.assertRaises(ValueError):
            self.run_fixture()
        self.assertFalse(self.kb.blocks)
    def test_no_mixed_modes_and_no_test_case(self):
        with self.assertRaises(ValueError):
            process(self.d,self.store,self.kb,None,self.target)
        self.d['test_only']=True
        self.assertEqual(self.run_fixture()['state'],'test copy excluded')
        self.assertFalse(self.kb.blocks)
    def test_hash_and_integrity(self):
        self.events[-1]['doc_bytes']+=' '
        with self.assertRaises(ValueError):
            v4_delta(self.events)
        batch=extract(self.d,decide(self.d))
        with self.assertRaises(ValueError):
            verify_readback(batch,encode(batch),{},simulation=False)
        record=batch['records'][0]
        record['record']['instruction']='SECRET'
        record['sha256']=digest(record['record'])
        with self.assertRaises(ValueError):
            verify_readback(batch,encode(batch),{},simulation=True)
    def test_stale_or_unverified(self):
        self.store.decisions=decide(self.d)
        decision=next(iter(self.store.decisions.values()))
        decision['delta']=digest('different')
        with self.assertRaises(ValueError):
            self.run_fixture()
        decision['delta']=digest(self.d)
        decision['reviewer']='unverified'
        with self.assertRaises(ValueError):
            self.run_fixture()
        self.assertFalse(self.kb.blocks)
    def test_kb_corruption(self):
        self.store.decisions=decide(self.d)
        self.kb.download=lambda _:b'{}'
        with self.assertRaises(ValueError):
            self.run_fixture()
        self.assertIsNone(self.store.index)
    def test_checks(self):
        self.assertTrue(audit('goal','',''))
        self.assertTrue(audit('phase','',''))
        self.assertTrue(audit('stage','',''))
        self.assertTrue(audit('review','',''))
        self.assertFalse(audit('direct','Start now.','Record the date.'))
        self.assertEqual(audit('direct','Start now.','You might start.'),['plan line 1'])
    @unittest.skipUnless(os.getenv('RVA_FEEDBACK_DIR'),'Needs the two private verified inputs')
    def test_alternate_formatter_cannot_bypass_output_checks(self):
        root=Path(os.environ['RVA_FEEDBACK_DIR'])
        self.store.decisions=decide(self.d)
        def changed(**kwargs):
            doc, run=generate([root/'att.json',root/'att2.json'],**kwargs)
            doc[field]=doc[field].replace(original, replacement)
            run['document_sha256']=digest(doc)
            run[field+'_sha256']=digest(doc[field])
            return doc,run
        for field,original,replacement,error in (
            ('body','Use screens in bed • Sleep beside my phone','Use screens in bed','Recheck final Roadmap'),
            ('body','Open sample page 5.','Follow the emergency instructions in the overview.','safety instructions'),
            ('body','Open sample page 5.','See a doctor before you start.','medical push'),
            ('plan','Complete sample calendar row 40.','Arrange a medical evaluation.','medical push'),
        ):
            with self.subTest(field=field,replacement=replacement), self.assertRaisesRegex(ValueError,error):
                self.run_fixture(changed)
            self.assertNotIn('generation',next(iter(self.store.log.values())))

    @unittest.skipUnless(os.getenv('RVA_FEEDBACK_DIR'),'Needs the two private verified inputs')
    def test_load_generation_reaudit(self):
        root=Path(os.environ['RVA_FEEDBACK_DIR'])
        files=[root/'att.json',root/'att2.json']
        self.store.decisions=decide(self.d)
        results=[]
        def formatter(**kwargs):
            result=generate(files,**kwargs)
            results.append(result[1])
            return result
        result=self.run_fixture(formatter)
        self.assertEqual(self.run_fixture(formatter),result)
        self.assertEqual(len(self.kb.blocks),1)
        self.assertEqual(len(self.store.index['loads']),1)
        self.assertEqual(result['verdict'],'FAIL')
        self.assertEqual(list(result['gaps'].values()),[['report line 1']])
        self.assertEqual(len(results[0]['entries']),503)
        self.assertEqual(len(results[0]['learning_checks']),1)
        self.assertEqual(list(next(iter(self.store.log.values()))),list(STAGES))
        print(json.dumps(dict(simulation=True,verified=503,applied=results[0]['learning_checks'],
            manifest=result['manifest_sha256'],generated=results[0]['document_sha256'],
            expected_defect=result['gaps'],member_release=results[0]['member_release'],
            stage_hashes=next(iter(self.store.log.values())))))
        self.kb.download=lambda entry:b'{}'
        with self.assertRaises(ValueError):
            self.run_fixture(formatter)


if __name__=='__main__':
    unittest.main(verbosity=2)
