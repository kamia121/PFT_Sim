# Slow starts in recorded blows (NHANES 2011-12)

A within-person comparison of blows above and below the limit for back-extrapolated volume. `PLAN.md` was written before any curve was opened and `RESULTS.md` holds the findings.

The data are public and are not stored here. Put `spxraw_g.sas7bdat` (unzipped from SPXRAW_G.zip), `SPX_G.xpt` and `DEMO_G.xpt` from https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/ in `data/`, then run from this directory with Python (pandas, numpy) and R (no packages):

```
python3 1-load.py && python3 2-measure.py && Rscript 3-analyse.R data/blows.csv && python3 4-flow-at-volume.py && Rscript 5-peak-flow.R
```
