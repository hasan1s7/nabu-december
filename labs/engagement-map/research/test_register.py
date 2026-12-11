"""Run locally with python -m unittest discover -s research -p test_register.py."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

HERE=Path(__file__).resolve().parent

class RegisterTest(unittest.TestCase):
    def setUp(self):
        self.tmp=TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        for f in ['questions.json','questions.md']:
            (self.root/f).write_bytes((HERE/f).read_bytes())
        self.store=self.root/'questions.json'
        self.prior=self.root/'prior.json';self.prior.write_bytes(self.store.read_bytes())
    def cmd(self,*args,ok=True):
        r=subprocess.run([sys.executable,str(HERE/'register.py'),'--dir',str(self.root),*map(str,args)],text=True,capture_output=True)
        if ok: self.assertEqual(r.returncode,0,r.stderr)
        else:self.assertNotEqual(r.returncode,0)
        return r
    def facts(self):
        return ['--reason','Test decision','--scope','One test course','--evidence','fixture A','--date','2026-12-11']
    def data(self):
        return json.loads(self.store.read_text())
    def write(self,path,obj):
        path.write_text(json.dumps(obj))
    def test_current_render_and_check(self):
        self.cmd('check','--against',self.prior)
        md=self.root/'questions.md';md.write_text('old')
        self.cmd('check',ok=False);self.cmd('render');self.cmd('check')
    def test_append_resolve_reopen_and_revision_roundtrip(self):
        q=self.data()['questions'][-1].copy()
        for k in ('id','status','history'):q.pop(k,None)
        q['question']='Which future answer would change this route?'
        new=self.root/'new.json';self.write(new,q)
        self.cmd('add',new,*self.facts())
        key=self.data()['questions'][-1]['id']
        self.cmd('record',key,'--status','resolved',*self.facts())
        patch=self.root/'patch.json';self.write(patch,{'example':'A new transfer cue'})
        self.cmd('revise',key,patch,*self.facts())
        self.cmd('record',key,'--status','reopened',*self.facts())
        self.cmd('check','--against',self.prior)
        row=self.data()['questions'][-1]
        self.assertEqual(row['status'],'reopened')
        self.assertEqual([s['kind'] for s in row['history']],['added','status','revised','status'])
        self.assertIn('A new transfer cue',(self.root/'questions.md').read_text())
        self.assertEqual(row['history'][2]['changes']['example']['from'],q['example'])
    def test_new_question_history_preserves_initial_content(self):
        q=self.data()['questions'][0].copy()
        for k in ('id','status','history'):q.pop(k,None)
        new=self.root/'new.json';self.write(new,q)
        self.cmd('add',new,*self.facts())
        data=self.data();data['questions'][-1]['example']='unrecorded';self.write(self.store,data)
        self.assertIn('Silent',self.cmd('check',ok=False).stderr)
    def test_old_id_cannot_silently_disappear(self):
        data=self.data();data['questions'].pop();self.write(self.store,data)
        self.cmd('render')
        self.assertIn('disappeared',self.cmd('check','--against',self.prior,ok=False).stderr)
    def test_silent_history_edit_is_detected(self):
        self.cmd('record','Q16','--status','deferred',*self.facts())
        self.prior.write_bytes(self.store.read_bytes())
        data=self.data();data['questions'][-1]['history'][0]['scope']='tampered';self.write(self.store,data)
        self.cmd('render')
        self.assertIn('rewritten',self.cmd('check','--against',self.prior,ok=False).stderr)
    def test_silent_field_edit_is_detected(self):
        data=self.data();data['questions'][0]['example']='changed';self.write(self.store,data)
        self.cmd('render')
        self.assertIn('Silent',self.cmd('check','--against',self.prior,ok=False).stderr)
    def test_invalid_dependency_and_phase_keep_both_files(self):
        p=self.root/'patch.json';md=self.root/'questions.md';before=(self.store.read_bytes(),md.read_bytes())
        for obj in [{'dependsOn':['Q01']},{'dependsOn':['ghost']},{'phase':'nonsense'},{'sources':['fake']}]:
            self.write(p,obj);self.cmd('revise','Q01',p,*self.facts(),ok=False)
            self.assertEqual(before,(self.store.read_bytes(),md.read_bytes()))
    def test_lock_prevents_concurrent_overwrite(self):
        (self.root/'.questions.lock').write_text('another process')
        self.assertIn('Concurrent',self.cmd('record','Q01','--status','reopened',*self.facts(),ok=False).stderr)
if __name__=='__main__':unittest.main()
