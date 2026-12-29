/**
 * Teaching text for the reveal. Each paragraph opens on physiology and carries no case values;
 * values belong in the tables. Statements that rest on rules not yet checked against the primary
 * statement are phrased as the convention this tool applies.
 */

export const PATTERN_TEXT = {
  normal: [
    'FEV₁, FVC and the FEV₁/FVC ratio are compared with the lower limit of normal, which is a z-score of −1.645 and the fifth percentile of a healthy reference population. A value above that limit is within the reference range even when its percent predicted appears low. Percent predicted is therefore reported but not used to classify.',
    'Normal spirometry does not exclude a restrictive process or a gas-transfer defect. When lung volumes and diffusing capacity were measured they are read on their own z-scores. Several correlated measurements are each compared with a limit that 5% of healthy people fall below, so an isolated value just under a limit in an otherwise normal report carries limited diagnostic weight.',
  ],
  obstruction: [
    'Airflow obstruction is present when the FEV₁/FVC ratio falls below its lower limit of normal. The ratio is used because airway narrowing or loss of elastic recoil slows expiratory flow, so a smaller fraction of the vital capacity is exhaled in the first second. A fixed ratio of 0.70 is not used, because the lower limit of normal varies with age, sex and height and a fixed cutoff misclassifies older and younger adults in opposite directions.',
    'Severity is graded from the FEV₁ z-score, not from the ratio. RV/TLC above its upper limit can support gas trapping in context; TLC above its upper limit alone does not establish hyperinflation. The fractional volumes and the clinical context are read together. Gas dilution underestimates TLC where ventilation is uneven, so the result also depends on the method of measurement.',
  ],
  'obstruction-low-fvc': [
    'A low FEV₁/FVC ratio with a low FVC shows obstruction, but a low FVC can also arise from air trapping that prevents full emptying, or from coexisting restriction. Spirometry alone cannot separate these. Lung volumes are required: a low TLC identifies mixed disease, and a preserved or raised TLC with a raised RV identifies obstruction with air trapping.',
  ],
  restriction: [
    'Restriction is defined by a TLC below its lower limit of normal. The lungs hold less gas at full inflation because the parenchyma is stiff, because the chest wall or respiratory muscles limit expansion, or because lung tissue has been lost. A low FVC with a normal FEV₁/FVC ratio raises the possibility of restriction but does not confirm it.',
    'The diffusing capacity, KCO and VA separate the causes. In parenchymal disease the DLCO is usually reduced and the KCO is normal or low. When the chest wall or the respiratory muscles limit the expansion of an intact lung, the alveolar volume is reduced and the KCO is normal or raised, because gas transfer per liter of alveolar volume is higher at lower lung volumes.',
  ],
  mixed: [
    'Mixed disease combines a ratio below the lower limit with a TLC below the lower limit. The FVC is low from restriction and from air trapping together, so a low FVC alone cannot be assigned to either process; both the ratio and the TLC are needed. This tool does not grade severity for mixed disease.',
  ],
  nonspecific: [
    'A low FVC or FEV₁ with a preserved ratio and a TLC that is not low is a nonspecific pattern. The vital capacity is reduced although TLC is normal, so RV is high relative to TLC. Air trapping without a low ratio, submaximal effort and early termination can each produce this pattern, and in some patients no cause is identified.',
    'The same spirometric finding, reported when no lung volumes were measured, is called preserved-ratio spirometric impairment. The label describes spirometry only; some people with this finding have restriction when TLC is measured.',
  ],
  prism: [
    'A preserved FEV₁/FVC ratio with a low FVC or FEV₁ and no lung volumes cannot be classified further. Restriction is possible but unproven, because a low FVC can also reflect incomplete expiration. Measurement of TLC by plethysmography or gas dilution is the next step.',
  ],
  indeterminate: ['No maneuver was usable, so no FEV₁ or FVC can be reported and no interpretation is possible. A report with this quality result should be repeated, not interpreted.'],
};

