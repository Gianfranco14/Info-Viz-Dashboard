import pandas as pd, numpy as np, re
import os
HERE=os.path.dirname(os.path.abspath(__file__))
T=os.path.join(os.environ.get('PREP_INPUTS', os.path.join(HERE,'inputs')),'PLACES_tract_2025.csv')
cols=['StateAbbr','StateDesc','CountyName','CountyFIPS','TractFIPS','TotalPopulation','TotalPop18plus',
 'DEPRESSION_CrudePrev','DEPRESSION_Crude95CI','MHLTH_CrudePrev','MHLTH_Crude95CI']
t=pd.read_csv(T,dtype=str,usecols=cols)
t['CountyFIPS']=t.CountyFIPS.str.zfill(5); t['TractFIPS']=t.TractFIPS.str.zfill(11)
for c in ['TotalPopulation','TotalPop18plus','DEPRESSION_CrudePrev','MHLTH_CrudePrev']:
    t[c]=pd.to_numeric(t[c].str.replace(',',''),errors='coerce')
def ci(s):
    m=s.str.extract(r'\(\s*([\d.]+),\s*([\d.]+)\)')
    return m[0].astype(float),m[1].astype(float)
t['dep_lo'],t['dep_hi']=ci(t.DEPRESSION_Crude95CI.fillna(''))
t['mh_lo'],t['mh_hi']=ci(t.MHLTH_Crude95CI.fillna(''))
t=t.drop_duplicates('TractFIPS')
raw=len(t)
t=t.dropna(subset=['DEPRESSION_CrudePrev','MHLTH_CrudePrev'])
t=t.rename(columns={'DEPRESSION_CrudePrev':'dep','MHLTH_CrudePrev':'mh','TotalPop18plus':'adults','TotalPopulation':'pop'})
t.to_pickle(os.path.join(HERE,'tracts.pkl'))
print(raw,len(t),t.CountyFIPS.nunique(),t.adults.isna().sum(), t.StateAbbr.nunique())
