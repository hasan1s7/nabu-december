"""Run against a disposable board and a simulated GitHub transport."""
import argparse
import json
from io import BytesIO
from pypdf import PdfReader
import tempfile
import threading
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import server
from test_board import RepositoryFixture


def type_field(page, label, value):
    field = page.get_by_label(label)
    field.click()
    field.press('ControlOrMeta+a')
    field.press_sequentially(value)
    expect(field).to_have_value(value)


def run(chromium):
    with tempfile.TemporaryDirectory() as temp:
        http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        http.board = server.Board(Path(temp) / 'draft.sqlite3')
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        github = RepositoryFixture()
        github.lose_reply = True
        send = server.publish
        try:
            with patch.object(server, 'publish', side_effect=lambda doc, pdf: send(doc, pdf, github)), sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=chromium)
                origin = f'http://127.0.0.1:{http.server_port}'
                page = browser.new_page(viewport={'width': 1250, 'height': 800})
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(origin)
                expect(page.get_by_role('button', name='Make it real, Hasan')).to_be_disabled()
                type_field(page, 'Working title', 'Bridge sketch')
                type_field(page, 'Note for Hasan', 'Return to the exact passage.')
                page.get_by_role('button', name='Clay').click()
                canvas = page.locator('canvas').bounding_box()
                x, y = canvas['x'] + 50, canvas['y'] + 50
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x + 120, y + 80, steps=7)
                page.mouse.up()
                page.get_by_label('Tool', exact=True).select_option('Rectangle')
                page.mouse.move(x + 20, y + 30)
                page.mouse.down()
                page.mouse.move(x + 95, y + 75, steps=3)
                page.mouse.up()
                page.get_by_role('button', name='Undo').click()
                page.get_by_role('button', name='Redo').click()
                expect(page.locator('#status')).to_have_text('Draft saved')
                draft = http.board.load()['doc']
                assert draft['strokes'][0]['color'] == '#d35832' and len(draft['strokes'][0]['points']) > 1
                page.get_by_role('button', name='Add card').click()
                type_field(page, 'Screen card 1', 'Return to the sentence.')
                page.get_by_label('Card type').select_option('Question')
                page.get_by_role('button', name='Add card').click()
                type_field(page, 'Question card 2', 'Should the drawer stay open?')
                page.get_by_label('Status for card 2').select_option('Try next')
                page.get_by_role('button', name='Move up card 2').click()
                expect(page.locator('#status')).to_have_text('Draft saved')
                page.reload()
                expect(page.get_by_label('Question card 1')).to_have_value('Should the drawer stay open?')
                expect(page.get_by_label('Note for Hasan')).to_have_value(draft['note'])
                assert page.locator('footer #submit').count() == 1
                with page.expect_download() as preview:
                    page.get_by_role('button', name='Download PDF').click()
                preview_bytes = Path(preview.value.path()).read_bytes()
                pdf = PdfReader(BytesIO(preview_bytes))
                editable = json.loads(pdf.attachments['workspace.json'][0])
                assert editable == http.board.load()['doc'] and len(editable['strokes']) == 2
                assert editable['cards'][0]['status'] == 'Try next'
                assert len(github.pulls) == 0
                with page.expect_download() as download:
                    page.get_by_role('button', name='Download drawing').click()
                assert Path(download.value.path()).read_bytes().startswith(b'\x89PNG')
                send_button = page.get_by_role('button', name='Make it real, Hasan')
                send_button.click()
                expect(page.locator('#status')).to_contain_text('did not confirm')
                expect(page.locator('#receipt')).to_be_empty()
                send_button.click()
                expect(page.get_by_role('link', name='Open report #1')).to_be_visible()
                page.reload()
                expect(page.get_by_role('link', name='Open report #1')).to_be_visible()
                send_button.click()
                expect(page.locator('#status')).to_have_text('Report sent')
                assert len(github.pulls) == 1
                expect(page.get_by_role('link', name='Open submitted PDF')).to_have_attribute('href', github.pulls[0]['body'].split('](')[1].split(')')[0])
                assert next(iter(github.files.values()))[0] == preview_bytes
                mobile = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
                mobile.goto(origin)
                expect(mobile.get_by_label('Working title')).to_have_value(draft['title'])
                assert mobile.evaluate('document.documentElement.scrollWidth === innerWidth')
                mobile.get_by_role('button', name='Start a new sketch').click()
                mobile.locator('canvas').tap()
                type_field(mobile, 'Note for Hasan', 'Second drawing.')
                expect(mobile.locator('#status')).to_have_text('Draft saved')
                assert http.board.load()['doc']['note'] == 'Second drawing.'
                page.bring_to_front()
                type_field(page, 'Note for Hasan', 'Older tab edit.')
                try:
                    expect(page.get_by_role('button', name='Make it real, Hasan')).to_be_disabled()
                except AssertionError:
                    print('Conflict diagnostics', http.board.load(), page.evaluate("({revision,dirty,conflict, draft, text:document.querySelector('#status').textContent, note:document.querySelector('#note').value, hidden:document.hidden})"), errors, flush=True)
                    raise
                with page.expect_download() as backup:
                    page.get_by_role('button', name='Download my copy and open saved board').click()
                assert json.loads(Path(backup.value.path()).read_text())['note'] == 'Older tab edit.'
                expect(page.get_by_label('Note for Hasan')).to_have_value('Second drawing.')
                mobile.bring_to_front()
                mobile.get_by_role('button', name='Make it real, Hasan').click()
                expect(mobile.get_by_role('link', name='Open report #2')).to_be_visible()
                assert len(github.pulls) == 2 and not errors
                browser.close()
        finally:
            http.shutdown()
            http.server_close()
            thread.join()
    print('PASS desktop and touch: sketch, card order and status, PDF preview matches submitted bytes, retry, reload and conflict recovery.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--chromium', default=None)
    run(parser.parse_args().chromium)
