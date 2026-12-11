"""Render the public field notes against the matching engagement-map source revision."""
import argparse
from html import escape
import importlib.util
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent


def questions_html(register):
    sources = {s['id']:s for s in register['sources']}
    parts = []
    for phase in register['phases']:
        questions = [q for q in register['questions'] if q['phase'] == phase['id']]
        parts.append(f'<details class="fold"><summary>{escape(phase["label"])}</summary><p>{escape(phase["decision"])}</p>')
        for item in questions:
            title = item['question']
            if item['id'] == 'Q05':
                title = 'Can a first-time reader follow the graph?'
            trail = ', '.join(item['dependsOn'])
            dependencies = ' · follows ' + escape(trail) if trail else ''
            refs = ' '.join('<a href="#ref-'+escape(ref)+'">'+escape(sources[ref]['title'].split(',')[0])+'</a>' for ref in item['sources'])
            parts.append('<article class="qrow" id="'+escape(item['id'])+'"><small>'+escape(item['id'])+dependencies+'</small><h3>'+escape(title)+'</h3><p>'+escape(item['decision'])+'</p><p class="quiet">'+escape(item['when'])+' '+escape(item['check'])+'</p>'+('<p class="refs">'+refs+'</p>' if refs else '')+'</article>')
        parts.append('</details>')
    parts.append('<details class="fold"><summary>Six cue conditions</summary>')
    for case in register['hintCases']:
        parts.append('<article class="qrow"><h3>'+escape(case['label'])+'</h3><p>'+escape(case['prompt'])+'</p><p class="quiet">'+escape(case['interpretation'])+'</p></article>')
    parts.append('</details><details class="fold"><summary>Literature</summary><ul class="literature">')
    for source in register['sources']:
        parts.append('<li id="ref-'+escape(source['id'])+'"><p>'+escape(source['finding'])+'</p><a href="'+escape(source['url'],quote=True)+'">'+escape(source['title'])+'</a></li>')
    parts.append('</ul></details>')
    return ''.join(parts)


def build(lab, destination):
    spec = importlib.util.spec_from_file_location('reader', lab/'build_reader.py')
    renderer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(renderer)
    catalogue = json.loads((lab/'data/catalog.json').read_text(encoding='utf-8'))
    register = json.loads((lab/'research/questions.json').read_text(encoding='utf-8'))
    records = json.loads((lab/'research/replays/baseline.json').read_text(encoding='utf-8'))
    template = (HERE/'notes.template.html').read_text(encoding='utf-8')
    original = (lab/'reader.template.html').read_text(encoding='utf-8')
    editor = re.search(r'<main id="editor".*?</main>',original,re.S).group(0)
    editor = editor.replace('Place the original roles beside the visual override in the exported revision.','Changes apply to this copy.')
    public_rows = [
        {k:v for k,v in row.items() if k not in ('implementation','termSpecific')}
        for row in catalogue['rows']
    ]
    safe_data = {'revision':catalogue['revision'],'rows':public_rows}
    arms = {a['id']:a['final'] for a in records['synthetic']['arms']}
    fixed, history = arms['fixed'], arms['history']
    estimate = records['synthetic']['contrast']
    def signed(n):
        return f'{100*n:+.2f}'.replace('-','−')
    replacements = {
        '__ROWS__':''.join(renderer.rowhtml(r) for r in renderer.order(public_rows)),
        '__PLANE__':renderer.figure(public_rows,True),
        '__LINE__':renderer.figure(public_rows,False),
        '__QUESTIONS__':questions_html(register),
        '__EDITOR__':editor,
        '__DATA__':json.dumps(safe_data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c'),
        '__SCRIPT__':(lab/'reader.js').read_text(encoding='utf-8'),
        '__N__':str(len(public_rows)), '__FAMILIES__':str(catalogue['source']['familyCount']),
        '__TURNS__':str(sum(x['positionKind'] in ('task','example') for x in public_rows)),
        '__MARKERS__':str(sum(x['positionKind'] not in ('task','example') for x in public_rows)),
        '__OMNI__':str(records['omni']['participants']), '__ZERR__':str(records['zerr']['participants']),
        '__HOURS__':f"{records['zerr']['mean_delay_hours']:.1f}",
        '__SIM__':str(records['synthetic']['n']), '__DAYS__':str(records['synthetic']['days']),
        '__FIXED__':f"{fixed['correct']:,}", '__HISTORY__':f"{history['correct']:,}",
        '__SCORED__':f"{history['scored']:,}", '__OFFERED__':f"{history['offered']:,}",
        '__MISSING__':f"{history['offered']-history['scored']:,}",
        '__DELTA__':signed(estimate['difference']), '__LO__':signed(estimate['low']),
        '__HI__':signed(estimate['high'])
    }
    for key, val in replacements.items():
        template = template.replace(key,val)
    if re.search(r'__\w{2,}__',template):
        raise ValueError('Unresolved template field')
    if re.search(r'Patrick|Hasan|FIFA|nabu-december|/workspace/|/mnt/data/',template,re.I):
        raise ValueError('Private source material needs a public version')
    destination.parent.mkdir(parents=True,exist_ok=True)
    destination.write_text(template,encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lab',type=Path,default=HERE.parent)
    parser.add_argument('--out',type=Path,default=HERE/'notes.html')
    args=parser.parse_args()
    build(args.lab,args.out)
