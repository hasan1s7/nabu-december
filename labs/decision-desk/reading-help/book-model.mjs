export const sampleBook={id:'nabu/quai/v1',title:'La marque sur le quai',language:'fr',pages:[
  'Au pied de l’écluse, Maud trouva sur le quai une rayure que son père avait tracée à hauteur de genou. En cette saison, le bief aurait dû la recouvrir. Or la marque séchait au soleil. Personne au village ne se souvenait d’un étiage aussi précoce.',
  'À l’aube, une barque resta prise sur la grève. Maud remonta le bief à pied. Le long du canal, les herbes couchées indiquaient encore le passage de l’eau. Elle comprit enfin pourquoi son père avait choisi le quai plutôt que la berge pour y graver son trait.',
  'À la mairie, on parlait déjà de grève. Cette fois, personne ne désignait la rive : les bateliers refusaient de charger. Maud posa sur la table une photo de la marque. L’étiage expliquait leur retard, mais leur silence avait une autre cause.'
]};
export const bookOwners=['My reader','Demo A','Demo B'];
export const pageClues={
 '0:bief':'A stretch of canal between locks. This one usually covers the mark.',
 '1:bief':'The stretch of canal Maud follows on foot.',
 '0:étiage':'The seasonal low-water level. It has arrived unusually early.',
 '2:étiage':'The low water explains the boatmen’s delay.',
 '1:grève':'A gravelly or sandy shore. The boat has run aground.',
 '2:grève':'A strike. The boatmen are refusing to load cargo.',
 '0:écluse':'A canal lock. Maud is standing below it.',
 '0:quai':'A built landing or quay where the water mark was scratched.',
 '1:quai':'The fixed landing makes a more stable reference than the riverbank.',
 '1:berge':'A riverbank.',
 '2:bateliers':'Boatmen who work on inland waterways.'
};
export function words(text,lang='fr'){
 if(typeof Intl.Segmenter==='function')return [...new Intl.Segmenter(lang,{granularity:'word'}).segment(text)].filter(s=>s.isWordLike).flatMap(s=>{
   // Keep French elisions outside the lexical span, e.g. l’étiage → étiage.
   const prefix=lang==='fr' ? s.segment.match(/^(?:[cdjlmnst]|qu)[’']/iu)?.[0]??'' : '';
   return prefix.length===s.segment.length?[]:[{word:s.segment.slice(prefix.length),start:s.index+prefix.length,end:s.index+s.segment.length}];
 });
 return [...text.matchAll(/[\p{L}\p{M}]+/gu)].map(m=>({word:m[0],start:m.index,end:m.index+m[0].length}));
}
export function keyFor(word,lang){return word.normalize('NFC').toLocaleLowerCase(lang);}
export function noteFor(book,page,term){return book.id===sampleBook.id ? pageClues[page+':'+keyFor(term,book.language)]??null : null;}
const pageLengths=new WeakMap();
export function pageNumbers(book,events){
 let counts=pageLengths.get(book);
 if(!counts){counts=book.pages.map(text=>words(text,book.language).length);pageLengths.set(book,counts);}
 const rows=counts.map((count,p)=>({page:p+1,words:count,taps:0,newTerms:0,repeated:0,saves:0,per100:0}));
 const seen=new Set(),saved=new Set();
 for(const ev of [...events].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))){
   const row=rows[ev.page];if(!row)continue;
   if(ev.kind==='tap'){row.taps++;if(seen.has(ev.term))row.repeated++;else{row.newTerms++;seen.add(ev.term);}}
   if(ev.kind==='save'){const id=[ev.page,ev.start,ev.end].join('/');if(!saved.has(id)){saved.add(id);row.saves++;}}
 }
 for(const r of rows)r.per100=r.words?Math.round(1000*r.taps/r.words)/10:0;
 return rows;
}
export function crossReader(rows){
 const r=rows.map(events=>events.find(e=>e.kind==='probe'&&e.probe==='bief-1'));
 return {readers:r.length,correct:r.filter(e=>e?.correct&&e.helpAt===null).length,
   wrong:r.filter(e=>e&&!e.correct&&e.helpAt===null).length,unknown:r.filter(e=>!e||e.helpAt!==null).length};
}
