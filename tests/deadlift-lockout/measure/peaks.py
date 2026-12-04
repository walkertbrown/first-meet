import json,sys
# Each rep top: frames where hip > 120 in a run; report max hip, max knee, best min(hip,knee), and how long both stay over X.
d=json.load(open(sys.argv[1])); a=float(sys.argv[2]) if len(sys.argv)>2 else 0; b=float(sys.argv[3]) if len(sys.argv)>3 else 1e9
rows=[r for r in d['rows'] if r['hip'] is not None and a*1000<=r['t']<=b*1000]
tops=[];cur=[]
for r in rows:
    if r['hip']>120: cur.append(r)
    elif cur: tops.append(cur); cur=[]
if cur: tops.append(cur)
def hold(c,x):
    best=run=0;prev=None
    for r in c:
        if min(r['hip'],r['knee'])>x: run=(run+(r['t']-prev) if prev is not None and run>=0 else 0); prev=r['t']; best=max(best,run)
        else: run=-1;prev=None; run=0
    return best/1000
for c in tops:
    if len(c)<3: continue
    m=max(c,key=lambda r:min(r['hip'],r['knee']))
    print(f"top {c[0]['t']/1000:6.2f}-{c[-1]['t']/1000:6.2f}s  max hip {max(r['hip'] for r in c):5.1f}  max knee {max(r['knee'] for r in c):5.1f}  best both {min(m['hip'],m['knee']):5.1f} at {m['t']/1000:.2f}  held over 165/160/155/150: " + '/'.join(f"{hold(c,x):.2f}" for x in (165,160,155,150)))
