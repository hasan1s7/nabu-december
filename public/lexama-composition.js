import catalog from './lexama-puzzles.json' with {type:'json'};
import {validSpan,languageCode} from './lexa-core.js';

export const puzzleCatalog=catalog;
const indexes=new WeakMap();
function index(pack){
  if(indexes.has(pack))return indexes.get(pack);
  const pieces=new Map(pack.pieces.map(p=>[p.id,p])),recipes=new Map();
  if(pieces.size!==pack.pieces.length||pieces.size>32)throw Error('Invalid piece identities.');
  for(const recipe of pack.recipes){
    const key=JSON.stringify(recipe.order);
    if(!recipe.order.length||recipe.order.length>32||new Set(recipe.order).size!==recipe.order.length||recipes.has(key)||recipe.order.some(id=>!pieces.has(id)))throw Error('Invalid recipe.');
    for(const link of recipe.links){
      if(!link.pieceIds.length||link.pieceIds.some(id=>!recipe.order.includes(id))||link.spans.some(([a,b])=>!validSpan(recipe.output,a,b)))throw Error('Invalid result alignment.');
    }
    recipes.set(key,recipe);
  }
  const result={pieces,recipes};indexes.set(pack,result);return result;
}

export function composePieces(pack,ids){
  const {pieces,recipes}=index(pack);
  if(!Array.isArray(ids)||ids.length>32||new Set(ids).size!==ids.length||ids.some(id=>!pieces.has(id)))throw Error('Choose each available piece at most once.');
  const recipe=recipes.get(JSON.stringify(ids))??null;
  const sameSet=r=>r.order.length===ids.length&&r.order.every(id=>ids.includes(id));
  const status=recipe?(pack.kind==='source'?'source-match':'recipe-match'):!ids.length||pack.recipes.some(r=>ids.every((id,i)=>r.order[i]===id))?'incomplete':pack.recipes.some(sameSet)?'order-needed':'outside-scope';
  return {schemaVersion:1,catalogVersion:catalog.version,puzzleId:pack.id,language:pack.language,pieceIds:[...ids],status,recipe,
    reviewStatus:pack.reviewStatus,assessmentEvidenceCreated:false,learningEvidenceCreated:false,providerCalls:0,originalSourceChanged:false};
}

export function movePiece(ids,from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>=ids.length||to<0||to>=ids.length)throw Error('Invalid piece position.');
  const next=[...ids],item=next.splice(from,1)[0];next.splice(to,0,item);return next;
}

export function sourcePuzzle(view,source){
  const scope=view.scope??view.selection;
  if(!scope||!validSpan(source.text,scope.start,scope.end)||scope.text!==source.text.slice(scope.start,scope.end)||!Array.isArray(view.units)||view.units.length<2||view.units.length>16)throw Error('Choose a reading with at least two visible pieces first.');
  const pieces=[],links=[];let cursor=scope.start;
  function append(text,label,start){
    if(!text)return;
    const id='source-'+pieces.length;
    pieces.push({id,text,label});links.push({pieceIds:[id],spans:[[start-scope.start,start-scope.start+text.length]]});
  }
  for(const unit of view.units){
    if(!validSpan(source.text,unit.start,unit.end)||unit.start<cursor||unit.end>scope.end||source.text.slice(unit.start,unit.end)!==unit.text)throw Error('The source pieces changed. Select the expression again.');
    append(source.text.slice(cursor,unit.start),'Original spacing / context',cursor);
    append(unit.text,unit.label,unit.start);cursor=unit.end;
  }
  append(source.text.slice(cursor,scope.end),'Original spacing / context',cursor);
  if(pieces.length>32||scope.text.length>600)throw Error('Choose a shorter selection to assemble.');
  const pack={id:'source-reassembly',language:languageCode(source.language),title:'Reassemble this source',kind:'source',
    note:'Match the exact original spelling. This checks reconstruction only; it does not establish a correct analysis or learner mastery.',reviewStatus:view.reviewStatus??'unreviewed',pieces,
    recipes:[{id:'original',order:pieces.map(p=>p.id),output:scope.text,meaning:'Original source reconstructed',explanation:'Every original character, space and written mark is retained.',links}]};
  index(pack);return pack;
}

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function outputMarkup(recipe,active){
  const points=new Set([0,recipe.output.length]);
  for(const link of recipe.links)for(const [a,b] of link.spans){points.add(a);points.add(b);}
  const bounds=[...points].sort((a,b)=>a-b);
  return bounds.slice(0,-1).map((a,i)=>{
    const b=bounds[i+1],lit=active&&recipe.links.some(l=>l.pieceIds.includes(active)&&l.spans.some(([x,y])=>x<=a&&b<=y));
    return '<span class="'+(lit?'puzzle-lit':'')+'">'+esc(recipe.output.slice(a,b))+'</span>';
  }).join('');
}

