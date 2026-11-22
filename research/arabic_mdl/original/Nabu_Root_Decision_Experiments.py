#!/usr/bin/env python3
"""Nabu: exact morphological aliasing and a lossless artificial-table codec.

No human data. No claim of an Arabic corpus, learned grammar, calibrated learner
model or causal instructional effect. All effects and likelihoods are declared.
Stdlib only. Run: python3 Nabu_Root_Decision_Experiments.py --output results
"""
import argparse
import hashlib
import itertools
import json
import math
import random
import zlib
from fractions import Fraction as F
from pathlib import Path

SEED = 20261119
ALPHABET = 'abcdefghijklmnoq'  # Fixed shared 16-symbol artificial alphabet.
TEMPLATES = [
    (16, 0, 17, 8, 18, 0, 0),
    (12, 16, 0, 17, 14, 18, 0),
    (16, 0, 17, 17, 0, 18, 0),
    (0, 16, 17, 0, 18, 8, 0),
    (16, 14, 17, 0, 18, 8, 0),
    (8, 16, 0, 17, 0, 18, 14),
]

def value(x):
    return {'exact': str(x), 'value': float(x)}

def binomial(n, k, p):
    return F(math.comb(n, k)) * p**k * (1-p)**(n-k)

def diagnostics(k, actual_assistance=F(0), modeled_assistance=F(0),
                probe_cost=F(0), actual_effect_scale=F(1)):
    """Exact population value over two latent profiles and diagnostic counts.

    There are k root probes and k pattern probes. They do NOT change memory
    here. This isolates value of observation; real practice usually teaches.
    Root probes alone may have assistance: a known fraction of the remaining
    skill gap is supplied. Pattern probes are unaided. Policy assumes alpha=.25.
    Only final targeted lesson changes memory, by an assumed causal law.
    """
    profiles = [(F(2, 5), F(9, 10)), (F(9, 10), F(2, 5))]
    alpha, cost, guess, slip = F(1, 4), F(1, 200), F(1, 20), F(1, 20)
    gain = [[alpha*p*(1-r), alpha*r*(1-p)] for r,p in profiles]
    def probability(profile, assistance):
        r,p = profile
        return (guess+(1-guess-slip)*(assistance+(1-assistance)*r),
                guess+(1-guess-slip)*p)
    actual_q = [probability(p, actual_assistance) for p in profiles]
    assumed_q = [probability(p, modeled_assistance) for p in profiles]
    utility, correct, total_mass = F(0), F(0), F(0)
    for kr,kp in itertools.product(range(k+1), repeat=2):
        ls = [binomial(k,kr,qr)*binomial(k,kp,qp) for qr,qp in assumed_q]
        posterior = [z/sum(ls) for z in ls]
        estimated = [sum(posterior[t]*gain[t][a] for t in range(2))-cost
                     for a in range(2)] + [F(0)]
        action = max(range(3), key=lambda a:estimated[a])
        for t,(qr,qp) in enumerate(actual_q):
            mass = F(1,2)*binomial(k,kr,qr)*binomial(k,kp,qp)
            total_mass += mass
            reward = actual_effect_scale*gain[t][action]-cost if action<2 else F(0)
            utility += mass*(reward-2*k*probe_cost)
            correct += mass*(action==t)
    assert total_mass == 1
    return {'probes_per_component':k, 'total_probes':2*k,
            'actual_root_assistance':str(actual_assistance),
            'modeled_root_assistance':str(modeled_assistance),
            'probe_cost_each':str(probe_cost),
            'actual_effect_scale':str(actual_effect_scale),
            'probability_correct_target':value(correct),'net_value':value(utility)}

def surface(root, pattern):
    return ''.join(root[t-16] if t>=16 else ALPHABET[t] for t in pattern)

def bits_int(x,n):
    assert 0<=x<2**n
    return format(x,'0%db'%n)

