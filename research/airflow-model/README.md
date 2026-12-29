# Airflow model of forced expiration, partly validated (2026-12-28)

The study asked whether a slow start raises the FEV1. The model does not generate the site's cases.

| Item | Source or status |
|---|---|
| Airway areas, lengths, pressure-area curves (`AIRWAY`) | Polak & Lutchen 2003, Table 1, Weibel columns (doi 10.1114/1.1588651), from Lambert 1982 (doi 10.1152/jappl.1982.52.1.44) |
| Pressure loss and speed index | same paper, equations 4 and 5 |
| Linear-exponential lung recoil | same paper, equation 3; the values are choices of this study |
| Junction acceleration (`bern`), share of trachea inside the chest (`ftrach`), chest-wall balance, muscle force, upper-airway term `Ku` | choices of this study |
| Lung sizes, airway scaling, obstructed lungs (`lungs.R`) | choices of this study, provisional |

Published data. Fit: men in Pedersen 1997 (doi 10.1152/jappl.1997.83.5.1517), PEF 11.4 (SD 1.5) L/s at alveolar pressure 6.7 (SD 1.9) kPa.
Held out: the same paper's added meter (PEF 10.3 L/s, pressure 9.3 kPa, volume at PEF 0.24 L lower); COPD in Miller 2000 (doi 10.1152/jappl.2000.89.1.283), PEF 3.6 (SD 1.3) L/s at 3.7 (SD 1.4) kPa; rise times in Miller 1998 (doi 10.1164/ajrccm.158.1.9708128).

Results, 2026-12-28 (72 random lungs, 49 blows each; `study.R`, `analyse.R`, `published-checks.R`)

Change in FEV1, blow with BEV over the 2019 limit minus prompt blow of the same lung and effort, median (10th to 90th percentile):
- all lungs: -3 (-41 to +34) mL; FEV1/FVC above 0.70: -9 (-49 to +3); 0.50 to 0.70: +3 (-39 to +28); below 0.50: +29 (+5 to +57)
- gas made incompressible: -25 (-99 to -12) mL, lower in every blow
- prompt blow at 60% effort minus prompt blow at full effort: +81 (+52 to +116) mL
A slow rise of pressure alone never exceeded the BEV limit (at most 0.71 of it). Only a leak before the blast did.

Checks. Passed: normal lung FEV1 4.41 L, FVC 5.29 L, PEF 9.3 L/s, FEF25-75 4.2 L/s against NHANES III predictions for a man of 43 y and 180 cm of 4.24, 5.38, 10.3 (LLN 7.9) and 3.9; a narrow upper airway gives a flat-topped loop.
Partly passed: best FEV1 minus FEV1 of the blow with the highest PEF, 68 mL in normal lungs (Krowka 1987: 110 mL); an added meter lowers PEF by 0.6 L/s and lung volume at PEF by 0.19 L (Pedersen 1997: 1.1 and 0.24).
Failed: alveolar pressure at PEF is too low, 4.9 kPa normal (published 6.7) and 1.5 to 2.3 kPa in obstruction (published 3.7). The first 0.1 s of the blow is therefore not reliable.
Correction: the first copy of `flow_table` could return a false flow limit on a coarse grid. This version searches from below and warns; the study was repeated with it.
Run the scripts from the repository root: `study.R 1 18` to `study.R 4 18`, then `analyse.R`. Output goes to `research/airflow-model/out/`, which is not tracked.