export function puzzleMarkup(model,languages){
  const p=model.pack,result=composePieces(p,model.ids),pieces=index(p).pieces,rtl=p.language==='ar';
  const active=pieces.get(model.active),contributions=result.recipe&&active?result.recipe.links.filter(l=>l.pieceIds.includes(active.id)).flatMap(l=>l.spans.map(([a,b])=>result.recipe.output.slice(a,b))):[];
  const contribution=contributions.length?'<div class="puzzle-contribution"><span>'+esc(active.label)+' contributes</span><bdi>'+contributions.map(s=>esc(/^\p{M}/u.test(s)?'◌'+s:s)).join(' · ')+'</bdi></div>':'';
  const labels={'recipe-match':'Declared recipe assembled','source-match':'Exact source reconstructed','incomplete':'Keep building','order-needed':'These pieces need a different order','outside-scope':'No matching recipe in this small collection'};
  return '<div class="lexama-workshop"><div class="puzzle-heading"><span class="lexama-badge">LEXAMA · PIECES</span><span>Explore · no mastery score</span></div>'+
    (p.kind==='source'?'<p class="puzzle-note">Source reassembly · '+esc(languages.find(l=>l.code===p.language)?.name||p.language)+'</p>':'<label class="puzzle-language">Language <select data-puzzle-language>'+languages.map(l=>'<option value="'+esc(l.code)+'"'+(l.code===p.language?' selected':'')+'>'+esc(l.name)+'</option>').join('')+'</select></label>')+
    '<h3>'+esc(p.title)+'</h3><p class="puzzle-instructions">Tap pieces or drag them into the row. Move them to change the order. Some pieces change shape when they join.</p>'+
    '<div class="puzzle-palette" dir="'+(rtl?'rtl':'ltr')+'" aria-label="Available pieces">'+p.pieces.map(piece=>'<button class="puzzle-tile" draggable="true" data-puzzle-drag="'+esc(piece.id)+'" data-nabu="puzzle-add" data-piece="'+esc(piece.id)+'"'+(model.ids.includes(piece.id)?' disabled':'')+'><bdi>'+esc(piece.text.trim()||'␠')+'</bdi><small>'+esc(piece.label)+'</small></button>').join('')+'</div>'+
    '<div class="puzzle-tray" data-puzzle-drop="end" dir="'+(rtl?'rtl':'ltr')+'" aria-label="Assembly row">'+(model.ids.length?model.ids.map((id,i)=>'<div class="puzzle-slot" draggable="true" data-puzzle-position="'+i+'" data-puzzle-drop="'+i+'"><button class="puzzle-focus" data-nabu="puzzle-focus" data-piece="'+esc(id)+'" aria-pressed="'+(model.active===id)+'"><bdi>'+esc(pieces.get(id).text.trim()||'␠')+'</bdi></button><div class="puzzle-moves" dir="ltr"><button data-nabu="puzzle-move" data-index="'+i+'" data-delta="-1" aria-label="Move '+esc(pieces.get(id).text)+' earlier"'+(!i?' disabled':'')+'>Earlier</button><button data-nabu="puzzle-move" data-index="'+i+'" data-delta="1" aria-label="Move '+esc(pieces.get(id).text)+' later"'+(i===model.ids.length-1?' disabled':'')+'>Later</button><button data-nabu="puzzle-remove" data-index="'+i+'" aria-label="Remove '+esc(pieces.get(id).text)+'">×</button></div></div>').join(''):'<p>Drop or tap a piece to begin</p>')+'</div>'+
    '<div class="puzzle-toolbar"><button class="btn" data-nabu="puzzle-example">'+(model.exampleIndex<0?'Show an example':'Next example')+'</button><button class="btn" data-nabu="puzzle-clear">Clear row</button></div>'+
    '<section class="puzzle-result" aria-live="polite"><small>'+esc(labels[result.status])+'</small>'+(result.recipe?'<p class="puzzle-output" dir="auto">'+outputMarkup(result.recipe,model.active)+'</p><strong>'+esc(result.recipe.meaning)+'</strong><p>'+esc(result.recipe.explanation)+'</p><small>Tap an assembled piece to see where it appears in the result.</small>':'<p>'+(result.status==='outside-scope'?'This collection cannot validate that combination. It may still be possible in the language.':'The source stays unchanged while you explore.')+'</p>')+'</section>'+
    contribution+'<p class="puzzle-note">'+esc(p.note)+'</p><div class="puzzle-footer"><small>'+esc(p.kind==='source'?'Exact-source exercise':'Authored examples · awaiting linguistic review')+'</small><button class="btn" data-nabu="puzzle-save"'+(!result.recipe?' disabled':'')+'>Save as a new reading</button></div></div>';
}
