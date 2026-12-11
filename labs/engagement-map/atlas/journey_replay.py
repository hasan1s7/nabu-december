"""Paired, synthetic policy replay. Real E5 audit reused; no human outcomes."""
import argparse, json, math
from pathlib import Path
import numpy as np
# language-specific forms/contrasts are authored demonstration fixtures, not independent corpus evidence.
CASES=[
("en","I caught a cold.","cold","The water is cold.","cold"),
("ar","أصبت بزكام.","زكام","الماء بارد.","بارد"),
("zh-CN","我感冒了。","感冒","水很冷。","冷"),
("fr","J’ai attrapé un rhume.","rhume","L’eau est froide.","froide"),
("ru","У меня простуда.","простуда","Вода холодная.","холодная"),
("es","Tengo un resfriado.","resfriado","El agua está fría.","fría"),
("de","Ich habe eine Erkältung.","Erkältung","Das Wasser ist kalt.","kalt"),
("it","Ho un raffreddore.","raffreddore","L’acqua è fredda.","fredda"),
("ja","風邪をひいた。","風邪","水が冷たい。","冷たい"),
("ko","감기에 걸렸어요.","감기","물이 차가워요.","차가워요"),
("pt","Estou com um resfriado.","resfriado","A água está fria.","fria"),
("tr","Soğuk algınlığı geçirdim.","Soğuk algınlığı","Su soğuk.","soğuk")]
# equal 3 minutes per exercise; shortest is shortest to first production attempt, not time-to-fluency.
ACTIONS=[
  dict(id="read",name="Read and recognize",skill=0,channel="reading",cue="target visible",p=.90,q=.25,gain=[.20,.035,.015]),
  dict(id="listen",name="Listen and recognize",skill=0,channel="listening",cue="target audible",p=.86,q=.27,gain=[.19,.05,.025]),
  dict(id="recall",name="Supply the hidden word",skill=1,channel="writing",cue="meaning only",p=.90,q=.12,gain=[.05,.24,.04]),
  dict(id="speak",name="Make a fresh spoken reply",skill=2,channel="speaking",cue="new scene; target hidden",p=.87,q=.10,gain=[.035,.08,.21])]
PROFILES=[("Needs meaning",[.22,.15,.11]),("Knows meaning, not form",[.78,.18,.14]),("Knows form, little use",[.80,.73,.19]),("Ready to produce",[.88,.72,.69])]
POLICIES=["fixed","shortest","information","goal-aware"]
WORLDS=[("balanced",1.,1.,.85),("low transfer",.35,1.,.75),("high friction",1.,2.2,.85)]
def entropy(x):
 x=np.clip(x,1e-8,1-1e-8);return -x*np.log2(x)-(1-x)*np.log2(1-x)
def info(b,a):
 l=a["p"];q=a["q"];r=b*l+(1-b)*q
 return entropy(b)-r*entropy(b*l/r)-(1-r)*entropy(b*(1-l)/(1-r))
def choice(policy,belief,t,friction):
 if policy=="fixed":return t
 if policy=="shortest":return 3
 vals=[]
 for a in ACTIONS:
  k=a["skill"];v=info(belief[k],a)*(1-friction[k])
  if policy=="goal-aware":v=.40*v+.60*(1-belief[k])*a["gain"][k]*[.5,1.1,1.55][k]
  vals.append(v)
 return int(np.argmax(vals))
def one(baseline,draws,friction,policy,transfer,factor,retention):
 true=baseline.copy(); belief=np.array([.5,.5,.5]); histories=[]; actions=[]
 for t in range(4):
  j=choice(policy,belief,t,friction);a=ACTIONS[j];k=a["skill"];actions.append(j)
  # Missingness/help are not mistakes; recognition only updates recognition, production only production.
  u=draws[t,j]
  missing=u[0]<min(.8,friction[k]*factor); help=(not missing and k>0 and u[1]<.15)
  yes=bool(u[2]<a["q"]+(a["p"]-a["q"])*true[k]);before=float(belief[k])
  if not missing and not help:
   lh=a["p"] if yes else 1-a["p"]; l0=a["q"] if yes else 1-a["q"]
   belief[k]=belief[k]*lh/(belief[k]*lh+(1-belief[k])*l0)
  gain=np.array(a["gain"])*np.where(np.arange(3)==k,1,transfer)
  if missing:gain*=.05
  elif help:gain*=.55
  true+=gain*(1-true)
  # Model assumes learning transition; distinguish observation from transition.
  if not missing:belief[k]+=a["gain"][k]*(.55 if help else 1)*(1-belief[k])
  histories.append({"action":a["id"],"result":"unavailable" if missing else "help" if help else "correct" if yes else "incorrect","before":before,"after":float(belief[k])})
 return true,belief,actions,histories
