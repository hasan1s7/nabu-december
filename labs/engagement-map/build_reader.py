"""Build Patrick's standalone read-through from the versioned Bank and research register."""
import argparse
from collections import Counter
from html import escape
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
GREEN = '#8dd9bf'
GOLD = '#edbd82'
MUTED = '#a9c4b8'
LINE = '#4b6861'

def safe(value):
    return escape(str(value),quote=True)

def text(x,y,label,size=13,align='start',color=MUTED):
    return f'<text x="{x}" y="{y}" fill="{color}" font-family="system-ui,Arial,sans-serif" font-size="{size}" text-anchor="{align}">{safe(label)}</text>'

def line(x1,y1,x2,y2,dashed=False):
    return f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{LINE}" stroke-width="1"'+(' stroke-dasharray="3 4"' if dashed else '')+'/>'

def order(rows):
    return sorted(rows,key=lambda r:(r['positionKind'] in ('unresolved-marker','workflow-marker'),r['position'],r['order'],r['id']))

def line_extra(rows):
    counts=Counter(r['position'] for r in rows if r['positionKind'] not in ('workflow-marker','unresolved-marker'))
    return max(0,max(counts.values(),default=0)-23)*6

def place(rows,plane):
    xy={}
    taken=[]
    seq=Counter()
    extra=line_extra(rows) if not plane else 0
    outside_index=0
    n_out=sum(r['positionKind'] in ('workflow-marker','unresolved-marker') for r in rows)
    for r in order(rows):
        if plane:
            rx=38+r['x']*3.64
            ry=38+r['y']*1.86
            for step in range(2000):
                rad=2.8*math.sqrt(step)
                a=step*2.39996323
                x=max(22,min(418,rx+rad*math.cos(a)));y=max(30,min(230,ry+rad*math.sin(a)))
                if all((x-a)**2+(y-b)**2>=54 for a,b in taken):
                    break
            taken.append((x,y))
        else:
            x=38+3.64*r['position']
            kind=r['positionKind']
            lane='outside' if kind in ('workflow-marker','unresolved-marker') else 'turn'
            key=(lane,r['position'])
            k=seq[key];seq[key]+=1
            if lane=='outside':
                # Administrative entries and unknown children have no language-demand coordinate.
                x=38+outside_index*min(11,350/max(1,n_out-1));y=235+extra
                outside_index+=1
            else:
                y=166+extra-k*6
        xy[r['id']]=(round(x,2),round(y,2))
    return xy

def figure(rows,plane):
    xy=place(rows,plane)
    title='Four-channel exercise map' if plane else 'Exercise positions from consumption to production'
    body=''
    extra=0 if plane else line_extra(rows)
    if plane:
        body+=line(50,40,390,222,True)+line(390,40,50,222,True)
        body+=text(20,23,'Reading',14,'start',GREEN)+text(420,23,'Writing',14,'end',GOLD)
        body+=text(20,250,'Listening',14,'start',GREEN)+text(420,250,'Speaking',14,'end',GOLD)
    else:
        body+=f'<g class="axis-baseline" transform="translate(0 {extra})">'+line(38,175,402,175)
        for n in [0,25,50,75,100]:
            x=38+n*3.64
            body+=line(x,173,x,180)+text(x,197,str(n),12,'middle',GOLD if n==100 else MUTED)
        body+=text(38,222,'Outside language turns',11)+'</g>'
        body+=text(38,26,'Consume',14,'start',GREEN)+text(402,26,'Produce',14,'end',GOLD)
    for row in order(rows):
        x,y=xy[row['id']];kind=row['positionKind'];selected=row['id']=='dictation'
        hollow=row['status']!='defined'
        fill='#173c39' if hollow else GREEN
        ink=GOLD if selected else MUTED if kind.endswith('marker') else GREEN
        body+=f'<circle class="bank-point" data-id="{safe(row["id"])}" cx="{x}" cy="{y}" r="{3 if selected else 2.5}" fill="{fill}" stroke="{ink}" stroke-width="1"><title>{safe(row["label"])}</title></circle>'
        if kind.endswith('marker'):
            body+=f'<path d="M{x-3.5} {y}l3.5 -3.5 3.5 3.5 -3.5 3.5Z" fill="none" stroke="{MUTED}" stroke-width="1"/>'
    dx,dy=xy['dictation']
    tx=161 if dx>=210 else 315
    ty=51 if plane else 58
    body+=f'<circle cx="{dx}" cy="{dy}" r="6.5" fill="none" stroke="{GOLD}" stroke-width="1.6"/>'
    body+=f'<path d="M{dx} {dy-7} L{tx} {ty+7}" fill="none" stroke="{GOLD}"/>'
    body+=text(tx,ty,'Dictation',13,'middle',GOLD)
    return f'<svg class="chartsvg" viewBox="0 0 440 {261+extra}" role="img" aria-label="{safe(title)}">{body}</svg>'

