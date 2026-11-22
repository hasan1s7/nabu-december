#!/usr/bin/env python3
"""Actual Chromium + launcher + restart checks on disposable local records.

No existing database/profile is used. No external/provider requests are allowed.
This records the actual host OS, never claiming Windows acceptance on Linux.
Exit 2 means an unavailable browser capability; it is not acceptance or a UI failure.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import platform
import socket
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit
import uuid

import httpx
from playwright.sync_api import Error as PlaywrightError, sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_identity import installation_id, runtime_identity, source_files


BROWSER_CHECKS = (
    'guestExplicitImportPersists', 'mainRegistrationAndPrivateRecoveryDisplay',
    'sharedAccountAndNoImplicitGuestUpload', 'explicitAccountImportAndManualMarkSaved',
    'diagnosticDownloadRedactedAndMatched', 'stoppedServerKeepsPendingWorkAndNoFalseSaved',
    'sameOriginRestartPreservesSessionAndReconcilesPendingOnce',
    'lexaRecoveryAndReloginPreserveLibrary', 'noBrowserJavaScriptErrors',
)


def browser_block_reason(message):
    """Recognize unavailable host capabilities, never convert UI assertions to skips."""
    if 'process_singleton_posix.cc' in message and 'socket() failed: Operation not permitted' in message:
        return 'host-denied-browser-socket'
    if "Executable doesn't exist" in message or "executable doesn't exist" in message:
        return 'browser-executable-unavailable'
    if 'error while loading shared libraries' in message or 'Host system is missing dependencies' in message:
        return 'browser-system-dependencies-unavailable'
    return None


class BrowserUnavailable(RuntimeError):
    def __init__(self, reason, detail):
        super().__init__(detail)
        self.reason = reason


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--chromium', default='/usr/bin/chromium')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Use a new output directory; preserve earlier evidence.')
    args.output.mkdir(parents=True)
    before = source_files(ROOT)
    evidence = {'schemaVersion': 1, 'status': 'failed', 'browserAcceptance': 'unperformed',
                'checkedAt': datetime.now(timezone.utc).isoformat(),
                'platform': platform.platform(), 'python': platform.python_version(),
                'build': runtime_identity(ROOT), 'checks': {}, 'windowsAcceptance': False,
                'externalProviderCalls': 0, 'realUserData': False, 'desktopAlphaAccepted': False}
    evidence['installationId'] = installation_id(ROOT)
    process = None
    failure = None
    checks = evidence['checks']
    with tempfile.TemporaryDirectory(prefix='nabu-desktop-browser-') as temporary:
        directory = Path(temporary)
        with socket.socket() as bound:
            bound.bind(('127.0.0.1', 0))
            port = bound.getsockname()[1]
        origin = f'http://127.0.0.1:{port}'
        environment = {k: v for k, v in os.environ.items() if k in {'PATH','LANG','SYSTEMROOT','WINDIR','TEMP','TMP'}}
        environment.update(NABU_DB=str(directory/'fixture.sqlite3'), NABU_BACKUP_ENABLED='false',
                           NABU_LEXA_PROVIDER='disabled', NABU_INVITE_CODE='', NABU_OPEN_SIGNUP='true',
                           DEEPL_API_KEY='', ELEVENLABS_API_KEY='', NABU_LEXA_ANTHROPIC_API_KEY='')
        command = [sys.executable, str(ROOT/'start_local.py'), '--ready', '--no-browser', '--port', str(port)]
        evidence['command'] = [str(x) for x in command]

        def stop():
            nonlocal process
            if process is not None:
                process.terminate()
                try: process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill(); process.wait(timeout=5)
                process = None

        with (args.output/'launcher.log').open('wb') as log:
            def start():
                nonlocal process
                process = subprocess.Popen(command, cwd=ROOT, env=environment, stdout=log, stderr=subprocess.STDOUT)
                with httpx.Client(base_url=origin, trust_env=False, timeout=1) as client:
                    until = time.monotonic()+30
                    while time.monotonic()<until:
                        if process.poll() is not None:
                            raise RuntimeError('Disposable launcher stopped before readiness; inspect launcher.log.')
                        try:
                            result = client.get('/api/health')
                            if result.status_code == 200:
                                health = result.json()
                                if health.get('service') != 'nabu' or health.get('installationId') != evidence['installationId']:
                                    raise RuntimeError('Readiness reached a different service or installation; no browser acceptance was attempted against it.')
                                build = health.get('build', {})
                                if build.get('integrityStatus') != 'matched' or any(
                                    build.get(key) != evidence['build'].get(key)
                                    for key in ('buildId', 'sourceFingerprint', 'sourceCommit')
                                ):
                                    raise RuntimeError('Readiness build does not match this source and manifest. Regenerate the identity before acceptance.')
                                if not isinstance(health.get('instanceId'), str) or not health['instanceId']:
                                    raise RuntimeError('Readiness did not identify the running server instance.')
                                return health
                        except httpx.HTTPError: pass
                        time.sleep(.1)
                raise RuntimeError('Disposable launcher did not become ready.')

            try:
                first = start()
                evidence['firstInstanceId'] = first['instanceId']
                checks['launcherIdentifiedExactBuildAndInstallation'] = True
                with sync_playwright() as play:
                    try:
                        browser = play.chromium.launch(executable_path=args.chromium, headless=True, args=['--no-sandbox'])
                    except PlaywrightError as error:
                        reason = browser_block_reason(str(error))
                        if reason:
                            raise BrowserUnavailable(reason, str(error)) from error
                        raise
                    evidence['browserAcceptance'] = 'running'
                    evidence['chromium'] = browser.version
                    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce', accept_downloads=True)
                    context.route('**/*', lambda route: route.continue_() if urlsplit(route.request.url).netloc==urlsplit(origin).netloc else route.abort())
                    errors = []
                    def observe_page(observed):
                        observed.on('pageerror', lambda error: errors.append({'page': urlsplit(observed.url).path, 'error': str(error)}))
                        # The restart scenario deliberately reloads a durable pending draft.
                        observed.on('dialog', lambda dialog: dialog.accept() if dialog.type == 'beforeunload' else dialog.dismiss())
                    context.on('page', observe_page)
                    page = context.new_page()
                    page.set_default_timeout(15000)
                    handle = 'desktop_'+uuid.uuid4().hex[:8]
                    password = 'Disposable browser password 42!'
                    replacement = 'Recovered browser password 73!'
                    fixture = {'v': 3, 'sys': 'en', 'view': 'library', 'texts': [{
                        'id': 'guest-arabic-fixture', 'title': 'Synthetic Arabic source',
                        'language': 'Arabic', 'lang': 'ar', 'text': 'أقرأُ وأفهمُ.\nأقرأُ مرةً أخرى.',
                        'gloss': {}, 'status': {}, 'lines': {}, 'notes': {'أقرأُ': 'Synthetic private note'},
                        'tags': [], 'added': 0, 'opened': 0}]}

                    def ready():
                        page.wait_for_function('() => window.NabuLexa')
                        page.evaluate('() => NabuLexa.ready')

                    def import_file():
                        page.locator('[data-nabu="account"]').click()
                        page.locator('#nabu-import-file').set_input_files({'name': 'synthetic.json','mimeType': 'application/json','buffer': json.dumps(fixture,ensure_ascii=False).encode()})
                        expect(page.locator('#nabu-confirm-import')).to_be_visible()

                    page.goto(origin+'/lexa', wait_until='networkidle'); ready()
                    guest_before = page.evaluate('() => NabuLexa.snapshot()')
                    import_file()
                    assert page.evaluate('() => NabuLexa.snapshot()') == guest_before
                    page.locator('#nabu-confirm-import').click()
                    page.wait_for_function('(count) => NabuLexa.snapshot().texts.length === count', arg=len(guest_before['texts'])+1)
                    expect(page.locator('#nabu-dialog')).to_be_hidden()
                    # Guest writes are synchronous browser storage, not account flushes.
                    guest_original = page.evaluate('() => localStorage.getItem("nabu-lexa:guest-v1")')
                    assert isinstance(guest_original, str) and guest_original
                    guest_saved = json.loads(guest_original)
                    assert guest_saved['texts'][:-1] == guest_before['texts']
                    assert guest_saved['texts'][-1]['text'] == fixture['texts'][0]['text']
                    assert guest_saved['texts'][-1]['notes'] == fixture['texts'][0]['notes']
                    checks['guestExplicitImportPersists'] = True

                    page.goto(origin+'/friends', wait_until='networkidle')
                    page.locator('[data-action="auth"][data-mode="register"]').click()
                    page.locator('#auth-handle').fill(handle)
                    page.locator('#auth-password').fill('short')
                    assert page.locator('#auth-password').evaluate('(el) => !el.checkValidity()')
                    page.locator('#auth-password').fill(password)
                    page.locator('#auth-form button[type="submit"]').click()
                    expect(page.locator('#recovery-code')).to_be_visible()
                    recovery = page.locator('#recovery-code').input_value()
                    assert len(recovery)>=20
                    page.locator('#modal [data-action="close-modal"]').first.click()
                    checks['mainRegistrationAndPrivateRecoveryDisplay'] = True

                    page.goto(origin+'/lexa', wait_until='networkidle'); ready()
                    assert page.evaluate('() => NabuLexa.client.session.user.handle') == handle
                    assert page.evaluate('() => NabuLexa.snapshot().texts.length') == 0
                    assert page.evaluate('() => localStorage.getItem("nabu-lexa:guest-v1")') == guest_original
                    checks['sharedAccountAndNoImplicitGuestUpload'] = True
                    import_file()
                    assert page.evaluate('() => NabuLexa.snapshot().texts.length') == 0
                    page.locator('#nabu-confirm-import').click()
                    page.wait_for_function('() => NabuLexa.snapshot().texts.length === 1')
                    expect(page.locator('#nabu-dialog')).to_be_hidden()
                    page.evaluate('() => NabuLexa.flush()')
                    source_id = page.evaluate('() => NabuLexa.snapshot().texts[0].id')
                    page.locator('[data-open="'+source_id+'"]').click()
                    page.locator('#sheet .t').first.click()
                    expect(page.locator('#card [data-nabu="term"]')).to_be_disabled()
                    expect(page.locator('#nabu-source')).to_contain_text('Provider unavailable')
                    page.locator('#cardf [data-act="status"][data-v="2"]').click()
                    page.evaluate('() => NabuLexa.flush()')
                    assert 2 in page.evaluate('() => Object.values(NabuLexa.source().status)')
                    checks['explicitAccountImportAndManualMarkSaved'] = True

                    diagnostics = context.new_page()
                    diagnostics.goto(origin+'/nabu-diagnostics.html',wait_until='networkidle')
                    expect(diagnostics.locator('#diagnostics-status')).to_contain_text('served frontend manifest and running server match')
                    expect(diagnostics.locator('#account-state')).to_contain_text('Signed in on this server')
                    with diagnostics.expect_download() as event:
                        diagnostics.locator('#download-diagnostics').click()
                    report = json.loads(Path(event.value.path()).read_text())
                    assert report['identityMatched'] is True
                    assert report['installationId']==first['installationId'] and report['instanceId']==first['instanceId']
                    assert report['providers']['readerHelp']['configured'] is False
                    assert all(secret not in json.dumps(report,ensure_ascii=False) for secret in (password,replacement,recovery,handle,fixture['texts'][0]['text'],'Synthetic private note',str(directory)))
                    checks['diagnosticDownloadRedactedAndMatched'] = True

                    stop()
                    page.locator('#cardf [data-act="status"][data-v="1"]').click()
                    page.wait_for_function('() => NabuLexa.client.paused && !NabuLexa.client.running && !!NabuLexa.client.read(NabuLexa.client.key("pending-state"))')
                    pending = page.evaluate('() => NabuLexa.client.read(NabuLexa.client.key("pending-state"))')
                    assert 'Saved to this account' not in page.locator('#nabu-bar').inner_text()
                    diagnostics.locator('#refresh-diagnostics').click()
                    expect(diagnostics.locator('#diagnostics-status')).to_contain_text('account server is unavailable')
                    offline_report=json.loads(diagnostics.locator('#report-preview').text_content())
                    assert offline_report['connection']['accountState']=='unavailable'
                    checks['stoppedServerKeepsPendingWorkAndNoFalseSaved'] = True

                    second = start()
                    assert second['installationId']==first['installationId']
                    assert second['instanceId']!=first['instanceId']
                    evidence['restartInstanceId'] = second['instanceId']
                    page.reload(wait_until='networkidle'); ready()
                    assert page.evaluate('() => NabuLexa.client.session.user.handle') == handle
                    page.locator('[data-nabu="account"]').click()
                    retry = page.locator('[data-nabu="retry"]')
                    expect(retry).to_be_visible()
                    retry.click()
                    expect(page.locator('#nabu-dialog')).to_be_hidden()
                    page.wait_for_function('() => !NabuLexa.client.paused && !NabuLexa.client.running && !NabuLexa.client.desired && !NabuLexa.client.read(NabuLexa.client.key("pending-state"))')
                    state = page.evaluate('() => NabuLexa.client.request("/api/lexa/state")')
                    assert state['revision'] == pending['expectedRevision']+1
                    assert len(state['state']['texts'])==1
                    assert 1 in state['state']['texts'][0]['status'].values()
                    checks['sameOriginRestartPreservesSessionAndReconcilesPendingOnce'] = True

                    page.goto(origin+'/lexa',wait_until='networkidle'); ready()
                    page.locator('[data-nabu="account"]').click()
                    page.locator('[data-nabu="logout"]').click()
                    page.wait_for_function('() => !NabuLexa.client.session.user')
                    expect(page.locator('#nabu-dialog')).to_be_hidden()
                    page.wait_for_function('(count) => NabuLexa.snapshot().texts.length === count', arg=len(guest_saved['texts']))
                    assert page.evaluate('() => localStorage.getItem("nabu-lexa:guest-v1")') == guest_original
                    page.locator('[data-nabu="account"]').click()
                    page.locator('[data-nabu="recover-account"]').click()
                    page.locator('#nabu-recover [name="handle"]').fill(handle)
                    page.locator('#nabu-recover [name="code"]').fill(recovery)
                    page.locator('#nabu-recover [name="password"]').fill(replacement)
                    page.locator('#nabu-recover button[type="submit"]').click()
                    expect(page.locator('#nabu-recovery-code')).to_be_visible()
                    new_recovery = page.locator('#nabu-recovery-code').inner_text()
                    assert len(new_recovery)>=20 and new_recovery!=recovery
                    page.locator('[data-nabu="close"]').last.click()
                    page.locator('[data-nabu="account"]').click()
                    page.locator('#nabu-auth [name="handle"]').fill(handle)
                    page.locator('#nabu-auth [name="password"]').fill(replacement)
                    page.locator('#nabu-auth button[type="submit"]').click()
                    page.wait_for_function('(handle) => NabuLexa.client.session.user?.handle === handle && NabuLexa.snapshot().texts.length === 1', arg=handle)
                    expect(page.locator('#nabu-dialog')).to_be_hidden()
                    expect(page.locator('#nabu-bar')).to_contain_text('Saved to this account')
                    recovered = page.evaluate('() => NabuLexa.snapshot().texts[0]')
                    assert recovered['id']==source_id and recovered['text']==fixture['texts'][0]['text']
                    assert recovered['notes']==fixture['texts'][0]['notes'] and 1 in recovered['status'].values()
                    checks['lexaRecoveryAndReloginPreserveLibrary'] = True
                    assert errors==[],errors
                    checks['noBrowserJavaScriptErrors'] = True
                    context.close(); browser.close()
                evidence['status']='passed'
                evidence['browserAcceptance']='passed'
            except BrowserUnavailable as error:
                evidence['status']='blocked'
                evidence['browserAcceptance']='blocked'
                evidence['blockingReason']={
                    'capability':'chromium-ui-automation', 'code':error.reason,
                    'message':'The host could not start Chromium. No browser UI assertions ran.',
                    'nextAction':'Run this unchanged harness on a host that supports Chromium and retain a new evidence directory. Native Windows acceptance remains separate.',
                    'evidence':'browser-launch.log',
                }
                (args.output/'browser-launch.log').write_text(str(error)+'\n')
            except Exception as error:
                failure=error
                evidence['failure']=str(error)
                if evidence['browserAcceptance']=='running':
                    evidence['browserAcceptance']='failed'
            finally:
                stop()
    evidence['sourceUnchangedDuringRun']=before==source_files(ROOT)
    if not evidence['sourceUnchangedDuringRun']:
        evidence['status']='failed'; evidence['failure']='Source changed during acceptance.'
    evidence['unperformedBrowserChecks']=[name for name in BROWSER_CHECKS if not checks.get(name)]
    (args.output/'results.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'status':evidence['status'],'checks':checks,'output':str(args.output)}))
    if failure: raise failure
    return 0 if evidence['status']=='passed' else 2 if evidence['status']=='blocked' else 1


if __name__=='__main__':
    raise SystemExit(main())
