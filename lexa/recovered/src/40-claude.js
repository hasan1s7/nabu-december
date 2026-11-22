/* ---------- what Claude is asked ---------- */
function sysName(){return state.sys==="de"?"German":"English";}
function langName(T){
  if(T.language==="Other")return T.lang==="zh"?"Mandarin Chinese":T.lang==="ar"?"Arabic":"the language of this text";
  if(T.language==="Chinese")return T.lang==="latin"?"Mandarin Chinese written in pinyin":"Mandarin Chinese";
  return T.language;
}
function buildPrompt(T,forms){
  var zh=T.lang==="zh",ar=T.lang==="ar",pin=T.language==="Chinese"&&T.lang==="latin",SL=sysName();
  return "You are the card engine inside a reading tool. The learner is studying "+langName(T)+" and reads "+SL+". Write every explanation, tag and label in "+SL+".\n"+
  "Below is a text the learner pasted and a list of terms taken from it. The text is context only: never repeat it, quote it or translate it as a whole.\n"+
  "Every card must follow the same patterns, so that two cards for similar words read alike. Follow each pattern below to the letter.\n"+
  "Return ONLY a JSON array with one object per term, in the same order, with these keys (use an empty string, or an empty array, when a key does not apply):\n"+
  '"t": the term exactly as given\n'+
  '"r": '+(zh?"how to say it: pinyin with tone marks":ar?"how to say it: Latin transliteration with long vowels marked":pin?"the term with tone marks":"an empty string (this language needs no transliteration)")+"\n"+
  '"m": the translation of this exact form as it is used in this text, in plain '+SL+", at most 6 words. Translate the form, not the dictionary word: a they-form verb is translated as a they-form. If two renderings are both needed, give both separated by \" / \". Nothing else belongs here: no dictionary form, no grammar, no brackets\n"+
  '"l": the dictionary headword only'+(ar?" (the Arabic lemma without attached prefixes or suffixes; for a plural, the singular; for a verb, the he-form past)":zh||pin?" (the term itself)":" (the infinitive for a verb, the singular for a noun, the masculine singular for an adjective; for a word made of two fused words, the main word)")+"\n"+
  '"pos": the dictionary tag of the headword, always one of these shapes: "noun (m)" or "noun (f)"; '+(ar?'"verb, form I" to "verb, form X"':zh||pin?'"verb"':'"verb -are", "verb -ere", "verb -ire", "verb -er", "verb -ir", "verb -re" (the ending of its infinitive)')+'; "adjective"; "adverb"; "preposition"; "pronoun"; "article"; "conjunction"; "particle"; "name"; or two of these joined by " + " for a fused word, e.g. "preposition + article"\n'+
  '"d": the standard forms a dictionary lists for the headword, as an array of {"k": label, "v": form}, forms in the script of the text only: '+(zh||pin?"an empty array":ar?"for a noun the singular and the plural; for a verb the he-form past, the he-form present and the active participle; for an adjective the masculine and the feminine; otherwise an empty array":"for a noun the singular and the plural; for a verb the infinitive, the he/she present and the past participle; for an adjective the masculine and the feminine singular; otherwise an empty array")+'. These belong to the word, not to this text: give the same forms wherever the word appears. Use exactly these labels (said in '+SL+'): sing., pl., past, present, participle, infinitive, m., f.\n'+
  '"root": '+(ar?'the root letters in Arabic script with their Latin letters in brackets, e.g. "ك ت ب (k-t-b)"':"an empty string")+"\n"+
  '"rm": '+(ar?"the core idea of that root, at most 4 words":"an empty string")+"\n"+
  '"p": how this exact form is built, as an array of {"s": piece, "m": what the piece is}. Give it whenever the form differs from the headword or is made of more than one part; give an empty array only when the term is identical to its headword and cannot be split. '+
    (zh?"One entry per character when the term has two or more characters.":ar?"The attached prefix, the stem and the attached suffix, each as its own piece.":"For a conjugated verb or an inflected noun or adjective: the stem written with a hyphen after it (porg-), then each ending written with a hyphen before it (-a). For a fused or elided word: each word it is made of, in order.")+
    ' Write "m" in these fixed shapes: for a stem "stem of X" with X the headword; for an ending "ending: " followed by what it marks; for a word inside a fused form its full spelling, a comma and its meaning, and when it has lost its vowel add ", elided before a vowel"\n'+
  '"f": the grammar of this exact form in one phrase, always in this order: for a verb the person and number, then the tense, then the mood ("third person singular, present, subjunctive"); for a noun or adjective the gender, then the number ("masculine, plural"); for anything else the kind of word and what it does ("preposition di fused with the article il")\n'+
  '"c": the context: how the term works with its neighbours where it first appears, and what it means there beyond the literal word when there is more to say; one or two short sentences, never quoting more than three words of the text\n'+
  '"n": one short extra note a beginner needs, or an empty string'+(zh?"; if the character looks like a typing mistake for another word given the context, say which":"")+"\n"+
  (pin?'"h": the term in Chinese characters if context makes it clear\n':"")+
  "One wording for one thing: when a word has dropped its final vowel before a vowel (as in l', d', dell', s', un', qu', n'), always say \"elided before a vowel\" (in "+SL+") and never another word such as shortened, contracted or apostrophised.\n"+
  "\nTEXT:\n\"\"\"\n"+T.text.slice(0,6000)+"\n\"\"\"\n\nTERMS:\n"+JSON.stringify(forms);
}
function extractObj(text){
  if(typeof text!=="string")return text;
  var a=text.indexOf("{"),b=text.lastIndexOf("}");
  if(a<0||b<=a)return null;
  try{return JSON.parse(text.slice(a,b+1));}catch(e){return null;}
}
async function askJson(prompt,wantArray){
  var val=null;
  if(typeof sampleFn.json==="function"){
    try{val=await sampleFn.json(prompt,sOpts());}
    catch(e){ if(e&&(e.code==="not_granted"||e.code==="rate_limited"))throw e; val=null; }
  }
  if(typeof val==="string")val=wantArray?extractJson(val):extractObj(val);
  if(wantArray&&val&&!Array.isArray(val)){var arr=Object.keys(val).map(function(k){return val[k];}).find(Array.isArray);val=arr||(val.t?[val]:null);}
  if(!val||(wantArray!==Array.isArray(val))){var r=await sampleFn(prompt,sOpts());val=wantArray?extractJson(r&&r.text):extractObj(r&&r.text);}
  if(!val||(wantArray!==Array.isArray(val)))throw {code:"bad_answer",message:"Claude's answer could not be read. Try again."};
  return val;
}
async function ask(T,terms){
  var gl=T.gloss,val=await askJson(buildPrompt(T,terms.map(function(t){return t.form;})),true);
  var same=val.length===terms.length,want={};terms.forEach(function(t){want[t.key]=1;});
  function S(x){return String(x||"");}
  function pairs(a,k1,k2){return Array.isArray(a)?a.filter(function(x){return x&&x[k2];}).map(function(x){var o={};o[k1]=S(x[k1]);o[k2]=S(x[k2]);return o;}):[];}
  val.forEach(function(o,i){
    if(!o||typeof o!=="object")return;
    var k=same?terms[i].key:keyOf(S(o.t),T.lang);
    if(!want[k])return;
    gl[k]={v:CARDV,r:S(o.r),m:S(o.m),l:S(o.l),pos:S(o.pos),d:pairs(o.d,"k","v"),root:S(o.root),rm:S(o.rm),f:S(o.f),c:S(o.c),n:S(o.n),h:S(o.h),p:pairs(o.p,"m","s")};
  });
}
function sayErr(e){
  var c=e&&e.code;
  if(c==="not_granted"){sampleState="none";return "Claude was not allowed on this page, so cards stay empty.";}
  if(c==="rate_limited")return "Claude is busy. Wait a minute, then try again.";
  return (e&&e.message)||"Claude did not answer. Try again.";
}
async function explain(batches){
  batches=batches.filter(function(b){return b.length;});
  if(busy||sampleState!=="ready"||!batches.length)return;
  var T=cur(),id=state.view,total=batches.reduce(function(a,b){return a+b.length;},0);
  var run=runId;
  busy={done:0,total:total};errMsg="";renderProg();renderCard();
  try{
    for(var i=0;i<batches.length;i++){
      await ask(T,batches[i]);
      if(run!==runId)break;
      busy.done+=batches[i].length;save();
      if(state.view===id){afterCards();}
    }
  }catch(e){errMsg=sayErr(e);}
  busy=null;save();
  if(state.view===id)afterCards(); else if(A)renderProg();
  if(!errMsg)prepare();
}
/* the Scribe's standard analysis of what is selected: a term, a line, a verse, or a highlighted passage */
async function askSubj(){
  var T=cur(),id=state.view,S=subj(); if(!S||lineBusy||sampleState!=="ready")return;
  var SL=sysName(),store=T.lines,what=S.what,sig=S.sig,many=S.kind==="verse"||(S.kind==="span"&&S.ix.length>1);
  var prompt="You are helping someone studying "+langName(T)+" who reads "+SL+" understand ONE "+what+" of a text they pasted. Answer in "+SL+".\n"+
    (S.kind==="term"?"The term stands in this line: "+S.ctx+"\nExplain the term as it is used there, not the whole line.\n"
      :S.kind==="verse"?"The verse is a group of lines that belong together. Treat it as a whole: follow each sentence across its lines.\n"
      :S.kind==="span"?"The passage is a part of the text the learner highlighted. It may start or stop in the middle of a sentence: use what stands around it to get it right.\n"
      :"A line may be only part of a sentence: use the lines around it to get the sentence right, and say so in \"s\" when the sentence runs on into another line.\n")+
    'Return ONLY a JSON object with three keys:\n"m": the translation: what this '+what+' says, in plain '+SL+(many?", one sentence per sentence of it":", one sentence or phrase")+'. If two renderings are both needed, separate them with " / " and never with a comma\n"s": the grammar: how the '+what+' is built, in at most '+(many?"four":"two")+' short sentences, naming which word does what\n"i": the interpretation: what the '+what+' means beyond its literal words (an image, an idiom, what it stands for), in one or two sentences; an empty string if it is plainly literal\n'+
    "Do not quote or translate any other part of the text.\n\nTHE "+what.toUpperCase()+":\n"+S.text+"\n\nTHE TEXT IT COMES FROM (context only):\n\"\"\"\n"+T.text.slice(0,6000)+"\n\"\"\"";
  lineBusy=true;lineErr="";renderLine();
  try{
    var val=await askJson(prompt,false);
    if(!val.m)throw {code:"bad_answer",message:"Claude's answer could not be read. Try again."};
    store[sig]={v:CARDV,m:String(val.m||""),s:String(val.s||""),i:String(val.i||"")};save();
  }catch(e){lineErr=sayErr(e);}
  lineBusy=false;
  if(state.view===id){renderLine();if(T.ltr)renderText();}
}
/* the Scribe's open question: anything the learner asks about what is selected */
async function askChat(q){
  var T=cur(),id=state.view,S=subj(); q=String(q||"").trim();
  if(!S||!q||chatBusy||sampleState!=="ready")return;
  T.qa=T.qa||{};
  var SL=sysName(),R=subjRes(T,S)||cardRes(T,S),sig=S.sig,store=T.qa,prev=(store[sig]||[]).slice(-3);
  var prompt="You are a tutor for someone studying "+langName(T)+" who reads "+SL+". They are looking at one "+S.what+" of a text they pasted and ask a question about it. Answer in "+SL+", directly, in at most 120 words, as plain text: no headings, no lists, no asterisks. Stay with the question. You may quote the "+S.what+" itself, but no more than a few words of the rest of the text.\n\n"+
    "THE "+S.what.toUpperCase()+":\n"+S.text+"\n"+(S.kind==="term"?"\nITS LINE:\n"+S.ctx+"\n":"")+
    (R?"\nWHAT WAS ALREADY EXPLAINED:\nTranslation: "+R.m+"\nGrammar: "+R.s+(R.i?"\nInterpretation: "+R.i:"")+"\n":"")+
    (prev.length?"\nEARLIER IN THIS CONVERSATION:\n"+prev.map(function(x){return "Q: "+x.q+"\nA: "+x.a;}).join("\n")+"\n":"")+
    "\nTHE QUESTION:\n"+q.slice(0,600)+"\n\nTHE TEXT (context only):\n\"\"\"\n"+T.text.slice(0,6000)+"\n\"\"\"";
  chatBusy=true;lineErr="";renderLine();
  try{
    var r=await sampleFn(prompt,sOpts()),a=String((r&&r.text)||"").trim();
    if(!a)throw {code:"bad_answer",message:"Claude did not answer. Try again."};
    (store[sig]=store[sig]||[]).push({q:q,a:a}); if(store[sig].length>12)store[sig].shift();
    save();
  }catch(e){lineErr=sayErr(e);}
  chatBusy=false;
  if(state.view===id)renderLine();
}
/* a translation above every line, asked once per text and per system language */
async function prepareLt(){
  var T=cur(); if(!T||!A||!T.ltr||ltBusy||busy||sampleState!=="ready")return;
  T.lt=T.lt||{};
  var id=state.view,seen={},need=[];
  tlines.forEach(function(l){var s=lineSig(l,T); if(!s||seen[s]||lineTr(T,l))return; seen[s]=1;need.push({s:s,raw:l.raw});});
  need=need.filter(function(x){return (tries[id+"|lt|"+x.s]||0)<2;});
  if(!need.length)return;
  need.forEach(function(x){tries[id+"|lt|"+x.s]=(tries[id+"|lt|"+x.s]||0)+1;});
  var SL=sysName(),batches=chunks(need,25),store=T.lt;
  var run=runId;
  ltBusy={done:0,total:need.length};renderProg();
  try{
    for(var i=0;i<batches.length;i++){
      var b=batches[i];
      var val=await askJson("Someone studying "+langName(T)+" who reads "+SL+" wants a plain translation above each line of a text they pasted. Translate each numbered line into "+SL+", one short sentence or phrase per line, close to the wording so the learner can match words. If two renderings are both needed, separate them with \" / \". Use the whole text as context only.\nReturn ONLY a JSON array of strings, one per line, in the same order, "+b.length+" strings in all.\n\nLINES:\n"+b.map(function(x,j){return (j+1)+". "+x.raw;}).join("\n")+"\n\nTHE TEXT (context only):\n\"\"\"\n"+T.text.slice(0,6000)+"\n\"\"\"",true);
      if(run!==runId)break;
      if(val.length===b.length)b.forEach(function(x,j){ if(typeof val[j]==="string"&&val[j])store[x.s]=val[j]; });
      ltBusy.done+=b.length;save();
      if(state.view===id){renderText();markHits();renderProg();}
    }
  }catch(e){errMsg=sayErr(e);}
  ltBusy=null;save();
  if(state.view===id){renderText();renderProg();}
}

