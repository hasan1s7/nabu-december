#!/usr/bin/env python3
"""Render actual evaluator outputs. No human data; no invented chart values."""
import json
import sys
import textwrap
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

folder=Path(sys.argv[1] if len(sys.argv)>1 else 'docs/days23-evaluation')
data=json.loads((folder/'results.json').read_text())
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':10,'axes.spines.top':False,'axes.spines.right':False})
names={'requested_help_only':'Requested help only','fixed_rule':'Fixed rule','uncertainty_aware':'Uncertainty heuristic','day_one_target':'Day One target','stopping':'One-step stopping'}
colors=['#8a94a6','#4263eb','#9b59b6','#e79b32','#138b75']
fig,axes=plt.subplots(1,3,figsize=(14,4.6))
reference=[s for s in data['summaries'] if s['scenario']=='reference']
for ax,metric,label in zip(axes,['retention','interventions','readingSeconds'],['48-hour latent retention','Interventions per learner','Reading time (seconds)']):
 for i,s in enumerate(reference):
  m=s['metrics'][metric]
  ax.barh(i,m['mean'],xerr=1.96*m['standardError'],color=colors[i],capsize=3)
 ax.set_yticks(range(len(reference)),[names[s['policy']] for s in reference] if ax is axes[0] else [])
 ax.invert_yaxis();ax.set_xlabel(label);ax.grid(axis='x',alpha=.15)
fig.suptitle(f"Common {data['budgetSeconds']:,}-second budget: simulated retention, burden and media coverage",fontsize=13)
fig.text(.5,.01,f"Synthetic assumptions only • {data['learners']:,} simulated learners • bars show Monte Carlo uncertainty, not scientific-model validity",ha='center',fontsize=9)
fig.tight_layout(rect=(0,.05,1,.93));fig.savefig(folder/'01_matched_time.png',dpi=180);plt.close(fig)

fig,axes=plt.subplots(2,1,figsize=(max(13,len(data['scenarios'])*1.05),8.4),sharex=True)
scenarios=[x['id'] for x in data['scenarios']]
for policy,color in zip(data['policies'],colors):
 rows=[next(s for s in data['summaries'] if s['scenario']==scenario and s['policy']==policy) for scenario in scenarios]
 for ax,key in zip(axes,['retention','netUtility']):
  vals=[s['pairedVsRequestedHelp'][key] for s in rows]
  ax.errorbar(range(len(rows)),[v['mean'] for v in vals],yerr=[1.96*v['standardError'] for v in vals],label=names[policy],color=color,marker='o',capsize=2,linewidth=1)
for ax,label in zip(axes,['Retention difference','Authored net-utility difference']):ax.axhline(0,color='#888',linewidth=.8);ax.set_ylabel(label);ax.grid(alpha=.15)
axes[0].legend(ncol=3,fontsize=9);axes[1].set_xticks(range(len(scenarios)),[textwrap.fill(s.replace('_',' '),18) for s in scenarios],rotation=32,ha='right')
fig.suptitle('Stress tests: paired differences from requested-help-only baseline',fontsize=13)
fig.text(.5,.01,'All effects and costs are synthetic; a policy can help under one assumption and lose under another.',ha='center',fontsize=9)
fig.tight_layout(rect=(0,.05,1,.95));fig.savefig(folder/'02_stress.png',dpi=180);plt.close(fig)

fig,axes=plt.subplots(1,2,figsize=(11,4.8))
rows=data['exact']['fixedHistories'];labels=[r['id'].replace('-',' ') for r in rows]
axes[0].barh(labels,[r['posteriorTotalVariation'] for r in rows],color='#4263eb');axes[0].set_xlabel('Posterior total variation after factorization')
axes[1].barh(range(len(rows)),[abs(r['exactPrediction']-r['factorizedPrediction']) for r in rows],color='#138b75');axes[1].set_yticks(range(len(rows)),[]);axes[1].set_xlabel('Compound-response prediction error')
for ax in axes:ax.invert_yaxis();ax.grid(axis='x',alpha=.15)
fig.suptitle('Same histories, different retained dependence',fontsize=13)
fig.text(.5,.01,'Exact finite hypotheses, declared priors and likelihoods. This does not establish psychological identifiability.',ha='center',fontsize=9)
fig.tight_layout(rect=(0,.05,1,.94));fig.savefig(folder/'03_joint_inference.png',dpi=180);plt.close(fig)
print(json.dumps({'plots':['01_matched_time.png','02_stress.png','03_joint_inference.png'],'source':str(folder/'results.json')}))
