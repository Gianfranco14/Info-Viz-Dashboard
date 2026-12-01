"""Build the web data files for the Climate & Mental Health site.

Inputs : PLACES 2025 tract file (crude), Phase 2 county_analysis.csv (2023 weather),
         Phase 2 round2_state_table.csv (state weather, region), r3 correlations,
         optional PLACES 2025 county file (age-adjusted).
Outputs: site/data/*.json|csv and site/data/tracts/XX.csv
Rules  : one state number everywhere = sum(rate x adults) / sum(adults).
"""
import json, os, sys, math
import numpy as np, pandas as pd
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
UP = os.environ.get('PREP_INPUTS', os.path.join(HERE, 'inputs')) + '/'
OUT = os.path.join(HERE, '..', 'data') + '/'
COUNTY_FILE = sys.argv[1] if len(sys.argv) > 1 else UP + 'PLACES_county_2025.csv'

t = pd.read_pickle(os.path.join(HERE, 'tracts.pkl'))
st_tab = pd.read_csv(UP + 'round2_state_table.csv').set_index('StateAbbr')
ca = pd.read_csv(UP + 'county_analysis.csv', dtype={'CountyFIPS': str})
corr = pd.read_csv(UP + 'r3_f1_correlations.csv')

NAMES = dict(AL='Alabama', AK='Alaska', AZ='Arizona', AR='Arkansas', CA='California', CO='Colorado',
    CT='Connecticut', DE='Delaware', DC='District of Columbia', FL='Florida', GA='Georgia', HI='Hawaii',
    ID='Idaho', IL='Illinois', IN='Indiana', IA='Iowa', KS='Kansas', KY='Kentucky', LA='Louisiana',
    ME='Maine', MD='Maryland', MA='Massachusetts', MI='Michigan', MN='Minnesota', MS='Mississippi',
    MO='Missouri', MT='Montana', NE='Nebraska', NV='Nevada', NH='New Hampshire', NJ='New Jersey',
    NM='New Mexico', NY='New York', NC='North Carolina', ND='North Dakota', OH='Ohio', OK='Oklahoma',
    OR='Oregon', PA='Pennsylvania', RI='Rhode Island', SC='South Carolina', SD='South Dakota',
    TN='Tennessee', TX='Texas', UT='Utah', VT='Vermont', VA='Virginia', WA='Washington',
    WV='West Virginia', WI='Wisconsin', WY='Wyoming')

NEIGH = dict(AL='FL GA MS TN', AK='', AZ='CA CO NM NV UT', AR='LA MO MS OK TN TX', CA='AZ NV OR',
    CO='AZ KS NE NM OK UT WY', CT='MA NY RI', DE='MD NJ PA', DC='MD VA', FL='AL GA', GA='AL FL NC SC TN',
    HI='', ID='MT NV OR UT WA WY', IL='IA IN KY MO WI', IN='IL KY MI OH', IA='IL MN MO NE SD WI',
    KS='CO MO NE OK', KY='IL IN MO OH TN VA WV', LA='AR MS TX', ME='NH', MD='DE PA VA WV DC',
    MA='CT NH NY RI VT', MI='IN OH WI', MN='IA ND SD WI', MS='AL AR LA TN', MO='AR IA IL KS KY NE OK TN',
    MT='ID ND SD WY', NE='CO IA KS MO SD WY', NV='AZ CA ID OR UT', NH='MA ME VT', NJ='DE NY PA',
    NM='AZ CO OK TX', NY='CT MA NJ PA VT', NC='GA SC TN VA', ND='MN MT SD', OH='IN KY MI PA WV',
    OK='AR CO KS MO NM TX', OR='CA ID NV WA', PA='DE MD NJ NY OH WV', RI='CT MA', SC='GA NC',
    SD='IA MN MT ND NE WY', TN='AL AR GA KY MO MS NC VA', TX='AR LA NM OK', UT='AZ CO ID NV WY',
    VT='MA NH NY', VA='KY MD NC TN WV DC', WA='ID OR', WV='KY MD OH PA VA', WI='IA IL MI MN',
    WY='CO ID MT NE SD UT')