def run(seed=20261210,reps=100):
 rng=np.random.default_rng(seed); results=[];trace=None
 for world,transfer,factor,retention in WORLDS:
  accum={p:{"48h":np.zeros(3),"30d":np.zeros(3),"actions":np.zeros(4),"errors":[],"first":0,"noSpeak":0,"n":0} for p in POLICIES}
  for li,case in enumerate(CASES):
   for pi,(name,base) in enumerate(PROFILES):
    for rep in range(reps):
     baseline=np.clip(np.array(base)+rng.normal(0,.12,3),.025,.975)
     # profile variability, not empirically estimated language effects
     friction=np.clip(rng.uniform(.03,.18,3)+np.array([.0,.04,.09]),0,.5)
     draws=rng.random((4,4,3)); checks=rng.random((2,3))
     for p in POLICIES:
      true,belief,acts,hist=one(baseline,draws,friction,p,transfer,factor,retention)
      z=accum[p]; z["n"]+=1
      for j in acts:z["actions"][j]+=1
      first=next((k+1 for k,a in enumerate(acts) if a==3),None)
      if first:z["first"]+=first
      else:z["noSpeak"]+=1
      for ti,(key,r) in enumerate([("48h",retention),("30d",retention*.45)]):
       held=baseline+(true-baseline)*r
       # fresh probes equally available; latent probability is not observed, scored response samples it
       prob=np.array([.25,.12,.10])+(np.array([.90,.90,.87])-np.array([.25,.12,.10]))*held
       z[key]+=checks[ti]<prob
      z["errors"].append(float(np.mean((belief-true)**2)))
      if world=="balanced" and li==0 and pi==1 and rep==0 and p=="goal-aware":trace={"profile":name,"history":hist,"trueEnd":true.tolist(),"beliefEnd":belief.tolist()}
  for p,z in accum.items():
   N=z["n"];results.append({"world":world,"policy":p,"n":N,"minutes":N*12,"48h":(z["48h"]/N).tolist(),"30d":(z["30d"]/N).tolist(),"actions":z["actions"].astype(int).tolist(),"brierLatent":float(np.mean(z["errors"])),"noSpeech":z["noSpeak"],"meanFirstSpeechMinutes":(3*z["first"]/(N-z["noSpeak"])) if N!=z["noSpeak"] else None})
 return {"seed":seed,"reps":reps,"worlds":len(WORLDS),"profiles":[x[0] for x in PROFILES],"cases":[{"lang":l,"illness":{"text":a,"span":b,"start":a.index(b),"end":a.index(b)+len(b),"concept":"health.cold"},"temperature":{"text":c,"span":d,"start":c.index(d),"end":c.index(d)+len(d),"concept":"qualities.cold"}}for l,a,b,c,d in CASES],"actions":ACTIONS,"results":results,"trace":trace,"limitations":"All learner histories, response likelihoods, transition gains and friction are assumed. Authored source fixtures and canonical vector audit are not native-reviewed. Held-out responses are simulated; no human effectiveness claim. Policies use the same 12 minutes, candidate menu and paired random draws per learner/world. First-speech is an attempt, not mastery."}
if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("--out",type=Path,required=True);p.add_argument("--reps",type=int,default=80);a=p.parse_args()
 data=run(reps=a.reps);a.out.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")));print([(r["world"],r["policy"],round(r["48h"][1]*100,2),round(r["48h"][2]*100,2),r["noSpeech"]) for r in data["results"]]);print("cases",len(data["cases"]),"profiles",len(data["profiles"]))
