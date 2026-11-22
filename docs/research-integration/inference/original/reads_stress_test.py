import numpy as np
import matplotlib.pyplot as plt
from pathlib import Path
OUT=Path(__file__).parent
rng=np.random.default_rng(20261119)
N=800; J=24
ability=rng.normal(0,1,N); group=rng.binomial(1,.35,N)
ability+=group*rng.normal(-.4,.35,N)
difficulty=rng.normal(0,.8,J); discr=rng.lognormal(0,.3,J)
cluster=rng.normal(0,1,(N,6)); item_cluster=np.arange(J)//4
assistance=rng.binomial(1,1/(1+np.exp(1.0+ability[:,None]-.45*difficulty[None,:])),(N,J))
def sigmoid(x):return 1/(1+np.exp(-np.clip(x,-25,25)))
def generate(rho,assist_gain=.9):
 z=discr[None,:]*(ability[:,None]-difficulty[None,:])+rho*cluster[:,item_cluster]+assist_gain*assistance
 return rng.binomial(1,sigmoid(z))
def fit_score(y,observed,assist_correction=0):
 # transparent baseline: smoothed raw score, assistance-adjusted if requested
 yy=np.where(observed,y-assist_correction*assistance,np.nan)
 return np.nanmean(yy,axis=1)
def metrics(est,truth):
 valid=np.isfinite(est); return np.sqrt(np.mean((est[valid]-truth[valid])**2)),np.mean(est[valid]-truth[valid])
# Oracle unassisted expected score under independent item model (known simulation parameters)
truth=sigmoid(discr[None,:]*(ability[:,None]-difficulty[None,:])).mean(axis=1)
scenarios=[]
for miss in [0,.15,.3,.5,.7]:
 for rho in [0,.35,.8]:
  for mechanism in ['MCAR','MNAR']:
   y=generate(rho)
   if mechanism=='MCAR': obs=rng.random((N,J))>miss
   else:
    propensity=sigmoid(-.9*ability[:,None]+.8*difficulty[None,:]+.6*(1-y))
    obs=rng.random((N,J))>np.clip(miss*propensity/propensity.mean(),0,.97)
   est=fit_score(y,obs)
   rmse,bias=metrics(est,truth)
   scenarios.append((miss,rho,mechanism,rmse,bias,np.mean(obs)))
fig,axs=plt.subplots(1,2,figsize=(12,4.5))
for rho in [0,.35,.8]:
 for mechanism,ls in [('MCAR','-'),('MNAR','--')]:
  sub=[s for s in scenarios if s[1]==rho and s[2]==mechanism]
  axs[0].plot([s[0] for s in sub],[s[3] for s in sub],marker='o',linestyle=ls,label=f'rho={rho}, {mechanism}')
  axs[1].plot([s[0] for s in sub],[s[4] for s in sub],marker='o',linestyle=ls,label=f'rho={rho}, {mechanism}')
axs[0].set(ylabel='RMSE vs oracle unassisted expectation',xlabel='Target missing fraction',title='Error under missingness + dependence')
axs[1].set(ylabel='Mean bias',xlabel='Target missing fraction',title='Directional error')
for ax in axs:ax.grid(alpha=.2)
axs[0].legend(fontsize=8,ncol=2);fig.tight_layout();fig.savefig(OUT/'reads_missing_correlation.png',dpi=170);plt.close(fig)
# assistance sensitivity
fig,axs=plt.subplots(1,2,figsize=(12,4.5))
for gain in [0,.45,.9,1.5]:
 y=generate(.35,gain);obs=np.ones((N,J),bool)
 estimates=[fit_score(y,obs,c) for c in [0,.15,.3,.45,.6]]
 axs[0].plot([0,.15,.3,.45,.6],[metrics(e,truth)[0] for e in estimates],marker='o',label=f'assistance logit gain={gain}')
 axs[1].plot([0,.15,.3,.45,.6],[metrics(e,truth)[1] for e in estimates],marker='o',label=f'gain={gain}')
axs[0].set(xlabel='Subtract per assisted response',ylabel='RMSE',title='Assistance correction sensitivity')
axs[1].set(xlabel='Subtract per assisted response',ylabel='Mean bias',title='Assistance confounding')
for ax in axs:ax.grid(alpha=.2);ax.legend(fontsize=8)
fig.tight_layout();fig.savefig(OUT/'reads_assistance.png',dpi=170);plt.close(fig)
# scorer disagreement: two noisy raters, systematic group drift
fig,axs=plt.subplots(1,2,figsize=(12,4.5))
y=generate(.35); base=y.mean(axis=1)
for flip in [.02,.08,.16,.28]:
 a=np.where(rng.random((N,J))<flip,1-y,y)
 b=np.where(rng.random((N,J))<flip+group[:,None]*.12,1-y,y)
 axs[0].scatter([flip],[np.mean(a!=b)],label=f'flip {flip:.2f}')
 axs[1].scatter([flip],[np.mean(b[group==1]-a[group==1])-np.mean(b[group==0]-a[group==0])],label=f'flip {flip:.2f}')
axs[0].set(xlabel='Base per-rater flip probability',ylabel='Observed disagreement',title='Scorer disagreement')
axs[1].set(xlabel='Base per-rater flip probability',ylabel='Group difference in B minus A',title='Differential scorer drift')
for ax in axs:ax.grid(alpha=.2)
fig.tight_layout();fig.savefig(OUT/'reads_scorers.png',dpi=170);plt.close(fig)
# learner heterogeneity calibration: overall vs groups, binning
fig,ax=plt.subplots(figsize=(7,5)); y=generate(.35);score=y.mean(axis=1)
for g in [0,1]:
 idx=group==g;edges=np.quantile(score[idx],np.linspace(0,1,9));edges=np.unique(edges)
 xs=[];ys=[]
 for l,r in zip(edges[:-1],edges[1:]):
  mask=idx&(score>=l)&(score<r if r<edges[-1] else score<=r)
  if mask.sum()>8:xs.append(score[mask].mean());ys.append(truth[mask].mean())
 ax.plot(xs,ys,marker='o',label=f'Simulated group {g}')
ax.plot([0,1],[0,1],'k--',alpha=.5,label='Ideal')
ax.set(xlabel='Observed assisted raw score',ylabel='Oracle unassisted expectation',title='Heterogeneity: group calibration',xlim=(0,1),ylim=(0,1));ax.legend();ax.grid(alpha=.2)
fig.tight_layout();fig.savefig(OUT/'reads_heterogeneity.png',dpi=170);plt.close(fig)
with open(OUT/'reads_results.csv','w') as f:
 f.write('target_missing,correlation_loading,missing_mechanism,rmse,bias,observed_fraction\n')
 for row in scenarios:f.write(','.join(map(str,row))+'\n')
print('baseline:',[s for s in scenarios if s[0]==0 and s[1]==0 and s[2]=='MCAR'][0]);print('worst:',max(scenarios,key=lambda s:s[3]));print('created plots')