NEIGH = {k: v.split() for k, v in NEIGH.items()}
for a, ns in NEIGH.items():
    for b in ns:
        assert a in NEIGH[b], f'asymmetric {a}-{b}'

TILES = [('AK',0,0),('ME',0,11),('WI',1,6),('VT',1,10),('NH',1,11),
 ('WA',2,1),('ID',2,2),('MT',2,3),('ND',2,4),('MN',2,5),('IL',2,6),('MI',2,7),('NY',2,9),('MA',2,10),
 ('OR',3,1),('NV',3,2),('WY',3,3),('SD',3,4),('IA',3,5),('IN',3,6),('OH',3,7),('PA',3,8),('NJ',3,9),('CT',3,10),('RI',3,11),
 ('CA',4,1),('UT',4,2),('CO',4,3),('NE',4,4),('MO',4,5),('KY',4,6),('WV',4,7),('VA',4,8),('MD',4,9),('DE',4,10),
 ('AZ',5,2),('NM',5,3),('KS',5,4),('AR',5,5),('TN',5,6),('NC',5,7),('SC',5,8),('DC',5,9),
 ('OK',6,4),('LA',6,5),('MS',6,6),('AL',6,7),('GA',6,8),
 ('HI',7,0),('TX',7,4),('FL',7,9)]
assert len({(r, c) for _, r, c in TILES}) == 51 and len({s for s, _, _ in TILES}) == 51
REGION = st_tab.region.to_dict(); REGION.update(KY='South', PA='Northeast')

def wavg(g, c):
    m = g[c].notna() & g.adults.notna()
    return float((g.loc[m, c] * g.loc[m, 'adults']).sum() / g.loc[m, 'adults'].sum())

# ---------- optional age-adjusted county file ----------
age = None
if os.path.exists(COUNTY_FILE):
    cf = pd.read_csv(COUNTY_FILE, dtype=str)
    cf['CountyFIPS'] = cf.CountyFIPS.str.zfill(5)
    for c in ['TotalPop18plus', 'DEPRESSION_AdjPrev', 'MHLTH_AdjPrev']:
        cf[c] = pd.to_numeric(cf[c].str.replace(',', ''), errors='coerce')
    age = cf[['CountyFIPS', 'StateAbbr', 'TotalPop18plus', 'DEPRESSION_AdjPrev', 'MHLTH_AdjPrev']].rename(
        columns={'TotalPop18plus': 'adults', 'DEPRESSION_AdjPrev': 'dep_age', 'MHLTH_AdjPrev': 'mh_age'})
    age = age.dropna(subset=['dep_age', 'mh_age'])
    print('age-adjusted county rows:', len(age))
else:
    print('No county file: age-adjusted values left empty')

# ---------- counties ----------
def county_row(g):
    return pd.Series({'state': g.StateAbbr.iloc[0], 'name': g.CountyName.iloc[0],
        'adults': g.adults.sum(), 'pop': g['pop'].sum(), 'n_tracts': len(g),
        'dep': wavg(g, 'dep'), 'mh': wavg(g, 'mh'),
        'dep_min': g.dep.min(), 'dep_max': g.dep.max()})
cty = t.groupby('CountyFIPS').apply(county_row, include_groups=False)
wx = ca.set_index('CountyFIPS')[['winter_tavg_f', 'summer_tavg_f']]
cty = cty.join(wx)
if age is not None:
    cty = cty.join(age.set_index('CountyFIPS')[['dep_age', 'mh_age']])
else:
    cty['dep_age'] = np.nan; cty['mh_age'] = np.nan
BINS = [0, 10_000, 50_000, 250_000, 1_000_000, 1e12]
BLAB = ['Under 10k', '10k–50k', '50k–250k', '250k–1M', 'Over 1M']
cty['size'] = pd.cut(cty['pop'], BINS, labels=BLAB, right=False).astype(str)

# ---------- states ----------
US = {'dep': wavg(t, 'dep'), 'mh': wavg(t, 'mh'), 'adults': float(t.adults.sum())}
if age is not None:
    US['dep_age'] = wavg(age, 'dep_age'); US['mh_age'] = wavg(age, 'mh_age')