def encode(roots, patterns, forms, structured):
    """Fixed decoder; dimensions sent in 24 bits plus a one-bit codec selector.

    Both codecs encode the same ordered, root-by-pattern table. Root labels,
    family row order and pattern-column side information are assumed agreed.
    Structured codec explicitly sends every root character, template token,
    exception bit and exception surface. It does NOT encode arbitrary text.
    """
    n,m,L = len(roots),len(patterns),len(forms[0])
    assert all(len(w)==L for w in forms)
    b = str(int(structured))+bits_int(n,8)+bits_int(m,8)+bits_int(L,8)
    def chars(w):
        return ''.join(bits_int(ALPHABET.index(c),4) for c in w)
    if not structured:
        return b+''.join(chars(w) for w in forms)
    b += ''.join(chars(r) for r in roots)
    b += ''.join(bits_int(t,5) for p in patterns for t in p)
    expected = [surface(r,p) for r in roots for p in patterns]
    for w,e in zip(forms,expected):
        b += '0' if w==e else '1'+chars(w)
    return b

def decode(b, allow_padding=False):
    pos=0
    def take(n):
        nonlocal pos
        z=int(b[pos:pos+n],2);pos+=n;return z
    structured,n,m,L=take(1),take(8),take(8),take(8)
    def chars(length):
        return ''.join(ALPHABET[take(4)] for _ in range(length))
    if not structured:
        out=[chars(L) for _ in range(n*m)]
    else:
        roots=[chars(3) for _ in range(n)]
        pats=[tuple(take(5) for _ in range(L)) for _ in range(m)]
        out=[]
        for r in roots:
            for p in pats:
                out.append(chars(L) if take(1) else surface(r,p))
    if allow_padding:
        # Dimensions and exception flags determine the complete payload. The
        # decoder needs no external bit length: only a final partial byte of
        # zero padding is permitted after parsing the entire table.
        padding=b[pos:]
        assert len(padding)<8 and set(padding)<={'0'}
    else:
        assert pos==len(b)
    return out

def packed(b):
    padded=b+'0'*((-len(b))%8)
    return bytes(int(padded[i:i+8],2) for i in range(0,len(padded),8))

def decode_bytes(payload):
    return decode(''.join(format(byte,'08b') for byte in payload),allow_padding=True)

def codec_experiment():
    rng=random.Random(SEED)
    consonants='bcdfghjklmnq'
    roots=sorted(rng.sample([''.join(r) for r in itertools.product(consonants,repeat=3)],32))
    regular=[surface(r,p) for r in roots for p in TEMPLATES]
    permutation=list(range(len(regular)));rng.shuffle(permutation)
    rows=[]; checks=[]
    for fraction in (0,.25,.5,.75,1):
        forms=regular.copy()
        for i in permutation[:round(len(forms)*fraction)]:
            w=forms[i]
            while w==regular[i]:w=''.join(rng.choice(ALPHABET) for _ in range(7))
            forms[i]=w
        rows.append((f'exceptions_{fraction:.2f}',forms))
    scrambled=regular.copy();rng.shuffle(scrambled)
    rows.append(('scrambled_cells_frozen_structure',scrambled))
    output=[]
    for scenario,forms in rows:
        raw=encode(roots,TEMPLATES,forms,False)
        factored=encode(roots,TEMPLATES,forms,True)
        assert decode(raw)==decode(factored)==forms
        selected=min((raw,factored),key=len)
        generic=zlib.compress(packed(raw),9)
        assert zlib.decompress(generic)==packed(raw)
        assert decode_bytes(packed(raw))==forms
        assert decode_bytes(packed(factored))==forms
        assert decode_bytes(packed(selected))==forms
        assert decode_bytes(zlib.decompress(generic))==forms
        actual_exceptions=sum(a!=b for a,b in zip(forms,regular))
        assert len(raw)==25+32*6*7*4
        assert len(factored)==25+32*3*4+6*7*5+32*6+actual_exceptions*7*4
        output.append({'scenario':scenario,'cells':len(forms),'exceptions':actual_exceptions,
            'raw_bits':len(raw),'factored_bits':len(factored),
            'selected_bits':len(selected),'raw_padded_bytes':len(packed(raw)),
            'factored_padded_bytes':len(packed(factored)),
            'selected_padded_bytes':len(packed(selected)),
            'zlib_raw_bytes':len(generic),'round_trip_passed':True,
            'factored_sha256':hashlib.sha256(packed(factored)).hexdigest()})
        checks.append(scenario+': raw, factored, selected and zlib round-trip from bytes without external bit length')
    return {'scope':'Artificial finite table, known row/column structure; templates supplied, not learned. Not Arabic or a linguistic generalization experiment.',
      'seed':SEED,'alphabet':ALPHABET,'roots':roots,'templates':TEMPLATES,
      'shared_decoder':'fixed alphabet, root length 3, row-major ordering; 24 dimension bits and codec selector charged',
      'rows':output,'checks':checks}

