/* Piece assembly is exploration. Existing sources and mastery records stay intact. */
var nabuPuzzle=null;
function nabuPuzzleOpen(language,fromSource=false){
  var pack,context=null,source=null,parentScope=null;
  if(fromSource){
    if(!nabuStructure||nabuStructure.epoch!==nabuClient.epoch||!N.contextCurrent(nabuStructure.context,cur(),nabuOutput()))throw Error('Select the current source again.');
    source=nabuClone(cur());context=nabuClone(nabuStructure.context);pack=sourcePuzzle(nabuStructure.view,source);parentScope=nabuClone(nabuStructure.view.scope??nabuStructure.view.selection);
  }else pack=puzzleCatalog.packs.find(p=>p.language===language)||puzzleCatalog.packs[0];
  nabuPuzzle={pack,ids:[],active:null,exampleIndex:-1,epoch:nabuClient.epoch,context,source,parentScope,saving:false};
  nabuDialog('Build with pieces',puzzleMarkup(nabuPuzzle,N.languages));
}
function nabuPuzzleGuard(model){
  if(!model||model!==nabuPuzzle||model.epoch!==nabuClient.epoch||$('#nabu-dialog').hidden||
    (model.context&&!N.contextCurrent(model.context,cur(),nabuOutput())))throw Object.assign(Error('The account or source changed. Open the workshop again.'),{code:'LEXA_STALE'});
}
function nabuPuzzleRender(focus){
  nabuPuzzleGuard(nabuPuzzle);var panel=$('.lexama-workshop');if(!panel)return;
  panel.outerHTML=puzzleMarkup(nabuPuzzle,N.languages);
  var target=focus==='language'?$('[data-puzzle-language]'):Array.from(document.querySelectorAll('[data-nabu="puzzle-focus"]')).find(el=>el.dataset.piece===nabuPuzzle.active);
  (target||$('[data-nabu="puzzle-add"]:not(:disabled)'))?.focus();
}
async function nabuPuzzleSave(){
  var model=nabuPuzzle;nabuPuzzleGuard(model);if(model.saving)return;
  var result=composePieces(model.pack,model.ids);if(!result.recipe)throw Error('Assemble a declared result first.');
  var signature=JSON.stringify(model.ids),originalText=result.recipe.output;
  function guard(){nabuPuzzleGuard(model);if(JSON.stringify(model.ids)!==signature)throw Error('The pieces changed. Save the current assembly again.');}
  model.saving=true;
  try{
    if(nabuConnected&&model.pack.kind!=='source'){
      var verified=await nabuClient.command('/api/lexa/compose',{puzzleId:model.pack.id,pieceIds:model.ids.slice(),catalogVersion:puzzleCatalog.version},'POST',null,guard);
      guard();if(verified.status!=='recipe-match'||verified.recipe?.output!==originalText||verified.assessmentEvidenceCreated!==false)throw Error('The recipe changed. Reload the workshop.');
    }
    await nabuFlush();guard();
    var language=N.languages.find(l=>l.code===model.pack.language)?.name;if(!language)throw Error('This language is not registered.');
    var copy=blank({id:'pieces-'+crypto.randomUUID(),language,lang:N.scriptOf(language,originalText),text:originalText,title:'Pieces · '+model.pack.title});
    copy.composition={schemaVersion:1,catalogVersion:puzzleCatalog.version,puzzleId:model.pack.id,recipeId:result.recipe.id,pieceIds:model.ids.slice(),kind:model.pack.kind,reviewStatus:model.pack.reviewStatus,assisted:true,assessmentEvidenceCreated:false};
    if(model.source){copy.composition.parent={clientId:model.source.id,start:model.parentScope.start,end:model.parentScope.end,sourceRef:model.source._nabu?.sourceRef??null,sourceHash:model.source._nabu?.sourceHash??null};copy.variety=model.source.variety??null;}
    var trial=nabuClone(state);trial.texts.push(copy);trial.view=copy.id;N.inspectSnapshot(trial);
    state=trial;editing=false;nabuClose();save();render();
    if(nabuConnected)await nabuFlush();
  }finally{model.saving=false;}
}
document.addEventListener('click',async function(ev){
  var control=ev.target.closest('[data-nabu]');if(!control)return;
  var action=control.dataset.nabu;if(!action.startsWith('puzzle-'))return;
  try{
    if(action==='puzzle-open'){nabuPuzzleOpen(N.languageCode(cur()?.language)||'ar');return;}
    if(action==='puzzle-source'){nabuPuzzleOpen(null,true);return;}
    nabuPuzzleGuard(nabuPuzzle);var model=nabuPuzzle;
    if(action==='puzzle-save'){await nabuPuzzleSave();return;}
    if(model.saving)return;
    if(action==='puzzle-add'){
      if(!model.pack.pieces.some(p=>p.id===control.dataset.piece)||model.ids.includes(control.dataset.piece))return;
      model.ids.push(control.dataset.piece);model.active=control.dataset.piece;
    }else if(action==='puzzle-focus')model.active=control.dataset.piece;
    else if(action==='puzzle-remove'){model.ids.splice(Number(control.dataset.index),1);model.active=model.ids.at(-1)||null;}
    else if(action==='puzzle-move')model.ids=movePiece(model.ids,Number(control.dataset.index),Number(control.dataset.index)+Number(control.dataset.delta));
    else if(action==='puzzle-clear'){model.ids=[];model.active=null;}
    else if(action==='puzzle-example'){model.exampleIndex=(model.exampleIndex+1)%model.pack.recipes.length;model.ids=model.pack.recipes[model.exampleIndex].order.slice();model.active=model.ids[0];}
    composePieces(model.pack,model.ids);nabuPuzzleRender();
  }catch(e){nabuDialogError(e);}
});
document.addEventListener('change',function(ev){
  if(!ev.target.matches('[data-puzzle-language]'))return;
  try{nabuPuzzleGuard(nabuPuzzle);if(nabuPuzzle.saving)return;nabuPuzzleOpen(ev.target.value);$('[data-puzzle-language]')?.focus();}catch(e){nabuDialogError(e);}
});
document.addEventListener('dragstart',function(ev){
  var tile=ev.target.closest('.lexama-workshop [draggable="true"]');if(!tile||!ev.dataTransfer)return;
  try{nabuPuzzleGuard(nabuPuzzle);if(nabuPuzzle.saving){ev.preventDefault();return;}
    var payload=tile.dataset.puzzlePosition!=null?{position:Number(tile.dataset.puzzlePosition)}:{piece:tile.dataset.puzzleDrag};
    ev.dataTransfer.setData('application/x-lexama-piece',JSON.stringify(payload));ev.dataTransfer.effectAllowed='move';
  }catch(e){ev.preventDefault();}
});
document.addEventListener('dragover',function(ev){if(ev.target.closest('.lexama-workshop [data-puzzle-drop]'))ev.preventDefault();});
document.addEventListener('drop',function(ev){
  var target=ev.target.closest('.lexama-workshop [data-puzzle-drop]');if(!target)return;ev.preventDefault();
  try{
    nabuPuzzleGuard(nabuPuzzle);if(nabuPuzzle.saving)return;
    var payload=JSON.parse(ev.dataTransfer.getData('application/x-lexama-piece')),model=nabuPuzzle;
    if(payload.piece){if(!model.pack.pieces.some(p=>p.id===payload.piece)||model.ids.includes(payload.piece))throw Error('Choose a piece from this language.');
      var to=target.dataset.puzzleDrop==='end'?model.ids.length:Number(target.dataset.puzzleDrop);
      if(!Number.isInteger(to)||to<0||to>model.ids.length)throw Error('Invalid drop position.');model.ids.splice(to,0,payload.piece);model.active=payload.piece;
    }else{var to=target.dataset.puzzleDrop==='end'?model.ids.length-1:Number(target.dataset.puzzleDrop);model.ids=movePiece(model.ids,payload.position,to);}
    composePieces(model.pack,model.ids);nabuPuzzleRender();
  }catch(e){nabuDialogError(e);}
});