states = []
for ab, r, c in TILES:
    g = t[t.StateAbbr == ab]
    d = {'abbr': ab, 'name': NAMES[ab], 'region': REGION[ab], 'row': r, 'col': c,
         'neighbors': NEIGH[ab]}
    if len(g) == 0:
        d.update(missing='No PLACES depression or distress values for any tract')
        states.append(d); continue
    d.update(adults=float(g.adults.sum()), n_tracts=int(len(g)), n_counties=int(g.CountyFIPS.nunique()),
        dep=wavg(g, 'dep'), mh=wavg(g, 'mh'),
        dep_p10=float(g.dep.quantile(.1)), dep_p90=float(g.dep.quantile(.9)),
        mh_p10=float(g.mh.quantile(.1)), mh_p90=float(g.mh.quantile(.9)))
    if age is not None and (age.StateAbbr == ab).any():
        a = age[age.StateAbbr == ab]
        d.update(dep_age=wavg(a, 'dep_age'), mh_age=wavg(a, 'mh_age'))
    if ab in st_tab.index and not pd.isna(st_tab.loc[ab, 'winter_f']):
        d.update(winter_f=float(st_tab.loc[ab, 'winter_f']), summer_f=float(st_tab.loc[ab, 'summer_f']))
    else:
        d['no_weather'] = {'CT': 'County codes changed to planning regions in 2022; NOAA still uses the old counties',
                           'AK': 'No NOAA nClimGrid coverage', 'HI': 'No NOAA nClimGrid coverage',
                           'DC': 'No NOAA nClimGrid coverage'}[ab]
    states.append(d)

# region values (adult-weighted from tracts)
t['region'] = t.StateAbbr.map(REGION)
REG = {}
for rg, g in t.groupby('region'):
    REG[rg] = {'dep': wavg(g, 'dep'), 'mh': wavg(g, 'mh')}
    if age is not None:
        a = age[age.StateAbbr.map(REGION) == rg]
        REG[rg].update(dep_age=wavg(a, 'dep_age'), mh_age=wavg(a, 'mh_age'))

# share of tract variation explained by state (eta squared, unweighted tracts)
grand = t.dep.mean()
ss_tot = ((t.dep - grand) ** 2).sum()
ss_bet = t.groupby('StateAbbr').dep.apply(lambda x: len(x) * (x.mean() - grand) ** 2).sum()
eta2 = ss_bet / ss_tot

sd = pd.DataFrame([s for s in states if 'dep' in s])
r_dm = stats.pearsonr(sd.dep, sd.mh)[0]

# correlations: keep Phase 2/3 table (crude); add age-adjusted weighted versions if available
def ci_r(r, n):
    z = np.arctanh(r); se = 1 / math.sqrt(n - 3)
    return float(np.tanh(z - 1.96 * se)), float(np.tanh(z + 1.96 * se))
corr_out = []
for _, row in corr.iterrows():
    lo, hi = [float(x) for x in row.ci_95.split(' to ')]
    corr_out.append({'version': row.version, 'measure': 'crude', 'n': int(row.n), 'r': float(row.r), 'lo': lo,
                     'hi': hi, 'p': float(row.p), 'rho': float(row.spearman_rho), 'loo': row.loo_range,
                     'influential': row.most_influential})
wsd = sd.dropna(subset=['winter_f'])
for season in ['winter', 'summer']:
    r, p = stats.pearsonr(wsd[f'{season}_f'], wsd.dep)
    lo, hi = ci_r(r, len(wsd))
    print(f'check {season} weighted crude: r={r:.3f} CI {lo:.2f} to {hi:.2f} n={len(wsd)}')
    if age is not None and 'dep_age' in wsd:
        a = wsd.dropna(subset=['dep_age'])
        r, p = stats.pearsonr(a[f'{season}_f'], a.dep_age); lo, hi = ci_r(r, len(a))
        rho = stats.spearmanr(a[f'{season}_f'], a.dep_age)[0]
        corr_out.append({'version': f'{season.title()}, population-weighted, age-adjusted', 'measure': 'age',
            'n': len(a), 'r': float(r), 'lo': lo, 'hi': hi, 'p': float(p), 'rho': float(rho),
            'loo': '', 'influential': ''})

