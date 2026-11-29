#!/usr/bin/env python3
"""Build a bounded connected-Nabu frontend patch from the completed Site source.

The original connected ZIP is the exact baseline. This script writes only its
output directory and an isolated verification directory, never either source.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from zipfile import ZipFile


ARCHIVE_SHA = "34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6"
SOURCE_FINGERPRINT = "b5807262726a9649490543074754f5517b6784bae79a0d43ae6443ef69e6f406"
ZIP_ROOT = "Nabu-Connected-Backend/Nabu/"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Expected exactly one account HTML source anchor: {old[:100]!r}")
    return text.replace(old, new, 1)


def text_by_id(text, ident, value):
    pattern = rf'(<[^>]+\bid="{re.escape(ident)}"[^>]*>)[^<]*(</[^>]+>)'
    result, count = re.subn(pattern, lambda match: match[1] + value + match[2], text)
    if count != 1:
        raise ValueError(f"Missing or duplicate text target {ident}")
    return result


def account_html(demo, original):
    result = replace_once(demo, '<html lang="en">', '<html lang="en" data-nabu-source="account">')
    result = replace_once(result, '<link rel="stylesheet" href="./learner-profile.css">',
                          '<link rel="stylesheet" href="./learner-profile.css"><link rel="stylesheet" href="./account.css">')
    result = replace_once(result, '<a class="brand" href="./"', '<a class="brand" href="/library"')
    notice = re.search(r'<div class="account-notice">.*?</div>', original, re.S).group()
    result = replace_once(result, '</header>\n', '</header>\n' + notice + '\n')
    # Preserve the existing account refresh icon and route rather than linking
    # the host application to the Sites-only private planning endpoint.
    original_button = re.search(r'<button\b[^>]*\bid="importButton"[^>]*>.*?</button>', original, re.S).group()
    original_button = original_button.replace('aria-label="Import vocabulary"', 'aria-label="Refresh account vocabulary"')
    original_button = original_button.replace('<span>Import vocabulary</span>', '<span>Refresh vocabulary</span>')
    result, count = re.subn(r'<button\b[^>]*\bid="importButton"[^>]*>.*?</button>', lambda _: original_button, result, flags=re.S)
    assert count == 1
    result = replace_once(result, '<select id="profileSelect"', '<select id="profileSelect" disabled')
    result = replace_once(result, '<select id="mobileProfileSelect"', '<select id="mobileProfileSelect" disabled')
    result = replace_once(result, '<input type="file" id="fileInput"', '<input type="file" id="fileInput" disabled')
    for ident, value in {
        'sourceBadge': 'Account vocabulary', 'avatar': 'N', 'profileNote': 'Account connection required',
        'learningAsOf': 'Current Nabu account', 'learningDataStatus': 'Account connection required',
        'timelineNote': 'Growth from your recorded saved-card dates.',
        'selectedStatus': 'Select a word',
        'dataExplanation': 'This view reads your signed-in Nabu library. Saved dates describe saves. '
            'Review timing comes from canonical card schedules when connected. Assessment evidence remains '
            'unassessed until an explicitly bound assessment record is available. Account data is not stored by this view.',
    }.items():
        result = text_by_id(result, ident, value)
    result = replace_once(result,
        'Profiles stay in this browser. Saved and encountered do not mean mastered.',
        'This view reads your Nabu library. Saved dates do not establish encounters or mastery. Account data is not stored by this view.')
    result = replace_once(result,
        'Sample histories and imports have separate records in this browser. Local profiles are not a production login system.',
        'This view uses your existing Nabu session. Account changes clear the view before another account can load.')
    result = replace_once(result,
        'Sample assessments are explicitly fictional, and imported results stay unverified.',
        'Canonical review schedules do not supply assessment results. Unconnected skills remain unassessed.')
    original_help = re.search(r'<h3>Your saved vocabulary</h3>.*?<details>', original, re.S).group()
    original_help = original_help.replace('id="downloadExample"', 'id="downloadExample" hidden')
    result, count = re.subn(r'<h3>Bring your vocabulary</h3>.*?<details>', lambda _: original_help, result, flags=re.S)
    assert count == 1
    assert 'href="/plan"' not in result
    return result


class HtmlIds(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.refs = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.append(attrs['id'])
        for name in ('src', 'href'):
            value = attrs.get(name, '')
            if value.startswith('./') and value != './':
                self.refs.append(value[2:])


def preserve_account_fences(source, original):
    """The connected candidate has reset fencing newer than the Site client.

    Carry the Site learner extension into that stronger boundary. Preserve the
    actual original blocks and require the resulting generation-bearing body.
    """
    metadata_guard = original[original.index('  const binding = metadata?.libraryBinding;'):
                              original.index('  if (!metadata || metadata.schemaVersion')]
    save_start = original.index('    const binding = current?.metadata?.libraryBinding;')
    save_end = original.index('    try {', save_start)
    save_guard = original[save_start:save_end]
    if '  const binding = metadata?.libraryBinding;' not in source:
        source = replace_once(source, '  const metadata = raw.metadata;\n',
                              '  const metadata = raw.metadata;\n' + metadata_guard)
    if '    const binding = current?.metadata?.libraryBinding;' not in source:
        source = replace_once(source,
            '    const expected = session, run = epoch, signal = controller?.signal;\n    try {',
            '    const expected = session, run = epoch, signal = controller?.signal;\n' + save_guard + '    try {')
        source = replace_once(source, 'body: JSON.stringify({cards: [card]})',
                              'body: JSON.stringify({cards: [card], libraryGeneration})')
    assert metadata_guard in source and save_guard in source
    assert 'body: JSON.stringify({cards: [card], libraryGeneration})' in source
    return source


def build(args):
    archive, site, output = args.archive.resolve(), args.site.resolve(), args.output.resolve()
    assert sha(archive.read_bytes()) == ARCHIVE_SHA, 'The connected backend archive does not match the attested baseline.'
    output.mkdir(parents=True, exist_ok=True)
    reference = output / 'reference'
    reference.mkdir(exist_ok=True)
    target_files = {}
    source_inputs = []
    names = {'app.mjs', 'graph-state.mjs', 'account-client.mjs', 'map-renderer-3d.mjs',
             'demo-learner-profile.mjs', 'learner-profile.css'}
    names.update(path.name for path in (site / 'public').glob('learner*.mjs'))
    assert {'learner-profile.mjs', 'learner-profile-view.mjs', 'learner-overlay.mjs'} <= names
    for name in sorted(names):
        data = (site / 'public' / name).read_bytes()
        target_files['public/vocabulary-map/' + name] = data
        source_inputs.append({'path': 'public/' + name, 'sha256': sha(data)})

    with ZipFile(archive) as z:
        members = set(z.namelist())
        original_account = z.read(ZIP_ROOT + 'public/vocabulary-map/index.html').decode()
        client_path = 'public/vocabulary-map/account-client.mjs'
        target_files[client_path] = preserve_account_fences(target_files[client_path].decode(),
            z.read(ZIP_ROOT + client_path).decode()).encode()
        demo_input = (site / 'public/demo.html').read_bytes()
        source_inputs.append({'path': 'public/demo.html', 'sha256': sha(demo_input)})
        demo, plan_count = re.subn(r'<a\b[^>]*\bhref="/plan"[^>]*>.*?</a>', '', demo_input.decode(), flags=re.S)
        assert plan_count <= 1
        target_files['public/vocabulary-map/demo.html'] = demo.encode()
        target_files['public/vocabulary-map/index.html'] = account_html(demo, original_account).encode()
        tests = {
            'learner-profile.test.mjs': 'vocabulary-map-node-profile.test.mjs',
            'learner-profile-view.test.mjs': 'vocabulary-map-node-profile-view.test.mjs',
            'learner-overlay.test.mjs': 'vocabulary-map-learner-overlay.test.mjs',
            'renderer-3d.test.mjs': 'vocabulary-map-renderer-3d.test.mjs',
        }
        for source, dest in tests.items():
            data = (site / 'tests' / source).read_bytes()
            source_inputs.append({'path': 'tests/' + source, 'sha256': sha(data)})
            text = data.decode().replace('../public/', '../public/vocabulary-map/')
            text = text.replace('../source/nabu-core.js', '../public/nabu-core.js')
            target_files['tests/' + dest] = text.encode()
        target_files['tests/vocabulary-map-node-profile.dom.mjs'] = (output / 'account-profile.dom-template.mjs').read_bytes()

        # Every literal app lookup must exist in both entrypoints, except the
        # account-only status label deliberately absent from the demo.
        lookups = set(re.findall(r"\$\('([^']+)'\)", target_files['public/vocabulary-map/app.mjs'].decode()))
        html_report = {}
        for name in ('index.html', 'demo.html'):
            parser = HtmlIds(); parser.feed(target_files['public/vocabulary-map/' + name].decode())
            assert len(parser.ids) == len(set(parser.ids)), f'Duplicate HTML IDs in {name}'
            expected = lookups - ({'accountStatus'} if name == 'demo.html' else set())
            assert expected <= set(parser.ids), f'Missing app targets in {name}: {sorted(expected-set(parser.ids))}'
            for ref in parser.refs:
                path = 'public/vocabulary-map/' + ref
                assert path in target_files or ZIP_ROOT + path in members, f'Missing {name} asset {ref}'
            html_report[name] = {'uniqueIds': len(parser.ids), 'appTargetsPresent': True, 'localAssetsPresent': True}

        records, chunks = [], []
        for path, new in sorted(target_files.items()):
            old = z.read(ZIP_ROOT + path) if ZIP_ROOT + path in members else b''
            if old == new:
                continue
            destination = reference / path
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(new)
            chunks.append(f'diff --git a/{path} b/{path}\n')
            if not old:
                chunks.append('new file mode 100644\n')
            chunks.extend(difflib.unified_diff(old.decode().splitlines(keepends=True), new.decode().splitlines(keepends=True),
                fromfile='a/' + path if old else '/dev/null', tofile='b/' + path))
            records.append({'path': path, 'change': 'modify' if old else 'add',
                'beforeSha256': sha(old) if old else None, 'afterSha256': sha(new),
                'beforeBytes': len(old), 'afterBytes': len(new)})
        patch = output / 'connected-frontend-node-profile.patch'
        patch.write_text(''.join(chunks))
        verification = {'patchApplication': 'not run', 'html': html_report, 'tests': 'not run'}
        with tempfile.TemporaryDirectory(prefix='nabu-node-profile-frontend-check-') as temporary:
            stage = Path(temporary)
            needed = {'package.json', 'public/nabu-core.js', 'tests/vocabulary-map-account.test.mjs',
                      'tests/vocabulary-map-ui.dom.mjs', 'tests/vocabulary-map-interaction.dom.mjs'}
            for name in members:
                if not name.startswith(ZIP_ROOT):
                    continue
                rel = name[len(ZIP_ROOT):]
                if name.endswith('/') or not (rel.startswith('public/vocabulary-map/') or rel in needed
                        or rel in target_files):
                    continue
                destination = stage / rel; destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(z.read(name))
            subprocess.run(['git', 'apply', '--check', str(patch)], cwd=stage, check=True, capture_output=True)
            subprocess.run(['git', 'apply', str(patch)], cwd=stage, check=True, capture_output=True)
            assert all((stage / row['path']).read_bytes() == target_files[row['path']] for row in records)
            verification['patchApplication'] = 'checked, applied, and all resulting bytes verified against reference files'
            for row in records:
                if row['path'].endswith('.mjs'):
                    subprocess.run(['node', '--check', row['path']], cwd=stage, check=True, capture_output=True)
            verification['javascriptSyntax'] = 'passed'
            if args.test:
                assert args.node_modules and args.node_modules.is_dir(), 'Supply an existing dependency directory for controlled DOM tests.'
                (stage / 'node_modules').symlink_to(args.node_modules.resolve(), target_is_directory=True)
                test_paths = [row['path'] for row in records if row['path'].startswith('tests/')]
                test_paths += ['tests/vocabulary-map-account.test.mjs', 'tests/vocabulary-map-ui.dom.mjs',
                               'tests/vocabulary-map-interaction.dom.mjs']
                result = subprocess.run(['node', '--test', '--test-reporter=tap', *test_paths], cwd=stage, capture_output=True, text=True)
                (output / 'VERIFICATION.tap').write_text(result.stdout + result.stderr)
                counts = {name: int(match[1]) for name in ('tests', 'pass', 'fail', 'skipped')
                          if (match := re.search(rf'^# {name} (\d+)$', result.stdout, re.M))}
                verification['tests'] = {'exitCode': result.returncode, **counts,
                    'scope': 'Actual patched modules and both HTML entrypoints in controlled DOM; existing account isolation and interaction tests. No GPU or browser visual claim.'}
                if result.returncode:
                    print(result.stdout + result.stderr)
        manifest = {'schemaVersion': 1, 'status': 'prepared-integration-reference' if args.final else 'draft-source-snapshot',
            'baseline': {'artifact': archive.name, 'sha256': ARCHIVE_SHA, 'sourceFingerprint': SOURCE_FINGERPRINT,
                         'gitAncestry': 'reconstructed connected candidate; no GitHub main ancestry claim'},
            'sourceInputs': source_inputs, 'files': records,
            'sourceTransformations': ['Account HTML preserves account-only entry, notice, no-storage copy, and both disabled profile controls.',
                'Both host HTML files omit the Sites-only /plan link.',
                'Account client preserves the connected baseline libraryBinding validation and libraryGeneration save fence.',
                'Focused tests use the connected public/vocabulary-map paths and the original language registry.'],
            'patch': {'file': patch.name, 'sha256': sha(patch.read_bytes())},
            'verification': verification,
            'deployment': 'Not deployed; this patch preserves the connected Nabu account entrypoint. The hosted Site remains a separate demonstration.'}
        (output / 'PROVENANCE.json').write_text(json.dumps(manifest, indent=2) + '\n')
        print(json.dumps({'output': str(output), 'files': len(records), 'patchBytes': patch.stat().st_size,
                          'verification': verification}, indent=2))
        if args.test and verification['tests']['exitCode']:
            raise SystemExit(verification['tests']['exitCode'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, default=Path('/workspace/scratch/5c4fea452e65/nabu-connected-v1/deliverables/Nabu-Connected-Backend.zip'))
    parser.add_argument('--site', type=Path, default=Path('/workspace/scratch/5c4fea452e65/nabu-vocabulary-3d-site/.sites-checkout'))
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument('--test', action='store_true')
    parser.add_argument('--final', action='store_true')
    parser.add_argument('--node-modules', type=Path)
    build(parser.parse_args())
