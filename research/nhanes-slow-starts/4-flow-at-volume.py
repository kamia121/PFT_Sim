# Flow at the same exhaled volume: slow over prompt blows of one adult.
import pandas as pd, numpy as np
d=pd.read_csv('data/blows.csv',low_memory=False); z=np.load('data/curves.npz'); flat,off=z['flat'],z['off']
d['row']=np.arange(len(d)); d=d[(d.SPATTYPE.str.strip()=='Pre')&(d.ok.astype(str)=='True')&(d.cough.astype(str)=='False')&(d.RIDAGEYR>=18)].copy()
d['slow']=d.bev>np.maximum(.1,.05*d.fvc); fr=np.array([.1,.15,.2,.3,.4,.5,.6])
def fv(r,F):
    f=flat[off[r.row]:off[r.row+1]]*r.SPAFACT/1000; V=np.cumsum(f)-r.neg; s=np.convolve(f,np.ones(5)/5,'same')*100
    return np.array([s[min(np.searchsorted(V,x*F),len(s)-1)] for x in fr])
out=[]
for sid,p in d.groupby('SEQN'):
    a,b=p[~p.slow.astype(bool)],p[p.slow.astype(bool)]
    if len(a)<2 or not len(b): continue
    F=a.fvc.mean(); b=b[(b.fvc/F-1).abs()<.05]
    if not len(b): continue
    A=np.mean([fv(r,F) for r in a.itertuples()],0); B=np.mean([fv(r,F) for r in b.itertuples()],0)
    out.append([a.fev1.mean()/F,*(B/A)])
o=np.array(out)
for l,h in [(.75,1),(.7,.75),(.65,.7),(0,.65)]:
    x=o[(o[:,0]>=l)&(o[:,0]<h),1:]; print(l,h,'n',len(x)); 
    for q in (25,50,75): print('  p%d'%q,dict(zip(fr,np.percentile(x,q,axis=0).round(2))))
