import pandas as pd, numpy as np, sys, time
t=time.time(); rows=[]; curves=[]
it=pd.read_sas('data/spxraw_g.sas7bdat',chunksize=4000,encoding='latin-1')
for ch in it:
    if not rows: print(ch.dtypes); print(ch.iloc[:3].astype(str).map(lambda s:s[:80]).T)
    for s in ch['SPXRAW']: curves.append(np.array([int(float(x)) for x in s.strip().strip(',').split(',') if x.strip() not in('','.')],dtype=np.int16))
    rows.append(ch.drop(columns='SPXRAW'))
m=pd.concat(rows,ignore_index=True); m['n']=[len(c) for c in curves]
print(m.shape,(m.n==m.SPXPTS).mean(),m.SPAQEFF.value_counts().to_dict(),time.time()-t)
m.to_pickle('data/meta.pkl'); np.savez('data/curves.npz',flat=np.concatenate(curves),off=np.cumsum([0]+[len(c) for c in curves]))
for f in ['SPX_G','DEMO_G']: pd.read_sas(f'data/{f}.xpt').to_pickle(f'data/{f}.pkl')
