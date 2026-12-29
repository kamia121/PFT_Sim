import pandas as pd, numpy as np
m=pd.read_pickle('data/meta.pkl'); z=np.load('data/curves.npz'); flat,off=z['flat'],z['off']
W=8; out=[]
for i in range(len(m)):
    f=flat[off[i]:off[i+1]].astype(float)*m.SPAFACT[i]/1000
    r=dict(ok=False)
    if len(f)>120:
        V=np.concatenate([[0],np.cumsum(f)])
        s=(V[W:]-V[:-W])/(W*.01); k=int(np.argmax(s)); pef80=s[k]
        base_i=int(np.argmin(V[:k+W//2+1])); base=V[base_i]; V=V-base
        tm=(k+W/2)*.01; vm=(V[k]+V[k+W])/2; t0=tm-vm/pef80
        T=np.arange(len(V))*.01; at=lambda t: float(np.interp(t,T,V))
        end=int(np.argmax(V)); fvc=V.max()
        bev=at(t0)
        fl=np.convolve(f,np.ones(5)/5,'same')*100
        a=k+W; b=min(int((t0+1)*100),len(fl)-1)
        # cough: flow drops below half of the running level and then recovers by >=0.5 L/s
        cough=False
        if b>a+5:
            x=fl[a:b]; mn=np.minimum.accumulate(x); later=np.maximum.accumulate(x[::-1])[::-1]
            rise=x-mn; j=int(np.argmax(rise)); cough=bool(rise[j]>=.5 and mn[j]<.5*x[:max(1,j)].max() and rise[j]>=.5*max(mn[j],.0)) 
        first=int(np.argmax(np.abs(f)>0)); 
        r=dict(ok=len(V)*.01>=t0+1, t0=t0,bev=bev,fev1=at(t0+1),fev6=at(t0+6) if T[-1]>=t0+6 else np.nan,fvc=fvc,pef=pef80,fet=T[end]-t0,tail=T[-1]-t0,neg=base,lead=t0-first*.01,rise=tm-t0,cough=cough,v05=at(t0+.5))
    out.append(r)
d=pd.concat([m,pd.DataFrame(out)],axis=1)
demo=pd.read_pickle('data/DEMO_G.pkl')[['SEQN','RIDAGEYR','RIAGENDR']]; spx=pd.read_pickle('data/SPX_G.pkl')
d=d.merge(demo,on='SEQN',how='left'); d.to_csv('data/blows.csv',index=False)
p=d[(d.SPATTYPE.str.strip()=='Pre')&d.ok]
print('pre',(d.SPATTYPE.str.strip()=='Pre').sum(),'ok',len(p),'persons',p.SEQN.nunique())
g=p[p.SPAACC.str.strip()=='Y'].groupby('SEQN').agg(fev1=('fev1','max'),fvc=('fvc','max'),pef=('pef','max'),bev=('bev','min'),bevmax=('bev','max')).reset_index().merge(spx,on='SEQN')
for a,b in [('fev1','SPXNFEV1'),('fvc','SPXNFVC'),('pef','SPXNPEF')]:
    e=(g[a]*1000-g[b]).dropna(); print(a,len(e),'diff mL quantiles 1,10,50,90,99:',e.quantile([.01,.1,.5,.9,.99]).round(0).tolist())
q=p.merge(spx[['SEQN','SPXNEV','SPXNFEV1','SPXNFVC']],on='SEQN'); q=q.dropna(subset=['SPXNEV']); q['e']=(q.bev*1000-q.SPXNEV).abs(); mm=q.loc[q.groupby('SEQN').e.idxmin().dropna()]
print('CDC EV: nearest curve abs diff q',mm.e.quantile([.5,.9,.99]).tolist())
best=p[p.SPAACC.str.strip()=='Y'].assign(s=lambda x:x.fev1+x.fvc).sort_values('s').groupby('SEQN').tail(1).merge(spx[['SEQN','SPXNEV']],on='SEQN'); e=best.bev*1000-best.SPXNEV; print('EV vs best-sum blow',e.quantile([.05,.25,.5,.75,.95]).round(0).tolist())
lim=np.maximum(.1,.05*p.fvc); p=p.assign(over=p.bev>lim,over05=p.bev>np.maximum(.15,.05*p.fvc))
print(pd.crosstab(p.SPAQEFF,[p.over,p.cough])); print('lead s',p.lead.describe().round(2).to_dict()); print('neg',(p.neg<-.05).mean()); print(p.over05.sum())
