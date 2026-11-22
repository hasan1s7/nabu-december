"""Exercise actual copied runtime inputs; never import Nabu from the checkout."""
import json
from pathlib import Path

import pytest

from tools import check_packaged_runtime as packaged
from tools.check_packaged_runtime import run_check


def test_docker_declared_runtime_starts_and_evaluates_every_registered_language():
    report=run_check()
    assert report['status']=='passed'
    assert report['checks']['decisionSnapshots']==len(report['checks']['decisionLanguages'])
    assert report['checks']['realHttp'] is True
    assert report['checks']['researchLanguages']==report['checks']['registryLanguages']==report['checks']['decisionLanguages']
    assert report['checks']['researchCapabilities']==report['checks']['researchAnalyses']==report['checks']['researchProposals']==len(report['checks']['registryLanguages'])
    assert report['checks']['researchScoredResponses']==0
    assert report['checks']['scoredResponses']==0
    assert report['checks']['lexa'] is True
    assert report['checks']['lexaLanguages']==report['checks']['registryLanguages']
    assert report['checks']['lexaProviderNetworkCalls']==0
    assert report['checks']['operatorTools']==5
    assert report['temporaryFilesRemoved']
    assert not report['containerImageBuilt'] and report['externalProviderCalls']==0


def test_required_docker_copy_cannot_bypass_context_exclusion(tmp_path):
    root=tmp_path/'source';root.mkdir()
    (root/'Dockerfile').write_text('FROM python:3.13\nWORKDIR /app\nCOPY server.py circuit_media.py ./\n')
    (root/'server.py').write_text('# fixture\n')
    (root/'circuit_media.py').write_text('# fixture\n')
    (root/'.dockerignore').write_text('circuit_media.py\n')
    with pytest.raises(ValueError,match='excluded by .dockerignore'):
        packaged.stage_inputs(root,tmp_path/'staged')
    (root/'.dockerignore').write_text('*.py\n!server.py\n!circuit_media.py\n')
    assert packaged.stage_inputs(root,tmp_path/'included')==['server.py','circuit_media.py']
    (root/'Dockerfile.dockerignore').write_text('circuit_media.py\n')
    with pytest.raises(ValueError,match='excluded by .dockerignore'):
        packaged.stage_inputs(root,tmp_path/'override')


def test_ignore_scope_parent_and_order_follow_supported_rooted_patterns():
    rules=[(['*.md'],False),(['README.md'],True),(['private'],False),(['private','keep.txt'],True)]
    assert packaged.excluded('secret.md',rules)
    assert not packaged.excluded('docs/secret.md',rules)
    assert not packaged.excluded('README.md',rules)
    assert packaged.excluded('private/deep/secret.txt',rules)
    assert not packaged.excluded('private/keep.txt',rules)


def test_packaging_check_refuses_unknown_ignore_syntax(tmp_path):
    (tmp_path/'.dockerignore').write_text('**/*.py\n')
    with pytest.raises(ValueError,match='Unsupported .dockerignore'):
        packaged.ignore_rules(tmp_path)


def test_packaging_check_refuses_unsupported_cross_stage_runtime_copy(tmp_path):
    root=tmp_path/'source';root.mkdir()
    (root/'server.py').write_text('# local fixture\n')
    (root/'Dockerfile').write_text('FROM python:3.13\nWORKDIR /app\nCOPY server.py ./\nCOPY --from=runtime /generated/server.py /app/server.py\n')
    with pytest.raises(ValueError,match='Unsupported cross-stage COPY'):
        packaged.stage_inputs(root,tmp_path/'staged')


@pytest.mark.parametrize('inside_context', [False, True])
def test_declared_copy_refuses_intermediate_symlink_even_with_in_context_target(tmp_path, inside_context):
    root=tmp_path/'source';root.mkdir()
    target=(root if inside_context else tmp_path)/'actual-tools';target.mkdir()
    (root/'Dockerfile').write_text('FROM python:3.13\nWORKDIR /app\nCOPY server.py ./\nCOPY tools/check.py ./tools/\n')
    (root/'server.py').write_text('# fixture\n')
    (target/'check.py').write_text('outside_context='+str(not inside_context)+'\n')
    (root/'tools').symlink_to(target,target_is_directory=True)
    with pytest.raises(ValueError,match='Symlink COPY inputs'):
        packaged.stage_inputs(root,tmp_path/'staged')
    assert not (tmp_path/'staged'/'tools'/'check.py').exists()


def test_concurrent_report_is_preserved(tmp_path,monkeypatch):
    report=tmp_path/'report.json'
    def smoke():
        report.write_text('existing concurrent evidence')
        return {'status':'passed','checks':{'decisionLanguages':['en']}}
    monkeypatch.setattr(packaged,'run_check',smoke)
    monkeypatch.setattr('sys.argv',['check_packaged_runtime.py','--output',str(report)])
    assert packaged.main()==1
    assert report.read_text()=='existing concurrent evidence'
    assert sorted(p.name for p in tmp_path.iterdir())==['report.json']