def exact_results():
    x,y,alpha,cost=F(2,5),F(9,10),F(1,4),F(1,200)
    high,low=alpha*y*(1-x),alpha*x*(1-y)
    oracle,merged=high-cost,(high+low)/2-cost
    assert x*y==F(9,25) and oracle==F(13,100) and merged==F(27,400)
    assert oracle-merged==alpha*(y-x)/2==F(1,16)
    regular=[diagnostics(k) for k in range(9)]
    cost_low=[diagnostics(k,probe_cost=F(1,500)) for k in range(9)]
    cost_high=[diagnostics(k,probe_cost=F(1,100)) for k in range(9)]
    assisted=[diagnostics(k,F(4,5),F(4,5)) for k in range(9)]
    ignored=[diagnostics(k,F(4,5),F(0)) for k in range(9)]
    zero_effect=[diagnostics(k,actual_effect_scale=F(0)) for k in range(9)]
    assert regular[0]['net_value']['exact']==str(merged)
    assert all(b['net_value']['value']>=a['net_value']['value']-1e-14 for a,b in zip(regular,regular[1:]))
    assert all(r['net_value']['exact']=='-1/200' for r in zero_effect)
    assert all(r['net_value']['value']<=float(oracle)+1e-14 for r in regular)
    return {'model':'Independent root/pattern operations; two equally likely profiles; known slip/guess=.05 for probes; lesson alpha=.25,cost=.005; probes affect observation only.',
      'aliasing':{'x':str(x),'y':str(y),'alpha':str(alpha),'lesson_cost':str(cost),
        'baseline_success':value(x*y),'oracle':value(oracle),'merged':value(merged),
        'irreducible_regret':value(oracle-merged)},
      'diagnostic_series':{'free':regular,'probe_cost_0.002':cost_low,'probe_cost_0.010':cost_high,
        'assistance_recorded':assisted,'assistance_ignored':ignored,'no_true_learning_effect':zero_effect},
      'checks':['aliasing values verified exactly','root/pattern regret equals alpha*(y-x)/2',
                'every diagnostic probability tree sums to one',
                'free correctly modeled information cannot reduce value',
                'diagnostic value never exceeds informed oracle',
                'zero true teaching effect makes paid lessons harmful']}

