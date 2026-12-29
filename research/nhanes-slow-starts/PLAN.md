# Slow starts in real blows: NHANES 2011-12 raw spirometry

Written 2026-12-28 (Chicago), after the CDC documentation was read and before any curve was opened. Changes made afterward are listed at the end.

**Question.** Within one person, does a blow with a back-extrapolated volume (BEV) above the limit have a higher or a lower FEV1 than the person's blows below the limit?

**Data.** SPXRAW_G (volume increments per 0.01 s, ATPS, converted with SPAFACT), SPX_G and DEMO_G, public, from the CDC. Pre-bronchodilator curves only.

**Computation.** Volume is the running sum. Peak flow is the steepest slope over 80 ms; the tangent at that point gives time zero and BEV. FEV1 is the volume one second after time zero, FVC the largest volume. The limit is the larger of 0.100 L and 5% of the blow's own FVC (ATS/ERS 2019). The computed best values must reproduce the CDC's FEV1, FVC and extrapolated volume before the comparison is run.

**Blows used.** Recorded for at least one second after time zero, and without a cough in the first second (flow falls below half of its running smooth trend and recovers by at least 0.5 L/s after the peak).

**Primary contrast.** Adults (18 or older) with at least one slow blow and two prompt blows: mean FEV1 of the slow blows minus mean FEV1 of the prompt blows, one value per person. The best prompt blow is not used as the reference because a maximum is biased upward. Median difference with a 95% interval from a bootstrap over persons.

**Secondary.** (1) Only slow blows whose FVC is within 5% of the person's mean prompt FVC, to separate a slow start from an incomplete breath. (2) By the person's FEV1/FVC: above 0.70, 0.50 to 0.70, below 0.50. (3) Regression with person and blow-number effects: FEV1 on BEV per 50 mL, with and without peak flow. (4) How often a slow blow holds the person's largest FEV1, against the share expected by chance from the number of blows. (5) Ages 6 to 17. (6) The 0.150 L limit of ATS/ERS 2005.

**Limits known in advance.** Slow starts were not assigned; they may accompany weak effort or an incomplete breath. The spirometer cannot show air lost before recording. Results are unweighted and describe blows, not the US population.

**Changes made afterward.** The banded regression, the regression with peak flow alone, the split by size of BEV and the summary of peak flow were added after the primary result was seen and are exploratory. The cough rule was put into numbers in `2-measure.py` before any FEV1 comparison was run. Only three adults had a ratio below 0.50, so that group is not reported.
