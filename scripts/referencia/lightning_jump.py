import json, numpy as np
d=json.load(open('data/caso-tupancireta-20261120-glm.json')); st=d['start_utc_s']
def hm(s,loc=False):
    s=int(s)-(3*3600 if loc else 0); return f"{(s//3600)%24:02d}:{(s%3600)//60:02d}"
for key in ['c20','c12']:
    c=np.array(d[key],float)
    fr=c.reshape(-1,2).mean(1)            # 2-min periods, flashes/min
    t=st+np.arange(len(fr))*120+120       # end of period
    dfr=np.diff(fr)/2.0                   # fl/min/min
    jumps=[]
    for i in range(5,len(dfr)):
        sig=np.std(dfr[i-5:i],ddof=0)
        if fr[i+1]>=10 and sig>0 and dfr[i]>2*sig: jumps.append((hm(t[i+1]),hm(t[i+1],True),round(dfr[i],2),round(sig,2),fr[i+1]))
    print(key,'jumps (UTC, local, DFRDT, sigma, FR):')
    for j in jumps: print('  ',j)
    # 10-min rate summary
    r10=c.reshape(-1,10).sum(1)/10
    print(key,'10-min mean rate:',' '.join(f"{hm(st+i*600)}={v:.1f}" for i,v in enumerate(r10)))
# speed
tr=np.array(d['track'])
def km(a,b,c_,e): 
    x=(e-b)*111.32*np.cos(np.radians((a+c_)/2)); y=(c_-a)*110.57; return np.hypot(x,y)
for i0,i1 in [(13,39),(1,13),(39,47)]:
    a,b=tr[i0],tr[i1]; dd=km(a[1],a[2],b[1],b[2]); dt=(b[0]-a[0])/3600
    print(f"speed {hm(a[0])}-{hm(b[0])}Z: {dd:.0f} km / {dt*60:.0f} min = {dd/dt:.0f} km/h, bearing", round(np.degrees(np.arctan2((b[2]-a[2])*np.cos(np.radians(a[1])),(b[1]-a[1])))%360))