def fair_delay_results():
    """Exact fixed-delivery comparison with cancellation in BOTH policy classes.

    X=0 needs explanation, X=1 retrieval; P(X)=1/2. S has symmetric accuracy
    q and Z is an independent busy flag with P(Z=1)=1/2. Both classes see the
    SAME (S,Z) at delivery and may cancel for zero payoff. The early class
    precommits E or R before seeing (S,Z), then may execute that content or
    cancel. The late class may choose E, R, or cancel. No signal acquisition
    cost, teaching effect of the signal, extra delay, or timing optimization.
    """
    payoff=((F(4),F(-1)),(F(1),F(5)))
    busy_cost=F(8)
    observations=list(itertools.product(range(2),repeat=2))
    obs_index={o:i for i,o in enumerate(observations)}
    # Count plans, not distinct delivery maps: all-cancel occurs in both early
    # content commitments. Every early map is in the late feasible class.
    early=[(content,tuple(content if execute else 2 for execute in keep))
           for content in range(2)
           for keep in itertools.product(range(2),repeat=4)]
    late=list(itertools.product(range(3),repeat=4))
    assert len(early)==32 and len(late)==81
    assert all(policy in late for _,policy in early)
    def solve(q):
        worlds=[(x,s,z,F(1,4)*(q if s==x else 1-q))
                for x,s,z in itertools.product(range(2),repeat=3)]
        assert sum(row[3] for row in worlds)==1
        def utility(policy):
            total=F(0)
            for x,s,z,probability in worlds:
                action=policy[obs_index[(s,z)]]
                total+=probability*(payoff[x][action]-busy_cost*z if action<2 else 0)
            return total
        early_rows=[(utility(policy),content,policy) for content,policy in early]
        late_rows=[(utility(policy),policy) for policy in late]
        early_best=max(early_rows,key=lambda row:row[0])
        late_best=max(late_rows,key=lambda row:row[0])
        by_content=[max(row[0] for row in early_rows if row[1]==content)
                    for content in range(2)]
        assert late_best[0]>=early_best[0]
        assert early_best[0]==F(5,4)
        assert late_best[0]==max(F(5,4),F(9,4)*q)
        return {'signal_accuracy':str(q),
                'early_E_with_delivery_cancellation':value(by_content[0]),
                'early_R_with_delivery_cancellation':value(by_content[1]),
                'best_early_content_with_delivery_cancellation':value(early_best[0]),
                'late_content_with_delivery_cancellation':value(late_best[0]),
                'late_minus_early':value(late_best[0]-early_best[0]),
                'best_early_content':['E','R'][early_best[1]],
                'early_delivery_actions':[['E','R','cancel'][a] for a in early_best[2]],
                'late_delivery_actions':[['E','R','cancel'][a] for a in late_best[1]]}
    grid=[solve(F(1,2)+F(i,200)) for i in range(101)]
    example=grid[60]
    assert example['signal_accuracy']=='4/5'
    assert example['best_early_content_with_delivery_cancellation']['exact']=='5/4'
    assert example['late_content_with_delivery_cancellation']['exact']=='9/5'
    assert example['late_minus_early']['exact']=='11/20'
    return {'scope':'Fixed common delivery time and signal; known model; early content may cancel, late content may change or cancel. No intervention-time optimization or human data.',
            'actions':['E','R','cancel'],
            'payoff_by_X':[[4,-1],[1,5]],'busy_cost':8,
            'prior_X_1':'1/2','probability_busy':'1/2',
            'observation_order':[list(o) for o in observations],
            'signal_cost':0,'signal_teaching_effect':0,
            'enumerated_early_content_cancellation_plans':32,
            'enumerated_late_delivery_plans':81,
            'grid_points':101,'example_q_0_8':example,'accuracy_grid':grid,
            'checks':['Each eight-world probability tree sums to one',
                      'Both policy classes can cancel with zero payoff',
                      'Every early feasible delivery map is late-feasible',
                      'Exhaustive optimization of both classes at 101 signal accuracies',
                      'Early value equals 5/4 across the grid',
                      'Late value equals max(5/4,9*q/4) across the grid',
                      'At q=4/5, early=5/4, late=9/5, gain=11/20']}

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--output',default='root-results');args=ap.parse_args()
    out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
    results={'status':'Executed artificial examples; no human efficacy or new foundational theorem claimed.',
      'design_status':'Exploratory protocol fixed in this script before reporting; not preregistered.',
      'source_sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
      'exact':exact_results(),'codec':codec_experiment(),'fair_delay':fair_delay_results()}
    (out/'root_decision_results.json').write_text(json.dumps(results,indent=2)+'\n')
    print(json.dumps({'aliasing':results['exact']['aliasing'],'codec':results['codec']['rows'],
      'diagnostics_k2':{name:rows[2] for name,rows in results['exact']['diagnostic_series'].items()},
      'fair_delay_q_0_8':results['fair_delay']['example_q_0_8']},indent=2))

if __name__=='__main__':main()
