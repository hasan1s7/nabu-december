"""Check source coverage, editorial invariants and versioned author edits."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from build_catalog import build
from axis_model import apply, display_order, read_file, validate, write_file

HERE = Path(__file__).resolve().parent
CATALOG = read_file(HERE/'catalog.json')


def edits(*rows):
    return {'schemaVersion':'nabu.consume-produce.overrides.v1','baseRevision':CATALOG['revision'],'edits':list(rows)}


class AxisModelTests(unittest.TestCase):
    def test_rebuild_from_distributed_seed(self):
        self.assertEqual(build(read_file(HERE/'source-bank.json')),CATALOG)

    def test_source_coverage_and_separate_marker_rail(self):
        validate(CATALOG)
        self.assertEqual(CATALOG['source']['variantCount'],84)
        self.assertEqual(CATALOG['source']['familyCount'],47)
        self.assertEqual(CATALOG['source']['termSpecificCount'],13)
        self.assertEqual(sum(r['positionKind'] in ('task','example') for r in CATALOG['rows']),75)
        markers = display_order(CATALOG)[-9:]
        self.assertEqual([r['positionKind'] for r in markers].count('workflow-marker'),8)
        self.assertEqual(markers[-1]['id'],'timed_na')
        self.assertEqual(markers[-1]['range'],[0,100])

    def test_anchor_cases_and_multimodal_roles(self):
        b={r['id']:r for r in CATALOG['rows']}
        expected={'knownonly':0,'picmatch_cards':15,'build_audio':35,'dictation':45,
                  'dlg_repeat':45,'type_word':65,'spokencard':65,'freetrans':85,'aiconv':100}
        self.assertEqual({k:b[k]['position'] for k in expected},expected)
        self.assertEqual(b['dictation']['cueRoles'],{'listening':1})
        self.assertEqual(b['dictation']['responseRoles'],{'writing':1})
        self.assertEqual(b['dlg_repeat']['responseRoles'],{'speaking':1})
        self.assertEqual(b['cloze_type']['range'],[15,65])
        self.assertEqual(b['dlg_milestone']['position'],0)
        self.assertEqual(b['flip']['position'],5)
        self.assertFalse(b['flip']['responseRoles'])

    def test_plane_and_line_can_be_edited_independently(self):
        b={r['id']:r for r in CATALOG['rows']}
        moved=apply(CATALOG,edits({'id':'dictation','x':52.5,'y':44}))
        row=next(r for r in moved['rows'] if r['id']=='dictation')
        self.assertEqual(row['position'],45)
        self.assertEqual(row['cueRoles'],b['dictation']['cueRoles'])
        typed=apply(CATALOG,edits({'id':'dictation','position':50,'range':[45,50],
                                  'reason':'Learner edits a supplied dictated passage.'}))
        row=next(r for r in typed['rows'] if r['id']=='dictation')
        self.assertEqual((row['x'],row['y']),(b['dictation']['x'],b['dictation']['y']))
        self.assertNotEqual(moved['revision'],typed['revision'])

    def test_original_cannot_be_mutated_and_unknown_or_stale_edits_are_atomic(self):
        before=deepcopy(CATALOG)
        edit={'id':'type_word','x':10}
        changed=apply(CATALOG,edits(edit))
        self.assertEqual(CATALOG,before)
        self.assertEqual(changed['revision'],apply(CATALOG,edits(edit))['revision'])
        with self.assertRaisesRegex(ValueError,'another catalogue'):
            apply(changed,edits(edit))
        for invalid in [{'id':'unknown','x':54},{'id':'dictation','implementation':'different'},
                        {'id':'dictation','order':1},{'id':'dictation','position':40},
                        {'id':'dictation','cueRoles':{'smelling':1}},{'id':'dictation','x':True},
                        {'id':'dictation','range':[2,True]},{'id':'timed_na','position':51},
                        {'id':'dictation','cueRoles':{'reading':0.25}},{'id':'dictation','x':float('nan')}]:
            with self.assertRaises(ValueError):apply(CATALOG,edits(edit,invalid))
        with self.assertRaisesRegex(ValueError,'Duplicate edit'):apply(CATALOG,edits(edit,edit))
        self.assertEqual(CATALOG,before)

    def test_an_editor_can_resolve_an_unknown_with_documented_roles(self):
        resolved=apply(CATALOG,edits({'id':'timed_na','status':'conditional','positionKind':'example',
                    'position':65,'range':[15,65],'cueRoles':{'listening':1},
                    'responseRoles':{'speaking':1},'x':50,'y':76,
                    'reason':'Reviewed timed example asks the learner to say a word from an audio meaning cue.'}))
        row=next(r for r in resolved['rows'] if r['id']=='timed_na')
        self.assertEqual(row['positionKind'],'example')
        self.assertEqual(row['position'],65)
        self.assertEqual(resolved['source'],CATALOG['source'])

    def test_duplicate_json_properties_and_nonfinite_values_rejected(self):
        with TemporaryDirectory() as folder:
            path=Path(folder)/'map.json'
            for raw in ['{"x":1,"x":2}','{"x":NaN}']:
                path.write_text(raw)
                with self.assertRaises(ValueError): read_file(path)
            write_file(path,CATALOG)
            self.assertEqual(read_file(path),CATALOG)

if __name__=='__main__': unittest.main()
