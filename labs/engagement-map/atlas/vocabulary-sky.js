(() => {
'use strict';
const host=document.getElementById('vocabulary-sky');
if(!host)return;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const palettes=['#a9d9bd','#dfc48a','#a4c7df','#c7b9e2','#e6a48e','#b0c88b'];
host.innerHTML='<div class="vsky-top"><div><div class="vsky-kicker">THE LEXICAL UNIVERSE</div><h2>The vocabulary sky</h2><p>Every star is a real entry in Nabu’s vocabulary catalog. Tap a word to see its languages.</p></div><a class="vsky-link" href="https://nabu-vocabulary-map-1128.workspace-490678.chatgpt.site/index.html">Open the full 3D map ↗</a><a class="vsky-link" href="./night-sky.html">Yesterday’s night sky ↗</a></div><div class="vsky-controls"><input type="search" id="vsky-search" aria-label="Find a word in any language" placeholder="Find a word · run, merci, 水…"><button type="button" data-vzoom="0.8" aria-label="Zoom vocabulary out">−</button><button type="button" data-vzoom="1.25" aria-label="Zoom vocabulary in">+</button><button type="button" data-vzoom="reset" aria-label="Reset vocabulary view">⌖</button></div><div id="vsky-results" class="vsky-results" aria-live="polite"></div><svg id="vsky-map" viewBox="0 0 760 390" role="group" aria-label="Interactive vocabulary stars grouped by catalog category"></svg><p id="vsky-status" class="vsky-status" role="status">Loading Nabu’s vocabulary catalog…</p><div id="vsky-inspect" class="vsky-inspect"></div><div class="vsky-footer"><a href="./">Exercise planets ↗</a> · <a href="./routes.html">Journey planner ↗</a> · <a href="./night-sky.html">Original night-sky views ↗</a> · <a href="https://nabu-vocabulary-map-1128.workspace-490678.chatgpt.site/index.html">Full 3D vocabulary map ↗</a><br><small>Positions are schematic category clusters, not a learned embedding projection. Lines show authored catalog bridges, not measured skill.</small></div>';
const $=id=>document.getElementById(id),svg=$('vsky-map');
let data,points=new Map(),byId=new Map(),chosen=null,zoom=1,cx=380,cy=195;
function camera(){const w=760/zoom,h=390/zoom;cx=Math.max(w/2,Math.min(760-w/2,cx));cy=Math.max(h/2,Math.min(390-h/2,cy));svg.setAttribute('viewBox',[cx-w/2,cy-h/2,w,h].join(' '));}
host.querySelectorAll('[data-vzoom]').forEach(b=>b.onclick=()=>{const z=b.dataset.vzoom;if(z==='reset'){zoom=1;cx=380;cy=195}else zoom=Math.max(1,Math.min(5,zoom*Number(z)));camera()});
function layout(){
  const categories=Object.keys(data.categories),groups=new Map(categories.map(k=>[k,[]]));for(const r of data.rows){if(!groups.has(r[3]))groups.set(r[3],[]);groups.get(r[3]).push(r)}
  let ci=0;for(const [cat,rows] of groups){const ring=ci<12?0:1,j=ring?ci-12:ci,n=ring?groups.size-12:12,a=j/n*Math.PI*2-1.57,rad=ring?1:.52;const x=380+Math.cos(a)*303*rad,y=195+Math.sin(a)*143*rad,color=palettes[ci%palettes.length];for(let k=0;k<rows.length;k++){const r=rows[k],theta=k*2.399963,rr=3.3*Math.sqrt(k);points.set(r[0],{x:x+Math.cos(theta)*rr,y:y+Math.sin(theta)*rr,color,category:cat});}ci++}
}
function draw(){
 const p=chosen&&points.get(chosen[0]), neighbors=new Set((data.bridges[chosen?.[0]]||[]).map(x=>x[0]));
 let html='<defs><radialGradient id="vsky-halo"><stop stop-color="#769a87" stop-opacity=".38"/><stop offset="1" stop-color="#769a87" stop-opacity="0"/></radialGradient></defs>';
 for(const r of data.rows){const pt=points.get(r[0]);if(!pt)continue;if(neighbors.has(r[0])&&p)html+='<path d="M'+p.x+' '+p.y+'L'+pt.x+' '+pt.y+'" stroke="#e1c58e" stroke-dasharray="3 4" stroke-width="1" opacity=".8"/>'}
 for(const r of data.rows){const pt=points.get(r[0]),selected=chosen?.[0]===r[0],near=neighbors.has(r[0]);html+='<circle data-vword="'+esc(r[0])+'" cx="'+pt.x+'" cy="'+pt.y+'" r="'+(selected?6:near?4:2.15)+'" fill="'+pt.color+'" opacity="'+(selected||near?1:.72)+'" '+(selected?'stroke="#fff1bb" stroke-width="1.6"':'')+'><title>'+esc(r[4].en+' · '+(data.categories[r[3]]||r[3]))+'</title></circle>';}
 if(p){html+='<circle cx="'+p.x+'" cy="'+p.y+'" r="24" fill="url(#vsky-halo)" pointer-events="none"/><text x="'+p.x+'" y="'+(p.y-12)+'" fill="#fff0bb" font-size="12" font-weight="600" text-anchor="middle" paint-order="stroke" stroke="#101a21" stroke-width="3" pointer-events="none">'+esc(chosen[4].en)+'</text>'}
 svg.innerHTML=html;camera()
}
function select(r,focus=false){
 if(!r)return;chosen=r;const p=points.get(r[0]);if(focus){zoom=2;cx=p.x;cy=p.y;}
 $('vsky-inspect').innerHTML='<div class="vsky-inspect-title"><div><span class="vsky-kicker">'+esc(data.categories[r[3]]||r[3])+'</span><h3>'+esc(r[4].en||r[1])+'</h3><p>'+esc(r[1])+'</p></div><span class="vsky-badge">One catalog concept</span></div><div class="vsky-forms">'+Object.entries(r[4]).map(([l,w])=>'<div><small>'+esc(data.languages[l]||l)+'</small><b dir="auto">'+esc(w)+'</b></div>').join('')+'</div><p class="vsky-status">Forms share this catalog concept; their grammar and contextual senses are not necessarily interchangeable.</p><a class="vsky-link" href="../#word='+encodeURIComponent(r[0])+'&amp;lang=en">Inspect the learner word profile ↗</a>';
 draw();
}
svg.onclick=e=>{const id=e.target.closest('[data-vword]')?.dataset.vword;if(id)select(byId.get(id));};
$('vsky-search').oninput=()=>{
 if(!data)return;const raw=$('vsky-search').value.trim().toLowerCase().normalize('NFC');if(!raw){$('vsky-results').innerHTML='';return;}
 const matches=data.rows.filter(r=>[r[1],...Object.values(r[4])].some(w=>String(w).toLowerCase().normalize('NFC').includes(raw))).sort((a,b)=>Number(Object.values(b[4]).some(w=>w.toLowerCase()===raw))-Number(Object.values(a[4]).some(w=>w.toLowerCase()===raw)));
 $('vsky-results').innerHTML=matches.length?matches.slice(0,6).map(r=>'<button type="button" data-vresult="'+esc(r[0])+'">'+esc(r[4].en)+' · '+esc(r[1])+'</button>').join(''):'<small>No matching entry in this catalog.</small>';
 $('vsky-search').onkeydown=e=>{if(e.key==='Enter'&&matches.length){e.preventDefault();select(matches[0],true);$('vsky-results').innerHTML='';}};
};
$('vsky-results').onclick=e=>{const id=e.target.closest('[data-vresult]')?.dataset.vresult;if(id){select(byId.get(id),true);$('vsky-results').innerHTML='';}};
fetch('../vocabulary/catalog.json').then(r=>{if(!r.ok)throw Error('Catalog unavailable');return r.json()}).then(d=>{
 data=d;byId=new Map(d.rows.map(r=>[r[0],r]));layout();$('vsky-status').textContent=d.rows.length.toLocaleString()+' real catalog entries · '+Object.keys(d.languages).length+' languages · '+Object.keys(d.categories).length+' semantic neighborhoods';select(byId.get('work.book')||d.rows[0]);
}).catch(()=>{$('vsky-status').textContent='Vocabulary catalog unavailable. Open the full 3D map using the link above.';});
})();
