"""Synthetic engineering fixtures only; not Doha records or human certification."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

from lexa_contracts import language_registry
from .ingest import ingest, audit, inspect_record, lookup, valid_date


def example(language='ar', identifier='fixture:1'):
    text='😀 كَتَبَ'
    return {'id':identifier,'sourceEntryId':'fixture-entry','language':language,
            'lemma':'كَتَبَ','pos':'verb','variety':'historical-arabic','root':'كتب',
            'definition':'Synthetic definition for pipeline tests; not a dictionary quotation.',
            'review':{'status':'reviewed','reviewer':'synthetic-test-reviewer','reference':'fixture-not-human-review'},
            'attestations':[{'kind':'attested','text':text,'attribution':'Synthetic fixture author',
                'reference':'Synthetic test document','locator':'line 1',
                'date':{'label':'Test year 1900','calendar':'gregorian','precision':'exact',
                        'fromYear':1900,'toYear':1900,'basis':'Synthetic fixture date'},
                'occurrence':{'start':3,'end':9,'text':'كَتَبَ'}}]}


def manifest():
    return {'schemaVersion':1,'source':{'id':'synthetic-fixture','title':'Original engineering fixtures',
        'version':'test-v1','reference':'generated inside test_ingest.py'},
        'authorization':{'status':'recorded','reference':'Original test fixtures only; not Doha permission',
        'recordedBy':'test harness','permittedUses':['index','nabu-retrieval']}}


class IngestionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name);self.manifest=self.root/'manifest.json';self.rows=self.root/'rows.jsonl';self.db=self.root/'staging.sqlite3'
        self.manifest.write_text(json.dumps(manifest()))
    def write(self,rows):
        self.rows.write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows))
    def query(self,**kwargs):
        return lookup(self.db,**{'language':'ar','variety':'historical-arabic','pos':'verb','lemma':'كتب',**kwargs})
    def test_lossless_input_hash_offsets_and_read_only_lookup(self):
        row=example();row['additionalSourceMetadata']={'preserved':True};self.write([row])
        raw=self.rows.read_bytes();report=ingest(self.manifest,self.rows,self.db,'nabu-retrieval')
        self.assertEqual(report['inputSha256'],hashlib.sha256(raw).hexdigest())
        self.assertEqual(report['metadataComplete'],1)
        before=hashlib.sha256(self.db.read_bytes()).hexdigest()
        self.assertEqual(self.query()['items'][0]['record'],row)
        with sqlite3.connect(self.db) as c:self.assertEqual(c.execute('SELECT raw_json FROM entries').fetchone()[0],raw)
        self.assertEqual(hashlib.sha256(self.db.read_bytes()).hexdigest(),before)
        self.assertEqual(audit(self.db),report)
        self.assertFalse(report['linguisticAccuracyEstablished']);self.assertFalse(report['dohaParityEstablished'])
        self.assertEqual(self.db.stat().st_mode & 0o777,0o600)
    def test_permissions_checked_before_export_access(self):
        m=manifest();m['authorization']['status']='not-provided';self.manifest.write_text(json.dumps(m))
        with self.assertRaisesRegex(ValueError,'No authorization'):
            ingest(self.manifest,self.root/'does-not-exist',self.db)
        self.assertFalse(self.db.exists());self.assertFalse(list(self.root.glob('.lexama-staging-*')))
    def test_use_scopes_are_distinct_and_no_training_permission_implied(self):
        self.write([example()])
        with self.assertRaisesRegex(ValueError,'Requested use'):
            ingest(self.manifest,self.rows,self.db,'training')
        m=manifest();m['authorization']['permittedUses']=['index'];self.manifest.write_text(json.dumps(m))
        ingest(self.manifest,self.rows,self.db)
        with self.assertRaisesRegex(ValueError,'Requested use'):self.query()
    def test_incomplete_evidence_is_retained_but_not_in_lookup(self):
        row=example();row['review']['status']='unreviewed';row['attestations'][0]['kind']='constructed';row['attestations'][0]['date']['toYear']=False
        self.write([row]);r=ingest(self.manifest,self.rows,self.db)
        self.assertEqual(r['needsReview'],1);self.assertEqual(r['metadataComplete'],0)
        self.assertEqual(self.query()['items'],[])
        self.assertIn('constructed-or-unknown-evidence',r['issueCounts'])
    def test_same_lemma_keeps_senses_and_pagination(self):
        rows=[example(identifier='fixture:'+str(i)) for i in range(4)]
        for i,row in enumerate(rows):row['definition']='Distinct synthetic sense '+str(i)
        self.write(rows);ingest(self.manifest,self.rows,self.db)
        a=self.query(limit=2);b=self.query(limit=2,after_id=a['nextAfterId'])
        self.assertEqual(len(a['items'])+len(b['items']),4);self.assertIsNone(b['nextAfterId'])
        self.assertEqual(a['selection'],'unresolved')
    def test_vowels_variety_and_root_do_not_collapse_meaning(self):
        active=example();passive=example(identifier='fixture:passive');passive['lemma']='كُتِبَ'
        other=example(identifier='fixture:other');other['lemma']='كِتَاب';other['pos']='noun'
        self.write([active,passive,other]);ingest(self.manifest,self.rows,self.db)
        self.assertEqual(len(self.query()['items']),2)
        self.assertEqual(len(self.query(lemma='كَتَبَ')['items']),1)
        self.assertEqual(self.query(variety='msa')['items'],[])
        self.assertEqual(self.query(variety='levantine')['items'],[])
        self.assertEqual(self.query(lemma="كتب' OR 1=1 --")['items'],[])
    def test_all_registered_languages_are_accepted_without_invented_mapping(self):
        for language in language_registry():
            with self.subTest(language=language['code']):
                self.assertEqual(inspect_record(example(language=language['code'])),[])
    def test_duplicate_id_is_fatal_and_no_partial_database_is_published(self):
        self.write([example(),example()])
        with self.assertRaisesRegex(ValueError,'Duplicate sense'):ingest(self.manifest,self.rows,self.db)
        self.assertFalse(self.db.exists());self.assertFalse(list(self.root.glob('.lexama-staging-*')))
    def test_existing_output_cannot_be_clobbered(self):
        self.write([example()]);self.db.write_bytes(b'keep this')
        with self.assertRaisesRegex(ValueError,'Destination exists'):ingest(self.manifest,self.rows,self.db)
        self.assertEqual(self.db.read_bytes(),b'keep this')
    def test_malformed_late_row_rolls_back_and_cleans_temp_even_after_batch_commit(self):
        self.write([example(identifier=str(i)) for i in range(1001)])
        with self.rows.open('a') as f:f.write('{broken json}\n')
        with self.assertRaises(ValueError):ingest(self.manifest,self.rows,self.db)
        self.assertFalse(self.db.exists());self.assertFalse(list(self.root.glob('.lexama-staging-*')))
    def test_exact_utf16_occurrence_rejects_surrogate_splits_and_rewritten_text(self):
        for occurrence in ({'start':1,'end':2,'text':'😀'},{'start':3,'end':9,'text':'كتب'}, {'start':True,'end':9,'text':'كَتَبَ'}):
            row=example();row['attestations'][0]['occurrence']=occurrence
            self.assertIn('occurrence-invalid',inspect_record(row))
    def test_unknown_dates_are_explicit_and_not_turned_into_current_year(self):
        row=example();row['attestations'][0]['date']={'label':'unknown','calendar':'unknown','precision':'unknown','fromYear':None,'toYear':None}
        self.assertIn('date-unknown',inspect_record(row));self.assertIsNone(row['attestations'][0]['date']['fromYear'])
        self.assertFalse(valid_date({'label':'bad range','calendar':'hijri','precision':'range','fromYear':100,'toYear':50}))
    def test_row_and_byte_bounds_empty_file_and_duplicate_json_fields(self):
        self.write([example(),example(identifier='2')])
        with self.assertRaisesRegex(ValueError,'row bound'):ingest(self.manifest,self.rows,self.db,max_rows=1)
        with patch.object(sys.modules[ingest.__module__], 'MAX_LINE', 100):
            with self.assertRaisesRegex(ValueError,'byte bound'):ingest(self.manifest,self.rows,self.db)
        self.rows.write_text('');
        with self.assertRaisesRegex(ValueError,'No lexical'):ingest(self.manifest,self.rows,self.db)
        self.rows.write_text('{"id":"a","id":"b"}\n')
        with self.assertRaisesRegex(ValueError,'Duplicate JSON'):ingest(self.manifest,self.rows,self.db)
        self.assertFalse(self.db.exists())
    def test_non_finite_numbers_and_unregistered_languages_are_refused(self):
        self.rows.write_text('{"id":NaN}\n')
        with self.assertRaisesRegex(ValueError,'Non-finite'):ingest(self.manifest,self.rows,self.db)
        row=example(language='invented');self.write([row])
        with self.assertRaisesRegex(ValueError,'Unregistered'):ingest(self.manifest,self.rows,self.db)
    def test_5000_row_stream_has_indexed_bounded_lookup(self):
        self.write([example(identifier='fixture:'+str(i).zfill(6)) for i in range(5000)])
        report=ingest(self.manifest,self.rows,self.db)
        self.assertEqual(report['records'],5000);self.assertEqual(len(self.query(limit=50)['items']),50)
        with sqlite3.connect(self.db) as c:
            plan=c.execute("EXPLAIN QUERY PLAN SELECT id FROM entries WHERE quality_status=? AND language=? AND variety=? AND pos=? AND lemma_key=? AND id>? ORDER BY id LIMIT ?",('metadata-complete','ar','historical-arabic','verb','كتب','',51)).fetchall()
        self.assertTrue(any('lexical_lookup' in str(p) for p in plan))

if __name__=='__main__':unittest.main()
