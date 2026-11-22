/* Keep the existing layout/study windows operable from the keyboard.
   This changes focus management, not the reader's layout or evidence semantics. */
var nabuLayoutShowing=false,nabuLayoutOpener=null,nabuLayoutOpenerKey=null;
var nabuLayoutBackground=new Map();
function nabuControlKey(el){
  if(!el||el===document.body)return null;
  var attrs={};['id','data-act','data-v','data-k','data-id','data-nabu','data-n','data-li'].forEach(function(k){
    if(el.hasAttribute(k))attrs[k]=el.getAttribute(k);
  });
  return Object.keys(attrs).length?{tag:el.tagName,attrs:attrs}:null;
}
function nabuFindControl(root,key){
  if(!root||!key)return null;
  return Array.from(root.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')).find(function(el){
    return el.tagName===key.tag&&Object.keys(key.attrs).every(function(k){return el.getAttribute(k)===key.attrs[k];})&&!el.disabled&&!el.closest('[hidden]');
  })||null;
}
function nabuLayoutControls(root){
  return Array.from(root.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')).filter(function(el){
    return !el.disabled&&el.tabIndex>=0&&!el.closest('[hidden]')&&el.getAttribute('aria-hidden')!=='true';
  });
}
function nabuLayoutInert(active){
  if(active){
    Array.from(document.body.children).forEach(function(el){
      if(el.id==='modal'||el.id==='nabu-dialog'||/^(SCRIPT|STYLE)$/.test(el.tagName))return;
      if(!nabuLayoutBackground.has(el))nabuLayoutBackground.set(el,el.hasAttribute('inert'));
      el.setAttribute('inert','');
    });
  }else{
    nabuLayoutBackground.forEach(function(was,el){if(!was)el.removeAttribute('inert');});nabuLayoutBackground.clear();
  }
}
document.addEventListener('click',function(ev){
  var el=ev.target.closest&&ev.target.closest('[data-act]');
  if(el&&!nabuLayoutShowing&&['open-layout','open-table','open-study','lib-study'].includes(el.dataset.act)){
    nabuLayoutOpener=el;nabuLayoutOpenerKey=nabuControlKey(el);
  }
},true);
var nabuAccessibleLayout=renderLayout;
renderLayout=function(){
  var outer=$('#modal'),active=document.activeElement,previous=nabuControlKey(active),wasInside=outer&&outer.contains(active);
  if(!nabuLayoutShowing&&!nabuLayoutOpener){nabuLayoutOpener=active;nabuLayoutOpenerKey=previous;}
  nabuAccessibleLayout();outer=$('#modal');
  if(!outer||outer.hidden){nabuLayoutShowing=false;nabuLayoutInert(false);return;}
  var dialog=outer.querySelector('[role="dialog"]');if(!dialog)return;
  dialog.setAttribute('aria-modal','true');
  if(outer.getAttribute('aria-label'))dialog.setAttribute('aria-label',outer.getAttribute('aria-label'));
  // One modal dialog in the accessibility tree, not a dialog nested in another.
  outer.removeAttribute('role');outer.removeAttribute('aria-modal');outer.removeAttribute('aria-label');
  nabuLayoutInert(true);
  if(!nabuLayoutShowing||wasInside){
    var focusTarget=wasInside&&nabuFindControl(dialog,previous)||nabuLayoutControls(dialog)[0];
    if(!focusTarget){dialog.tabIndex=-1;focusTarget=dialog;}
    focusTarget.focus({preventScroll:true});
  }
  nabuLayoutShowing=true;
};
var nabuAccessibleClose=closeWindow;
closeWindow=function(){
  var previous=nabuLayoutOpener,key=nabuLayoutOpenerKey;
  nabuAccessibleClose();nabuLayoutOpener=null;nabuLayoutOpenerKey=null;
  var target=previous&&previous.isConnected?previous:nabuFindControl(document,key);
  if(!target||target.closest('[hidden]'))target=$('#sheet .t.hit')||$('[data-act="open-study"]')||$('[data-nabu="account"]');
  if(target)target.focus({preventScroll:true});
};
document.addEventListener('keydown',function(ev){
  var outer=$('#modal'),account=$('#nabu-dialog');
  if(!outer||outer.hidden||(account&&!account.hidden))return;
  if(ev.key==='Escape'){ev.preventDefault();ev.stopImmediatePropagation();closeWindow();return;}
  if(ev.key!=='Tab')return;
  var dialog=outer.querySelector('[role="dialog"]'),list=dialog&&nabuLayoutControls(dialog);
  if(!list||!list.length){ev.preventDefault();return;}
  var first=list[0],last=list[list.length-1],current=document.activeElement;
  if(ev.shiftKey&&(current===first||!dialog.contains(current))){ev.preventDefault();last.focus();}
  else if(!ev.shiftKey&&(current===last||!dialog.contains(current))){ev.preventDefault();first.focus();}
},true);