# rural-urban
ru = []
for b in BLAB:
    g = cty[cty['size'] == b]
    row = {'bin': b, 'n': int(len(g))}
    for m in ['dep', 'mh', 'dep_age', 'mh_age']:
        v = g[m].dropna()
        if len(v):
            row[m] = {'med': float(v.median()), 'q1': float(v.quantile(.25)), 'q3': float(v.quantile(.75)),
                      'p10': float(v.quantile(.1)), 'p90': float(v.quantile(.9))}
    ru.append(row)

meta = {'US': US, 'regions': REG, 'eta2_state': float(eta2), 'r_dep_mh_states': float(r_dm),
        'has_age_adjusted': age is not None, 'n_tracts_raw': 83522, 'n_tracts': int(len(t)),
        'n_counties': int(t.CountyFIPS.nunique()), 'n_counties_weather': int(cty.winter_tavg_f.notna().sum()),
        'n_tracts_weather': int(t.CountyFIPS.isin(cty[cty.winter_tavg_f.notna()].index).sum()),
        'correlations': corr_out, 'rural_urban': ru,
        'excluded': {'KY': 'No PLACES data', 'PA': 'No PLACES data', 'CT': 'No weather match (2022 planning regions)',
                     'AK': 'No NOAA coverage', 'HI': 'No NOAA coverage', 'DC': 'No NOAA coverage'}}

def clean(o):
    if isinstance(o, float):
        return None if math.isnan(o) else round(o, 4)
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, list): return [clean(v) for v in o]
    return o

os.makedirs(OUT + 'tracts', exist_ok=True)
json.dump(clean(states), open(OUT + 'states.json', 'w'), separators=(',', ':'))
json.dump(clean(meta), open(OUT + 'meta.json', 'w'), indent=1)
co = cty.reset_index().rename(columns={'CountyFIPS': 'fips', 'winter_tavg_f': 'winter_f', 'summer_tavg_f': 'summer_f'})
co = co[['fips', 'state', 'name', 'adults', 'pop', 'n_tracts', 'dep', 'mh', 'dep_age', 'mh_age', 'dep_min',
         'dep_max', 'winter_f', 'summer_f', 'size']]
co.round(2).to_csv(OUT + 'counties.csv', index=False)
for ab, g in t.groupby('StateAbbr'):
    g[['TractFIPS', 'CountyFIPS', 'adults', 'dep', 'dep_lo', 'dep_hi', 'mh', 'mh_lo', 'mh_hi']].rename(
        columns={'TractFIPS': 'tract', 'CountyFIPS': 'county'}).to_csv(OUT + f'tracts/{ab}.csv', index=False)
for src, dst in [('unmatched_counties.csv', 'unmatched_counties.csv'), ('cleaning_log.csv', 'cleaning_log.csv')]:
    pd.read_csv(UP + src, dtype=str).to_csv(OUT + dst, index=False)

# ---------- checks against Phase 2 key numbers ----------
print('tracts', len(t), 'counties', t.CountyFIPS.nunique(), 'weather counties', meta['n_counties_weather'],
      'weather tracts', meta['n_tracts_weather'])
print('US dep %.2f mh %.2f' % (US['dep'], US['mh']))
print('dep adults %.1fM  mh adults %.1fM' % ((sd.dep * sd.adults).sum() / 1e8, (sd.mh * sd.adults).sum() / 1e8))
print('range', sd.loc[sd.dep.idxmin(), 'abbr'], round(sd.dep.min(), 2), sd.loc[sd.dep.idxmax(), 'abbr'], round(sd.dep.max(), 2))
print('eta2 %.3f  r(dep,mh) %.3f' % (eta2, r_dm))
q = sd[(sd.mh > US['mh']) & (sd.dep < US['dep'])]
print('qualifying', sorted(q.abbr))
print('rural-urban', [(r['bin'], round(r['dep']['med'], 1)) for r in ru])
