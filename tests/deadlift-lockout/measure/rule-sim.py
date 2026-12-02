"""A plain re-telling of item 122 over the per-frame angle tracks here, run before it was built
(python3 -I rule-sim.py [long wait s], from this folder). The product's own run is ../lockout.ts.

The 5:41 AM rule (The Playner): Down! when hip > TOP and still (range <= TOL, opening <= GAIN) for SHORT s if hip and
knee are both >= W on this frame, else LONG s. Her top: the frame from window to Down!+0.5 s where min(hip, knee) is
highest. White: both >= W there. Red: highest hip in the span < RED. Else close."""
import json,os,sys
TOP,W,RED,SHORT,LONG,TOL,GAIN=140,160,140,0.2,0.8,10,2
if len(sys.argv)>1: LONG=float(sys.argv[1])
ATT=[('deadlift-demo','demo rep 1',0,4.1,'white'),('deadlift-demo','demo rep 2',4.1,7.4,'white'),
 ('dvids-548431','dvids-deadlift',0.5,34.3,'white'),('kG2ZVHfO1Rw','raj-200 (opens mid-pull)',0,21.0,'white'),
 ('kG2ZVHfO1Rw','raj-220',21.3,27.8,'white'),('YZynz4JM3YY','yz-deadlift',5.5,53.5,'white'),
 ('dreuqd5qrvs','warden-350-fail',0,14.0,'red'),('dreuqd5qrvs','warden-350',15.5,33.5,'white'),('dreuqd5qrvs','warden-360',44.6,60.5,'white')]
def run(clip,a,b):
    allr=[r for r in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),f'{clip}.track.json')))['rows'] if a*1000<=r['t']<=b*1000]
    st='loaded'; base=None; tor=[]; bent=False; win=None; hist=[]; reached=None; down=None; why=''
    for r in allr:
        t=r['t']/1000
        if st=='lifting' and t-win>=12: down=t; why='12 s clock'; break
        if r['hip'] is None: continue
        if st=='loaded':
            if r['hip']<90: bent=True
            if base is not None and len(tor)>=3 and base-r['hipY']>0.02*sum(tor)/len(tor) and bent and r['hip']>90: st='lifting'; win=t; continue
            if base is None or r['hipY']>base: base=r['hipY']
            tor.append(r['torso']); continue
        if reached is None and r['hip']>TOP: reached=t
        hist.append(r); hist=[h for h in hist if t-h['t']/1000<=LONG+1e-6]
        need=SHORT if (r['hip']>=W and r['knee']>=W) else LONG
        hs=[h for h in hist if t-h['t']/1000<=need+1e-6]
        if r['hip']>TOP and len(hs)>=3 and hs[0]['t']/1000<=t-need+0.07 and max(h['hip'] for h in hs)-min(h['hip'] for h in hs)<=TOL and r['hip']-hs[0]['hip']<=GAIN:
            down=t; why=f'still {need} s'; break
    if win is None: return f'window never opens'
    end=(down if down is not None else b)+0.5
    span=[r for r in allr if win<=r['t']/1000<=end and r['hip'] is not None]
    top=max(span,key=lambda r:min(r['hip'],r['knee']))
    hi=max(r['hip'] for r in span)
    call='white' if top['hip']>=W and top['knee']>=W else ('red no_lockout' if hi<RED else 'close borderline_lockout')
    dn=f'{down:.2f} ({why}, {down-reached:.2f} s after hip {TOP})' if down is not None and reached is not None else (f'{down:.2f} ({why})' if down else 'none in the stretch')
    hk=f"{r['hip']:.0f}/{r['knee']:.0f}" if down else ''
    return f"window {win:.2f}  Down! {dn}  at Down! hip/knee {hk}  top {top['t']/1000:.2f} hip {top['hip']:.0f} knee {top['knee']:.0f}  highest hip {hi:.0f}  -> {call}"
for c,i,a,b,eye in ATT: print(f'{i:26} eye {eye:5} {run(c,a,b)}')
