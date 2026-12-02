import json,sys
d=json.load(open(sys.argv[1])); a=float(sys.argv[2]); b=float(sys.argv[3]); step=int(sys.argv[4]) if len(sys.argv)>4 else 3
rows=[r for r in d['rows'] if a*1000<=r['t']<=b*1000]
for r in rows[::step]:
    if r['hip'] is None: print(f"{r['t']/1000:6.2f}  -"); continue
    print(f"{r['t']/1000:6.2f} hip {r['hip']:6.1f} knee {r['knee']:6.1f} hipY {r['hipY']:6.1f} vis {r['vis']}")