/** Reveal text of the loop question, by key. Sources: ERS/ATS 2022, central and upper airway obstruction and Table 6. */
const LOOP_INDEX = 'With central airway narrowing, PEF decreases more than FEV₁, because the ceiling caps the highest flows while flow later in expiration is still determined by the small airways. The ratio of FEV₁ in mL to PEF in L/min therefore increases, and a value above 8 suggests central or upper airway obstruction. Poor initial effort also raises this ratio, so a repeatable plateau on the loop is needed to support the finding.';
export const LOOP_TEXT = {
  'no-plateau': ['After the peak, expiratory flow falls with lung volume because elastic recoil decreases and the airways narrow. Forced inspiratory flow is not limited by dynamic airway compression. It depends mainly on effort and is highest near mid-volume, which gives a rounded inspiratory limb. In this loop the expiratory limb tapers and the inspiratory limb is rounded, so neither shows a plateau. A mild central airway lesion can also leave the loop normal in appearance.'],
  fixed: ['A rigid narrowing of the central or upper airway, such as a circumferential tracheal stricture, keeps the same caliber when transmural pressure changes. It holds flow near one value in both directions, so both limbs are flat and the FIF₅₀/FEF₅₀ ratio is close to 1.', LOOP_INDEX],
  'variable-extrathoracic': ['During forced inspiration, intraluminal pressure in the extrathoracic airway falls below the surrounding atmospheric pressure. A compliant lesion above the thoracic inlet, such as vocal cord paralysis, is drawn inward and limits inspiratory flow. During expiration, intraluminal pressure is above atmospheric pressure and helps to hold the lumen open. The inspiratory limb is flat, the expiratory limb keeps its shape, and FIF₅₀/FEF₅₀ is below 1.', 'FEV₁, FVC and PEF can all remain normal in this condition, so the tables alone may not reveal it. Submaximal inspiratory effort also reduces inspiratory flow, but it usually varies between maneuvers, whereas an airway lesion produces a repeatable plateau.'],
  'variable-intrathoracic': ['During forced expiration, pleural pressure exceeds intraluminal pressure in the intrathoracic trachea and main bronchi. A compliant lesion in this region, such as tracheomalacia, is compressed and limits expiratory flow, sometimes after a brief initial peak. During inspiration, pleural pressure becomes more negative and the intrathoracic lumen widens. The expiratory limb is flat, the inspiratory limb keeps its shape, and FIF₅₀/FEF₅₀ is above 1.', LOOP_INDEX],
  'not-readable': ['A plateau is a reliable finding only when it is repeatable, so at least two acceptable loops with a complete inspiratory limb are needed. A slow start, early termination, glottic closure, submaximal effort or a leak at the mouthpiece alters the contour of a limb and can mimic or obscure a plateau.'],
};

export const DLCO_TEXT = {
  reduced: 'The DLCO reflects the effective surface area and thickness of the alveolar-capillary membrane, the pulmonary capillary blood volume and the hemoglobin concentration. A DLCO below the lower limit of normal after adjustment for hemoglobin indicates a smaller effective gas-exchanging surface, a thicker membrane or a smaller capillary blood volume.',
  normal: 'The hemoglobin-adjusted DLCO is within the reference range.',
  raised: 'A DLCO above the upper limit can reflect increased pulmonary capillary blood volume, for example in left-to-right shunting or after recent exercise. A high hemoglobin concentration raises the measured value, which the adjustment removes.',
  subtype: {
    'low-kco-preserved-va': 'The KCO is reduced while the alveolar volume is preserved. This indicates a parenchymal or pulmonary vascular abnormality of gas transfer, as in emphysema, interstitial disease or pulmonary vascular disease.',
    'low-va-high-kco': 'The alveolar volume is reduced and the KCO is raised. This can accompany incomplete expansion or localized volume loss. A raised KCO does not establish structurally intact gas-exchanging tissue.',
    'low-va-normal-kco': 'The alveolar volume is reduced and the KCO is within the reference range. Because KCO typically increases when lung expansion is incomplete, a KCO that stays within the reference range at a low alveolar volume can point to a coexisting intrinsic abnormality.',
    'both-low': 'Both the alveolar volume and the KCO are reduced, which can reflect volume loss together with impaired gas transfer.',
    'low-dlco-only': 'The DLCO is reduced although the alveolar volume and KCO are individually within their ranges; the defect is mild or borderline in both components.',
    'normal-kco-at-low-va': 'The DLCO is normal, but the KCO is not raised as expected for the reduced alveolar volume, which can indicate a mild coexisting intrinsic defect.',
  },
  unadjusted: 'No hemoglobin was available, so the measured DLCO is classified without adjustment. A low hemoglobin concentration lowers the measured DLCO and KCO and a high one raises them, independently of the lung, so an abnormal value cannot be attributed to the lung until the hemoglobin is known.',
  hb: 'DLCO falls with hemoglobin concentration because carbon monoxide binds hemoglobin. The measured value is therefore adjusted to a standard hemoglobin before it is compared with the reference. An anemic patient can have a low measured DLCO and a normal adjusted value, and the adjusted value is the one interpreted.',
};

