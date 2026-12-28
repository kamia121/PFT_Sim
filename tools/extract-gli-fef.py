#!/usr/bin/env python3
"""
Extraction of the GLI-2012 FEF25-75 equations into src/reference/data/gli2012_fef.json.

Input: GLI-2012-spirometry.xls (sha256 in src/reference/sources.json), sheets 'FEF2575 males' and 'FEF2575 females'.
In these sheets the spline columns are ordered M, S, L (the FEV1, FVC and FEV1/FVC sheets are ordered L, M, S), so the
columns are found by their headers and never by position.

Usage: python3 -I tools/extract-gli-fef.py PATH_TO_GLI-2012-spirometry.xls
"""
import hashlib, json, sys
from pathlib import Path
import xlrd

root = Path(__file__).resolve().parent.parent
path = Path(sys.argv[1])
listed = {s['file']: s for s in json.loads((root / 'src/reference/sources.json').read_text())}['GLI-2012-spirometry.xls']
assert hashlib.sha256(path.read_bytes()).hexdigest() == listed['sha256'], 'workbook differs from sources.json'
num = lambda x: isinstance(x, float)

wb = xlrd.open_workbook(path)
out = {}
for sex, name in (('male', 'FEF2575 males'), ('female', 'FEF2575 females')):
    sh = wb.sheet_by_name(name)
    rows = [sh.row_values(i) for i in range(sh.nrows)]
    coef = {}
    header = next(r for r in rows if {'age', 'mspline'} <= {str(c).strip().lower() for c in r[:5]})
    col = {str(c).strip().lower(): j for j, c in enumerate(header[:5]) if c}
    for r in rows:
        for j, c in enumerate(r):
            key = str(c).strip().lower()
            if len(key) == 2 and key[0] in 'apq' and key[1].isdigit() and j + 1 < len(r) and num(r[j + 1]):
                coef.setdefault(key, r[j + 1])
    data = [r for r in rows if num(r[col['age']]) and num(r[col['mspline']])]
    ages = [r[col['age']] for r in data]
    assert all(b > a for a, b in zip(ages, ages[1:]))
    out[sex] = {
        'a': [coef[f'a{k}'] for k in range(7)], 'p': [coef[f'p{k}'] for k in range(6)], 'q': [coef.get('q0'), coef.get('q1', 0.0)],
        'splines': {'age': ages, 'm': [r[col['mspline']] for r in data], 's': [r[col['sspline']] or 0.0 for r in data], 'l': [r[col['lspline']] or 0.0 for r in data]},
    }
    print(sex, col, {k: out[sex][k] for k in 'apq'}, ages[0], ages[-1], len(ages))
payload = {'id': 'GLI2012fef', 'sourceFile': 'GLI-2012-spirometry.xls', 'measures': {'fef2575': out}}
(root / 'src/reference/data/gli2012_fef.json').write_text(json.dumps(payload, separators=(',', ':')) + '\n')
