import {JSDOM,VirtualConsole} from 'jsdom';
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {LANGUAGES} from '../public/nabu-core.js';
const clone=x=>JSON.parse(JSON.stringify(x));
export const samples={en:'I read and understand.\nI read again.',ar:'أقرأُ وأفهمُ.\nأقرأُ مرةً أخرى.', 'zh-CN':'我阅读这个故事。\n我再次阅读。',fr:'Je comprends et je lis.\nJe lis encore.',ru:'Я читаю и понимаю.\nЯ читаю снова.',es:'Leo y entiendo.\nLeo otra vez.',de:'Ich lese und verstehe.\nIch lese wieder.',it:'Leggo e capisco.\nLeggo ancora.',ja:'私は文章を読みます。\nまた読みます。',ko:'저는 글을 읽습니다.\n다시 읽습니다.',pt:'Leio e compreendo.\nLeio novamente.',tr:'İYİ bir metni anlıyorum.\nTekrar okuyorum.'};
export function document(code='fr',index=0,extra={}){const language=LANGUAGES.find(x=>x[0]===code)[1];return {id:'text-'+index,title:language,sub:'',language,lang:code==='ar'?'ar':code==='zh-CN'?'zh':'latin',text:samples[code],tags:[],audio:'',gloss:{},status:{},lines:{},notes:{},size:26,added:0,opened:0,...extra};}
export function backend(docs=[document()],{available=true,guest=false}={}){
  const requests=[],jobs=new Map(),receipts=new Map(),histories=new Map(),documentIds=new Map();let state={v:3,view:docs[0]?.id||'library',sys:'en',texts:clone(docs)},revision=1,workspace={revision:0,workspace:{space:'read',productMode:null,sourceRef:null,position:{},intentRef:null,explanationLanguage:null,minutes:null}};
  const session={user:guest?null:{id:'account-a',handle:'alice'},csrf:guest?'':'csrf-a'};
  const response=(value,status=200)=>({ok:status>=200&&status<300,status,json:async()=>clone(value)});
  function canonicalize(value){
    return {...value,texts:value.texts.map(t=>{
      const old=state.texts.find(x=>x.id===t.id),changed=old&&(old.text!==t.text||old.language!==t.language),prior=old?._nabu;
      if(!documentIds.has(t.id))documentIds.set(t.id,randomUUID());const sourceHash=createHash('sha256').update(t.text).digest('hex'),code=LANGUAGES.find(x=>x[1]===t.language)?.[0];
      const result=clone(t);if(changed){histories.set(documentIds.get(t.id),(histories.get(documentIds.get(t.id))||[]).concat(clone(old)));for(const k of ['gloss','status','lines','notes','lt','qa','gl','ll','tl'])if(result[k])result[k]={};}
      result._nabu={documentId:documentIds.get(t.id),revision:(prior?.revision||0)+1,sourceHash,languageStatus:code?'resolved':'unresolved',sourceRef:code&&t.text.trim()?{contentId:'source-'+sourceHash.slice(0,20),version:1,language:code}:null,...(changed?{correction:{historicalDataPreserved:true,activeSourceBoundDataReset:true,previousSourceRef:prior?.sourceRef}}:{})};return result;
    })};
  }
  state=canonicalize(state);
  const api={requests,jobs,session,histories,delayRun:null,failExposure:false,get state(){return clone(state)},get revision(){return revision},get workspace(){return clone(workspace)}};
  api.fetch=async(path,opts={})=>{
    const body=opts.body?JSON.parse(opts.body):undefined;requests.push({path,method:opts.method||'GET',headers:opts.headers,body});
    if(path==='/api/session')return response(session);
    if(path==='/api/logout'){if(opts.headers['Content-Type']!=='application/json'||opts.body!=='{}')return response({},415);session.user=null;session.csrf='';return response({ok:true});}
    if(!session.user)return response({},401);
    if(opts.headers?.['X-Nabu-Account']!==session.user.id)return response({},403);
    if(path==='/api/lexa/capabilities')return response({languages:LANGUAGES.map(([code,name])=>({code,name})),provider:{available,limits:{maxContextUtf16:8000,taskItems:{'term-cards':15,'context-analysis':1,'line-translations':25,question:1}}}});
    if(path==='/api/lexa/state'&&opts.method==='POST'){
      if(receipts.has(body.requestId))return response(receipts.get(body.requestId));if(body.expectedRevision!==revision)return response({},409);
      state=canonicalize(body.state);revision++;const result={schemaVersion:1,revision,state};receipts.set(body.requestId,clone(result));return response(result);
    }
    if(path==='/api/lexa/state')return response({schemaVersion:1,revision,state});
    if(path==='/api/lexa/jobs'){
      if(receipts.has(body.requestId))return response({job:jobs.get(receipts.get(body.requestId).jobId)});
      const t=state.texts.find(x=>x._nabu.documentId===body.documentId);const job={id:randomUUID(),documentId:body.documentId,revision:1,status:'queued',task:body.task,items:body.items,outputLanguage:body.outputLanguage,sourceRef:t._nabu.sourceRef,sourceHash:t._nabu.sourceHash,applicableToCurrentSource:true};jobs.set(job.id,job);receipts.set(body.requestId,{jobId:job.id});return response({job});
    }
    const match=path.match(/^\/api\/lexa\/jobs\/([^/]+)(?:\/(run|cancel))?$/);
    if(match){const job=jobs.get(match[1]);if(!job)return response({},404);if(match[2]==='cancel'){job.status='cancelled';job.revision++;}else if(match[2]==='run'){
      job.status='running';job.revision++;if(api.delayRun)await api.delayRun;
      if(job.status==='running'){job.status='completed';job.revision++;const field={'term-cards':'card','context-analysis':'analysis','line-translations':'translation',question:'answer'}[job.task];job.result={items:[...job.items].reverse().map(item=>({id:item.id,[field]:job.task==='term-cards'?{v:10,r:'',m:'help-'+item.start+'-'+job.outputLanguage,l:'lemma',pos:'',d:[],p:[],f:'',c:'',n:'',h:'',root:'',rm:''}:job.task==='context-analysis'?{v:10,m:'translation',s:'structure',i:''}:'translated help'}))};}
    }return response({job});}
    if(path==='/api/lexa/exposures'){if(api.failExposure)return response({},503);const t=state.texts.find(x=>x._nabu.documentId===body.documentId);if(t&&body.expectedRevision!==t._nabu.revision)return response({},409);return response({receipt:true});}
    if(path==='/api/circuit/sources/exposure')return response({receipt:true});
    if(path==='/api/circuit/intake')return response({contentId:'excerpt-'+body.selectionStart+'-'+body.selectionEnd});
    if(path==='/api/circuit/keep')return response({saved:true});
    if(path==='/api/circuit/workspace'&&opts.method==='PUT'){workspace={revision:workspace.revision+1,workspace:body.workspace};return response(workspace);}
    if(path==='/api/circuit/workspace')return response(workspace);
    if(path.startsWith('/api/lexa/documents/'))return response({history:[{private:'old-source-secret'}]});
    if(path==='/api/lexa/import/preview')return response({digest:'digest',counts:{texts:body.snapshot.texts.length},issues:[]});
    throw Error('Unexpected fixture route '+path);
  };
  return api;
}
export async function page(api,{local={},narrow=false,beforeEval,bundle}={}){
  const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!e.message.includes('navigation'))errors.push(e);});
  const dom=new JSDOM(readFileSync(new URL('../public/lexa.html',import.meta.url),'utf8'),{url:'http://nabu.test/lexa',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});const w=dom.window;
  w.fetch=api.fetch;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.matchMedia=()=>({matches:narrow,addEventListener(){}});w.HTMLElement.prototype.scrollIntoView=function(){};w.URL.createObjectURL=()=> 'blob:fixture';w.URL.revokeObjectURL=()=>{};
  for(const [k,v] of Object.entries(local))w.localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v));
  if(beforeEval)beforeEval(w);
  w.eval(bundle??readFileSync(new URL('../public/lexa.js',import.meta.url),'utf8'));await w.NabuLexa.ready;
  return {dom,w,errors,click(selector){const el=w.document.querySelector(selector);if(!el)throw Error('Missing UI selector '+selector);el.click();return el;},close(){w.close();}};
}
export async function until(predicate,message='condition',timeout=2000){const end=Date.now()+timeout;while(!predicate()){if(Date.now()>end)throw Error('Timed out: '+message);await new Promise(r=>setTimeout(r,5));}}
