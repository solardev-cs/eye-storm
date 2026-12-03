import json, numpy as np
d=json.load(open('data/caso-tupancireta-20261120-glm.json')); tr=np.array(d['track']); T=(-29.0894,-53.8267); IMPACT=6*3600+19*60
def xy(lat,lon): return ((lon-T[1])*111.32*np.cos(np.radians(T[0])), (lat-T[0])*110.57)
def hm(s,loc=False):
    s=int(s)-(3*3600 if loc else 0); return f"{(s//3600)%24:02d}:{(s%3600)//60:02d}"
rows=[]
for i in range(6,39):
    w=tr[i-6:i+1]  # last 30 min
    X=np.array([xy(a,b) for a,b in w[:,1:3]]); t=w[:,0]
    vx=np.polyfit(t,X[:,0],1)[0]; vy=np.polyfit(t,X[:,1],1)[0]
    p=X[-1]; v=np.array([vx,vy]); sp=np.linalg.norm(v)
    tc=-(p@v)/(v@v)            # time of closest approach (s)
    miss=np.linalg.norm(p+v*tc)
    rows.append((hm(t[-1]),hm(t[-1],True),round(np.linalg.norm(p)),round(sp*3600),hm(t[-1]+tc,True),round((t[-1]+tc-IMPACT)/60),round(miss,1),round((IMPACT-t[-1])/60)))
print("hora_UTC hora_local dist_km vel_kmh ETA_local erro_min passa_a_km antecedencia_real_min")
for r in rows: print(*r)
