"""Render one immutable sandbox snapshot as a printable PDF with its editable source."""
import io
import json
import os
from html import escape

from playwright.sync_api import sync_playwright
from pypdf import PdfReader, PdfWriter

STYLE = """
@page { size: A4; margin: 16mm 18mm 18mm;
  @bottom-left {content: "Nabu  /  Design studio"; font: 9pt sans-serif; color: #476258}
  @bottom-right {content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #476258}
}
* { box-sizing: border-box }
body { margin:0; color:#163c32; font:11pt/1.42 "Noto Sans",sans-serif; }
header { border-top:4pt solid #255644; padding-top:10pt; color:#456458; font-size:10pt }
h1 { font: 32pt/1.12 Georgia,"Noto Serif",serif; margin:10pt 0 12pt; overflow-wrap:anywhere; }
h2 { font: 20pt Georgia,"Noto Serif",serif; margin:12pt 0 4pt; break-after:avoid }
p { margin:0; white-space:pre-wrap; overflow-wrap:anywhere }
svg { display:block; width:100%; height:auto; border:1px solid #bdcbbf; }
figure { margin:0; break-inside:avoid }

.card-title { font-weight:bold; color:#285643; margin:7pt 0 2pt; break-after:avoid }
"""

def render_pdf(doc, drawing):
    title = doc['title'].strip() or 'Untitled workspace'
    blocks = ['<!doctype html><html lang="en"><meta charset="utf-8">',
              '<title>' + escape(title) + '</title><style>' + STYLE + '</style>',
              '<header>Nabu &nbsp;/&nbsp; Patrick’s sandbox</header><h1 dir="auto">' + escape(title) + '</h1>']
    if doc['strokes']:
        blocks.append('<figure><h2>Whiteboard</h2>' + drawing + '</figure>')
    if doc['note']:
        blocks.append('<h2>Note for Hasan</h2><p dir="auto">' + escape(doc['note']) + '</p>')
    if doc.get('cards'):
        blocks.append('<h2>Idea cards</h2>')
        for index, card in enumerate(doc['cards'], 1):
            blocks.extend([f'<div class="card-title">{index}. {escape(card["kind"])} · {escape(card["status"])}</div>',
                           '<p dir="auto">' + escape(card['text']) + '</p>'])
    blocks.append('</html>')

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('NABU_PDF_CHROMIUM') or None)
        try:
            page = browser.new_page(java_script_enabled=False, offline=True)
            page.set_content(''.join(blocks), wait_until='load')
            page.evaluate('document.fonts.ready')
            printed = page.pdf(prefer_css_page_size=True, print_background=True)
        finally:
            browser.close()

    pdf = PdfWriter()
    pdf.append(PdfReader(io.BytesIO(printed)), import_outline=False)
    pdf.add_metadata({'/Title': title, '/Creator': 'Nabu Design Studio'})
    pdf.add_attachment('workspace.json', json.dumps(doc, sort_keys=True, ensure_ascii=False).encode())
    result = io.BytesIO()
    pdf.write(result)
    return result.getvalue()