def channel(roles):
    return ' + '.join(k.capitalize() for k,v in roles.items() if v>0) or '—'

def badge(r):
    if r['positionKind']=='workflow-marker':return 'Support','Workflow'
    if r['positionKind']=='unresolved-marker':return 'Open','Child task unknown'
    note={'defined':'Specified turn','conditional':'Depends on prompt','format-dependent':'Example turn'}[r['status']]
    a,b=r['range'];return str(r['position']),note+(f' · {a}–{b}' if a!=b else '')

def rowhtml(r):
    pos,status=badge(r)
    return '<tr data-id="'+safe(r['id'])+'"><td><span class="pos">'+safe(pos)+'</span><small>'+safe(status)+'</small></td><td><strong>'+safe(r['label'])+'</strong><span class="desc">'+safe(r['description'])+'</span></td><td>'+safe(channel(r['cueRoles']))+' → '+safe(channel(r['responseRoles']))+'</td><td>'+safe(r['reason'])+'</td></tr>'

def register(q):
    out=[]
    source_index={s['id']:s for s in q['sources']}
    for p in q['phases']:
        out.append('<section class="phase"><h3>'+safe(p['label'])+'</h3><p class="bodycopy">'+safe(p['decision'])+'</p>')
        for item in q['questions']:
            if item['phase']!=p['id']:continue
            after=', '.join(item['dependsOn'])
            trace=safe(item['id'])+(' · follows '+safe(after) if after else '')
            refs=' '.join('<a href="#ref-'+safe(s)+'">'+safe(source_index[s]['title'].split(',')[0])+'</a>' for s in item['sources'])
            out.append('<div class="qrow" id="'+safe(item['id'])+'"><div class="label">'+trace+'</div><b>'+safe(item['question'])+'</b><p class="decision">'+safe(item['decision'])+'</p><p>'+safe(item['when'])+' '+safe(item['check'])+'</p>'+(('<p>'+refs+'</p>') if refs else '')+'</div>')
        if p['id']=='measure':
            out.append('<h3 style="margin-top:18px">What did the visual hint give away?</h3>')
            for item in q['hintCases']:
                out.append('<p class="hintcase"><b>'+safe(item['label'])+'.</b> '+safe(item['prompt'])+' '+safe(item['interpretation'])+'</p>')
        out.append('</section>')
    out.append('<section class="phase"><h3>Research behind the questions</h3><ul class="refs">')
    for item in q['sources']:
        if not item['url'].startswith(('https://','http://')):raise ValueError('Invalid literature URL')
        out.append('<li id="ref-'+safe(item['id'])+'">'+safe(item['finding'])+' <a href="'+safe(item['url'])+'">'+safe(item['title'])+'</a></li>')
    return ''.join(out)+'</ul></section>'

def build(catalog,questions,dest):
    c=json.loads(catalog.read_text()); q=json.loads(questions.read_text())
    rows=c['rows']
    tpl=(HERE/'reader.template.html').read_text()
    source=(HERE/'reader.js').read_text()
    anchors='<p class="bodycopy" style="margin-top:16px"><strong>Editorial anchors.</strong> '+' · '.join(str(a['position'])+' '+safe(a['label']).lower() for a in c['axis']['anchors'])+'. These placements can change when an exercise changes.</p>'
    tpl=tpl.replace('<p class="legend">',anchors+'<p class="legend">')
    replacements={'__DATA__':json.dumps(c,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c'),'__SCRIPT__':source,'__COUNT__':str(len(rows)),'__ROWS__':''.join(rowhtml(r) for r in order(rows)),'__QUESTIONS__':register(q),'__PLANE__':figure(rows,True),'__SPECTRUM__':figure(rows,False)}
    for k,v in replacements.items():
        tpl=tpl.replace(k,v)
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(tpl,encoding='utf-8')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--catalog',type=Path,default=HERE/'data/catalog.json')
    p.add_argument('--questions',type=Path,default=HERE/'research/questions.json')
    p.add_argument('--out',type=Path,default=HERE/'Nabu-Consume-Produce.html')
    a=p.parse_args();build(a.catalog,a.questions,a.out)