export const BD_TEXT = {
  rules: 'The 2022 ERS/ATS statement expresses the bronchodilator change in FEV₁ or FVC as a percentage of the predicted value, with more than 10% of predicted regarded as a significant response. The earlier criterion expressed the change as a percentage of the baseline value and required at least 12% and at least 200 mL. The two rules disagree in both directions: a patient with a low baseline can meet the earlier rule with a change smaller than 10% of predicted, and a patient with a baseline near normal can meet the 2022 rule while falling short of 12% of baseline. Because the 2022 rule uses the predicted value, the result also depends on the reference equation.',
  volume: 'An increase in FVC with little change in FEV₁ is a volume response. A bronchodilator lowers airway smooth-muscle tone and delays airway closure, so more gas can be exhaled before expiration ends. It occurs with air trapping and does not require the ratio to normalize.',
  artifact: 'In this case the FVC after the bronchodilator is lower than before while the FEV₁ is higher. A shorter forced expiratory time lowers the FVC and makes the FEV₁/FVC ratio higher than it would be after a complete expiration. The maneuver table shows the expiratory times; the apparent change in the ratio is a technique effect.',
  artifactFev1Fell: 'In this case the FEV₁ after the bronchodilator is lower than before while the FVC is higher. A weaker or later first-second effort lowers the FEV₁, and a longer expiration raises the FVC, so the ratio falls without a lasting change in the airways; induced airway narrowing is also possible. The maneuver table shows the expiratory times and the comments record the faults.',
};

/** The bronchodilator artifact paragraph that matches the direction of the discordant change. */
export const bdArtifactText = (bd) => (bd && bd.dFev1 < 0 && bd.dFvc > 0 ? BD_TEXT.artifactFev1Fell : BD_TEXT.artifact);

/** Replacement notes for archetype descriptions whose wording goes beyond what the project's sources establish. */
export const ARCHETYPE_NOTE_OVERRIDES = {
  'obesity-low-erv': 'Obesity with low expiratory reserve volume and FRC, and a normal or mildly low TLC.',
};

export const GRADE_TEXT = {
  A: 'Three or more acceptable maneuvers, the two largest within 0.150 L.',
  B: 'Two acceptable maneuvers within 0.150 L.',
  C: 'Two or more acceptable maneuvers within 0.200 L.',
  D: 'Two or more acceptable maneuvers within 0.250 L.',
  E: 'Two or more acceptable maneuvers more than 0.250 L apart, or only one acceptable maneuver.',
  U: 'No acceptable maneuver; at least one usable.',
  F: 'No acceptable and no usable maneuver.',
};

export const ANCHOR_TEXT = 'This case was generated around the GLI Global equations for spirometry, the GLI-2021 equations for lung volumes and the GLI-2017 equations for diffusing capacity, using the European or group-neutral versions. A value within the normal limits of those equations can fall just below the lower limit of normal under another equation. The equation comparison shows that shift; the lungs are the same.';

export const LOW_ERV_TEXT = 'A reduced expiratory reserve volume lowers FRC, because FRC is the sum of RV and ERV. Obesity is a common cause, because the load on the chest wall and abdomen lowers FRC toward RV. The finding adds context to a report and does not by itself define a ventilatory pattern. In obesity the FVC is often mildly reduced; the effect of obesity on the DLCO and KCO is small and variable, and this tool does not use it to classify.';
