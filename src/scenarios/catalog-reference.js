/**
 * Scenarios about the inputs to the reference equations (height, sex, requisition group), the
 * mouthpiece interface, cooperation, and body habitus or setting. Rows refer to
 * docs/research/scenarios.md. Where the laboratory enters a value that differs from the true one
 * (estimated height, reference sex), the lungs were generated from the true value.
 */
import { scenario, BMI, fullPanel, byArchetype } from './define.js';
import { altitudeDlcoMultiplier } from './constants.js';

const ARMSPAN_ERROR = { id: 'height-estimated-armspan-error', weight: 'major', text: 'Predicted values depend on the height entered, and here height is estimated from arm span using a fixed ratio. The ratio varies with sex, age and ancestry, so the estimate carries an error of several centimeters in either direction that shifts predicted values and z-scores.' };
const ARMSPAN_RATIO = { id: 'armspan-ratio-sources-differ', weight: 'minor', text: 'Published fixed arm-span ratios differ between sources, and regression equations are preferred over a fixed ratio when they are available.' };

export const REFERENCE_SCENARIOS = [
  scenario({
    id: 'height-kyphoscoliosis', category: 'Height estimate', exclusive: 'height',
    variants: [
      'Kyphoscoliosis: standing height ({standing} cm) unreliable. Arm span {span} cm; height for the reference taken as span divided by {divisor}, {stated} cm.',
      'Spinal curvature prevents accurate standing height (measured {standing} cm). Height estimated from arm span ({span} cm, ratio {divisor}): {stated} cm.',
      'Cannot stand straight (scoliosis). Arm span {span} cm used; estimated height {stated} cm entered on the report.',
    ],
    applies: (d) => d.archetype === 'restriction-extraparenchymal',
    weight: byArchetype({ 'restriction-extraparenchymal': 6 }, 0),
    effects: { height: { method: 'kyphoscoliosis' } },
    vars: (fx, c) => ({ standing: c.result.standingCm.toFixed(1), span: c.result.spanCm.toFixed(1), divisor: c.result.divisor.toFixed(2), stated: c.result.statedCm.toFixed(1) }),
    caveats: [
      { id: 'kyphoscoliosis-standing-height', weight: 'major', text: 'In kyphoscoliosis the measured standing height understates skeletal height. Using it would lower the predicted volumes and make restriction look milder than it is, so arm span is the usual substitute.' },
      ARMSPAN_ERROR, ARMSPAN_RATIO,
    ],
    decoyCaveats: [
      { id: 'decoy-standing-height-correct', text: 'The measured standing height is the correct input and the arm-span estimate adds bias.' },
      { id: 'decoy-restriction-height-artifact', text: 'The low TLC is explained entirely by the height error.' },
    ],
    confidence: 'medium', source: 'SPEC-01; S12, S13, S16 (conversion factors from search summaries)',
  }),
  scenario({
    id: 'height-no-legs', category: 'Height estimate', exclusive: 'height',
    variants: [
      'Bilateral lower-limb amputation; standing height cannot be measured. Arm span {span} cm, converted as span/{divisor}; height entered {stated} cm.',
      'No lower limbs (wheelchair user). Height for the predicted values estimated from arm span ({span} cm) with a ratio of {divisor}: {stated} cm.',
      'Standing height not obtainable (bilateral lower-limb amputee). Arm span used: {span} cm; estimated height {stated} cm.',
    ],
    weight: 1,
    effects: { height: { method: 'arm-span' } },
    vars: (fx, c) => ({ span: c.result.spanCm.toFixed(1), divisor: c.result.divisor.toFixed(2), stated: c.result.statedCm.toFixed(1) }),
    caveats: [
      ARMSPAN_ERROR, ARMSPAN_RATIO,
      { id: 'height-method-stated', weight: 'minor', text: 'Standing height cannot be measured without lower limbs, so arm span is used instead, and the report states how height was estimated.' },
    ],
    decoyCaveats: [{ id: 'decoy-amputee-lung-volume', text: 'The missing legs reduce the lung volumes, so the predicted values should be lowered.' }],
    confidence: 'medium', source: 'SPEC-01, SPEC-04; S13 (conversion factors from search summaries)',
  }),
  scenario({
    id: 'height-unable-stand-ulna', category: 'Height estimate', exclusive: 'height',
    variants: [
      'Unable to stand. Ulna length {ulna} cm by calipers; height estimated as {stated} cm.',
      'Height from ulna length ({ulna} cm) because standing was not possible: {stated} cm.',
      'Ulna length measured with calipers at {ulna} cm; estimated height {stated} cm entered for the reference.',
    ],
    weight: 1,
    effects: { height: { method: 'ulna' } },
    vars: (fx, c) => ({ ulna: c.result.ulnaCm.toFixed(1), stated: c.result.statedCm.toFixed(1) }),
    caveats: [
      { id: 'height-estimated-ulna-error', weight: 'major', text: 'Height is estimated from ulna length using a conversion that depends on sex, age and ancestry. Estimation error can shift predicted values and z-scores in either direction.' },
      { id: 'height-ulna-measurement', weight: 'minor', text: 'Estimating height from ulna length depends on a reproducible measurement of one forearm segment and a conversion equation whose coefficients vary with sex, age and ancestry; published equations are best established in children. The report states the ulna length and the method used to estimate height.' },
    ],
    decoyCaveats: [{ id: 'decoy-ulna-exact', text: 'Ulna length gives the same value as standing height, so the predicted values are unaffected.' }],
    confidence: 'medium', source: 'SPEC-02; S1 (ulna preferred in children); S14',
  }),
  scenario({
    id: 'height-one-forearm-halfspan', category: 'Height estimate', exclusive: 'height',
    variants: [
      'Left forearm amputee: right half arm span ({half} cm) doubled; height entered {stated} cm.',
      'Height taken as twice the right half-span ({half} cm) because of the missing left forearm: {stated} cm.',
      'Unilateral forearm amputation; full arm span not measurable. Half-span method, estimated height {stated} cm.',
    ],
    weight: 0.6,
    effects: { height: { method: 'half-span' } },
    vars: (fx, c) => ({ half: (c.result.spanCm / 2).toFixed(1), stated: c.result.statedCm.toFixed(1) }),
    caveats: [
      ARMSPAN_ERROR,
      { id: 'halfspan-less-precise', weight: 'minor', text: 'Doubling a half-span is less precise than measuring full arm span, and the direction of the error is not fixed.' },
    ],
    decoyCaveats: [{ id: 'decoy-halfspan-exact', text: 'Doubling the half-span removes uncertainty in the arm-span ratio.' }],
    confidence: 'low', source: 'SPEC-03; S15 (single study, search summary)',
  }),
  scenario({
    id: 'height-old-chart', category: 'Height estimate', exclusive: 'height',
    variants: [
      'Height taken from the chart ({stated} cm, measured at an earlier visit); not remeasured today.',
      'Patient could not stand straight today, so the height on file ({stated} cm) was used.',
      'Height entered from the previous visit record: {stated} cm.',
    ],
    applies: (d) => d.age >= 60,
    weight: 1.2,
    effects: { height: { method: 'chart' } },
    vars: (fx, c) => ({ stated: c.result.statedCm.toFixed(1) }),
    verifiedNumbers: ['25', '1'],
    caveats: [
      { id: 'chart-height-too-tall', weight: 'major', text: 'Height decreases with age in adults, so a height carried over from an old record is likely to be too high. An overestimated height raises predicted values and lowers z-scores, which can make normal values appear falsely low. Remeasurement may be omitted only at age 25 years or older when a reliable measurement was obtained in the same facility within 1 year (ATS/ERS 2019).' },
    ],
    decoyCaveats: [{ id: 'decoy-chart-height-fine', text: 'Height does not change with age in adults, so the chart value is acceptable.' }],
    confidence: 'medium', source: 'SPEC-05; S1; mechanism mem',
  }),

  scenario({
    id: 'sex-birth-default', category: 'Sex and gender', exclusive: 'sex',
    variants: [
      'Sex assigned at birth: {birth}. Gender identity: {identity}. Predicted values calculated with sex assigned at birth, the laboratory default (ATS/ERS 2019).',
      'Registration lists gender identity {identity}; sex assigned at birth {birth}. Operator note: reference values use sex assigned at birth by default.',
      'The laboratory documented sex assigned at birth as its reference input. Gender identity: {identity}; sex assigned at birth: {birth}; reference sex used: {birth}.',
    ],
    weight: 0.6,
    effects: { referenceSex: { use: 'birth', identityDraw: [0, 1] } },
    vars: (fx, c) => ({ birth: c.result.birthWord, identity: c.result.identityWord }),
    caveats: [
      { id: 'sex-birth-used-default', weight: 'major', text: 'The ATS/ERS 2019 standard recommends using sex assigned at birth to calculate predicted values, and the operator note documents that input. The ERS/ATS 2022 standard states that the appropriate reference equation for transgender patients is unknown; using this laboratory default does not validate the equation for an individual patient.' },
      { id: 'sex-evidence-limited', weight: 'minor', text: 'Evidence on which reference equations best fit patients receiving long-term hormone therapy is limited to small retrospective series, and prospective studies are in progress. The reference sex used can shift z-scores across the lower limit of normal without any change in lung function, so values calculated with the other sex are shown for comparison.' },
      { id: 'sex-choice-no-change', weight: 'minor', requires: 'sexSame', text: 'Under the other reference sex, the pattern and every interpretive label for spirometry, lung volumes and DLCO remain unchanged, so the choice of reference sex does not alter the classification here, although the z-scores shift.' },
    ],
    decoyCaveats: [
      { id: 'decoy-sex-identity-required', text: 'Using sex assigned at birth for the reference values makes the z-scores invalid.' },
      { id: 'decoy-sex-no-effect', unless: 'sexSame', text: 'The choice of reference sex does not alter the classification.' },
    ],
    confidence: 'medium', source: 'SPEC-12; S1; S7 (abstract); S8-S11 not read',
  }),
  scenario({
    id: 'sex-identity-entered', category: 'Sex and gender', exclusive: 'sex',
    variants: [
      'Sex assigned at birth: {birth}. Gender identity: {identity}. Reference values were calculated with {used}, matching gender identity.',
      'Requisition sex field: {used} (gender identity: {identity}). Chart shows sex assigned at birth: {birth}. Predicted values use the requisition sex.',
      'Registration entered {used}; gender identity: {identity}, sex assigned at birth: {birth}. The reference sex follows the registration entry.',
    ],
    weight: 0.6,
    effects: { referenceSex: { use: 'identity' } },
    vars: (fx, c) => ({ birth: c.result.birthWord, identity: c.result.identityWord, used: c.result.usedWord }),
    caveats: [
      { id: 'sex-identity-used-nondefault', weight: 'major', text: 'The reference sex on this report follows gender identity and not the sex assigned at birth that the ATS/ERS 2019 standard names as the default for predicted lung size. Neither entry is an error: the standard gives no rule for patients on hormone therapy, and the effect of gender-affirming hormone therapy on lung size is not established. Document the input used and relevant developmental or treatment history. Comparing both reference inputs can show sensitivity, but neither is individually validated by that comparison (ERS/ATS 2022).' },
      { id: 'sex-evidence-limited', weight: 'minor', text: 'Evidence on which reference equations best fit patients receiving long-term hormone therapy is limited to small retrospective series, and prospective studies are in progress. The reference sex used can shift z-scores across the lower limit of normal without any change in lung function, so values calculated with the other sex are shown for comparison.' },
      { id: 'sex-choice-no-change', weight: 'minor', requires: 'sexSame', text: 'Under the other reference sex, the pattern and every interpretive label for spirometry, lung volumes and DLCO remain unchanged, so the choice of reference sex does not alter the classification here, although the z-scores shift.' },
    ],
    decoyCaveats: [{ id: 'decoy-sex-no-effect', unless: 'sexSame', text: 'The choice of reference sex does not alter the classification.' }],
    confidence: 'medium', source: 'SPEC-13; S1; S7 (abstract)',
  }),
  scenario({
    id: 'sex-not-recorded', category: 'Sex and gender', exclusive: 'sex',
    variants: [
      'Sex not recorded on the requisition and the patient declined to answer; the laboratory default ({used}) was applied.',
      'Registration left the sex field blank. Operator note: reference values calculated with the default, {used}.',
      'Patient did not disclose sex. Default reference sex {used} used per laboratory procedure.',
    ],
    weight: 0.5,
    effects: { referenceSex: { use: 'default', defaultDraw: [0, 1] } },
    vars: (fx, c) => ({ used: c.result.usedWord }),
    caveats: [
      { id: 'sex-default-applied', weight: 'major', text: 'Sex was not disclosed, so predicted values are based on the laboratory default stated in the operator note (ATS/ERS 2019). Both predicted values and z-scores depend on that default and shift if the other reference sex is used.' },
      { id: 'sex-choice-no-change', weight: 'minor', requires: 'sexSame', text: 'Under the other reference sex, the pattern and every interpretive label for spirometry, lung volumes and DLCO remain unchanged, so the choice of reference sex does not alter the classification here, although the z-scores shift.' },
    ],
    decoyCaveats: [
      { id: 'decoy-sex-irrelevant', text: 'Sex does not enter the GLI equations, so the missing field has no effect.' },
      { id: 'decoy-sex-no-effect', unless: 'sexSame', text: 'The choice of reference sex does not alter the classification.' },
    ],
    confidence: 'high', source: 'SPEC-14; S1',
  }),
  scenario({
    id: 'race-field-missing', category: 'Race and ethnicity',
    variants: [
      'Race and ethnicity field blank on the requisition; laboratory default "Other or mixed" entered.',
      'Patient declined to state race; entered as "Other or mixed".',
      'Requisition race marked "other"; the "Other or mixed" category was used for the reference.',
    ],
    weight: 1,
    effects: { group: 'Other or mixed' },
    caveats: [
      { id: 'race-field-default-group', weight: 'major', text: 'The group-specific GLI-2012 equation is determined by the requisition field. When the field is missing or marked "other", the "Other or mixed" composite is used; it averages the remaining groups and was intended as an interim solution. A classification that differs between GLI-2012 and GLI Global reflects the choice of reference equation rather than a change in the patient.' },
      { id: 'race-global-no-field', weight: 'minor', text: 'GLI Global does not use race or ethnicity, so the same measured values yield a group-independent result.' },
    ],
    decoyCaveats: [{ id: 'decoy-race-volumes', text: 'The missing race field changes the predicted lung volumes.' }],
    confidence: 'medium', source: 'SPEC-14, SPEC-16; S1; S5; S29',
  }),
  scenario({
    id: 'ref-european-only', category: 'Equation coverage',
    variants: [
      'Reference for TLC, RV and DLCO: GLI equations derived in people of European ancestry, applied to every patient irrespective of requisition group.',
      'Report note: lung-volume and diffusing-capacity references are the European-ancestry GLI sets for every patient.',
      'Laboratory policy: TLC and TLCO use the European-ancestry GLI sets without an ancestry adjustment, in line with the ATS 2023 statement.',
    ],
    applies: (d) => d.panel === 'full' && d.group !== 'White',
    weight: 1.5,
    caveats: [
      { id: 'volumes-dlco-european-only', weight: 'minor', text: 'The GLI lung-volume and DLCO equations were derived in people of European ancestry, so the limitation lies in the reference population rather than a missing group-specific equation; the ATS 2023 statement advises against ancestry adjustment factors for lung volumes and DLCO. Spirometry and lung volumes or DLCO therefore rely on different reference populations, and discordance between them calls for extra caution.' },
    ],
    decoyCaveats: [{ id: 'decoy-volumes-adjust-group', text: 'The volume and DLCO references should be adjusted by a group-specific factor before classification.' }],
    confidence: 'high', source: 'SPEC-17; S5; S29',
  }),

  scenario({
    id: 'iface-tracheostomy', category: 'Interface', exclusive: 'interface',
    variants: [
      'Tracheostomy: tested through an adapter on the cuffed tube.',
      'Patient has a tracheostomy; seal checked with the cuff inflated, flows measured through a connector.',
      'Trach in place, adapter used; some air escape heard on the second blow.',
    ],
    weight: 0.4,
    effects: { preTest: { notes: 'tracheostomy interface' }, maneuver: { forced: [{ fault: 'leak', p: 0.45, first: [0, 1] }] }, physiology: { fvcMult: [0.9, 0.97] } },
    caveats: [
      { id: 'trach-interface-unreliable', weight: 'major', text: 'A tracheostomy adapter alters dead space and may leak, so flows and volumes are less reliable than with a mouthpiece. The ATS/ERS 2019 statement allows tubing connectors and requires the interface to be recorded; the results warrant cautious interpretation and are usable at best if a leak occurs.' },
    ],
    decoyCaveats: [{ id: 'decoy-trach-dlco', text: 'The tracheostomy improves gas mixing and raises the DLCO.' }],
    confidence: 'medium', source: 'SPEC-07; S1; effect mem',
  }),
  scenario({
    id: 'iface-dentures-loose', category: 'Interface', exclusive: 'interface',
    variants: [
      'Dentures left in; poorly fitting, slipping on forced expiration.',
      'Upper plate loose, patient props it with the tongue; mouthpiece seal inconsistent.',
      'Ill-fitting dentures; air escaped at the lips on blows {blows}.',
    ],
    applies: (d) => d.age >= 55,
    weight: 1,
    effects: { maneuver: { forced: [{ fault: 'mouthpiece-obstruction', p: 0.3, first: [0, 2] }, { fault: 'leak', p: 0.3, first: [0, 2] }] } },
    vars: (fx, c) => ({ blows: c.blows('leak') }),
    caveats: [
      { id: 'dentures-poor-fit-leak', weight: 'major', text: 'Poorly fitting dentures can cause an air leak or an obstructed mouthpiece, which makes the affected maneuvers unacceptable. Well-fitting dentures are usually left in, and studies on removing them have conflicting findings.' },
    ],
    decoyCaveats: [{ id: 'decoy-dentures-removed', text: 'Dentures should always be removed because they raise the FVC.' }],
    confidence: 'medium', source: 'SPEC-08; S1',
  }),
  scenario({
    id: 'iface-dentures-ok', category: 'Interface', exclusive: 'interface', noncontributory: true,
    variants: [
      'Well-fitting dentures left in for the test; good lip seal.',
      'Denture wearer: dentures kept in and the fit checked, no leak on any blow.',
      'Dentures in place, patient comfortable with the mouthpiece.',
    ],
    applies: (d) => d.age >= 55,
    weight: 0.8,
    effects: { preTest: { notes: 'well-fitting dentures left in' } },
    caveats: [
      { id: 'dentures-ok-no-change', weight: 'minor', text: 'Well-fitting dentures that stay in place for the test do not change the interpretation; they are usually left in (ATS/ERS 2019).' },
    ],
    decoyCaveats: [{ id: 'decoy-dentures-invalid-fvc', text: 'The dentures should have been removed; leaving them in invalidates the FVC.' }],
    confidence: 'medium', source: 'SPEC-08; S1',
  }),
  scenario({
    id: 'iface-facial-weakness', category: 'Interface', exclusive: 'interface',
    variants: [
      'Facial weakness (Bell\'s palsy): cannot seal the lips; flange mouthpiece with operator assistance.',
      'Bulbar weakness; lip seal poor, air escape on blows {blows}.',
      'Unable to purse the lips; assisted seal held for each blow.',
    ],
    weight: byArchetype({ 'restriction-extraparenchymal': 4 }, 0.5),
    effects: { maneuver: { forced: [{ fault: 'leak', p: 0.6, first: [0, 1] }], faultProb: { 'slow-start': 0.4 } }, physiology: { fvcMult: [0.9, 0.97] } },
    vars: (fx, c) => ({ blows: c.blows('leak') }),
    caveats: [
      { id: 'facial-weakness-leak', weight: 'major', text: 'A leak at the lips makes the affected maneuvers unacceptable and reduces measured FVC, FEV1 and peak expiratory flow. Neuromuscular weakness also slows the rise to peak expiratory flow, so the back-extrapolated volume may exceed its limit; in that setting, the operator may override the automatic acceptability flag (ATS/ERS 2019).' },
      { id: 'weakness-true-low-fvc', weight: 'major', text: 'Facial or bulbar weakness often accompanies generalized neuromuscular disease, and respiratory-muscle weakness itself lowers FVC with a preserved or elevated FEV1/FVC ratio. A low FVC should therefore not be attributed to the leak alone: lung volume measurements and, where indicated, respiratory-muscle strength testing are needed to distinguish technique artifact from true weakness.' },
    ],
    decoyCaveats: [{ id: 'decoy-weakness-parenchymal', text: 'The low FVC indicates parenchymal lung disease.' }],
    confidence: 'medium', source: 'SPEC-09; S1; S24',
  }),

  scenario({
    id: 'coop-language-cognitive', category: 'Cooperation', exclusive: 'effort',
    variants: [
      'Interpreter used; patient cognitively impaired and did not follow the command to blast out.',
      'Language barrier: instructions relayed by a family member; effort inconsistent.',
      'Patient confused about the instructions; coached repeatedly, short blows.',
    ],
    weight: 0.8,
    effects: { maneuver: { effort: { fvc: [0.85, 0.93], fev1: [0.83, 0.92], r: [0.07, 0.12] }, faultProb: { 'variable-effort': 0.5, 'early-termination': 0.3 } } },
    caveats: [
      { id: 'coop-submaximal-unreliable', weight: 'major', text: 'Inability to understand or follow instructions usually leads to submaximal and variable results (ATS/ERS 2019). FEV1, FVC, and peak expiratory flow are reduced, and the FEV1/FVC ratio is unreliable. A low quality grade reduces confidence in the measurements and does not establish disease.' },
    ],
    decoyCaveats: [{ id: 'decoy-coop-airflow', text: 'The low flows demonstrate severe airflow obstruction.' }],
    confidence: 'high', source: 'SPEC-11; S1',
  }),
  scenario({
    id: 'coop-anxiety', category: 'Cooperation', exclusive: 'effort',
    variants: [
      'Anxious and hyperventilating before the test; coaching needed between blows.',
      'Patient visibly nervous, held breath at the top and started late.',
      'Worried about the mouthpiece; short, hesitant efforts.',
    ],
    weight: 0.9,
    effects: { maneuver: { effort: { fvc: [0.94, 0.98], fev1: [0.94, 0.98], r: [0.05, 0.09] }, faultProb: { 'variable-effort': 0.5, 'slow-start': 0.35, 'early-termination': 0.25 } } },
    caveats: [
      { id: 'anxiety-variable-effort', weight: 'major', text: 'Anxiety produces hesitant starts, early termination, and variable effort, reducing flows and worsening repeatability. When flow-volume loops vary from maneuver to maneuver, technique contributes to the values, and airway disease cannot be excluded or confirmed from this session; repeat testing with better coaching helps distinguish poor technique from airway disease.' },
    ],
    decoyCaveats: [{ id: 'decoy-anxiety-dlco', text: 'The hyperventilation raised the DLCO.' }],
    confidence: 'low', source: 'SPEC-11; S1; thin evidence beyond S1',
  }),
  scenario({
    id: 'coop-pain-chest-wall', category: 'Pain', exclusive: 'effort',
    variants: [
      'Rib fracture last week; pain limits full inspiration.',
      'Pleuritic chest pain on a deep breath; patient stops short of a full inspiration before the blast.',
      'Guards the left side because of musculoskeletal chest pain.',
    ],
    weight: 0.6,
    effects: { preTest: { notes: 'chest-wall pain' }, maneuver: { effort: { fvc: [0.86, 0.94], fev1: [0.88, 0.95], r: [0.06, 0.1] }, faultProb: { 'early-termination': 0.35 } } },
    caveats: [
      { id: 'pain-limits-inspiration', weight: 'major', text: 'Pain on deep inspiration limits lung inflation before forced expiration and shortens expiration, reducing FVC and FEV1 with a preserved FEV1/FVC ratio. A restrictive-appearing spirometric pattern caused by pain does not establish restriction, which requires TLC measurement on lung volume testing.' },
    ],
    decoyCaveats: [{ id: 'decoy-pain-obstruction', text: 'The low FEV1 reflects airway obstruction caused by the injury.' }],
    confidence: 'low', source: 'PRE-14 pain mechanism; S1; mem',
  }),

  scenario({
    id: 'env-altitude', category: 'Altitude', applies: fullPanel,
    variants: [
      'Laboratory elevation {elev} m. No altitude adjustment applied to DLCO.',
      'Testing site at moderate altitude ({elev} m); DLCO reported without altitude correction.',
      'Note: laboratory is {elev} m above sea level; DLCO not corrected for barometric pressure.',
    ],
    weight: 0.6,
    // The elevation is drawn, rounded to 50 m as printed, and the DLCO multiplier follows from it (lower alveolar PO2, unverified; src/scenarios/constants.js).
    effects: { preTest: { elevationM: [1400, 2000] } },
    finalize: (fx) => {
      const elevationM = Math.round(fx.preTest.elevationM / 50) * 50;
      return { ...fx, preTest: { ...fx.preTest, elevationM }, dlco: { ...fx.dlco, mult: altitudeDlcoMultiplier(elevationM) } };
    },
    vars: (fx) => ({ elev: String(fx.preTest.elevationM) }),
    caveats: [
      { id: 'altitude-dlco-unadjusted', weight: 'minor', text: 'DLCO depends on the alveolar oxygen tension. At altitude, the lower alveolar PO2 reduces competition between oxygen and CO for hemoglobin, so an unadjusted DLCO is higher than at sea level whether or not the patient lives at altitude, and an adjustment for barometric pressure is expected. The size of the simulated rise follows the laboratory elevation and is unverified. Long residence at altitude may add other changes that are not simulated, and the evidence is limited and partly conflicting. No source was found for adjusting the spirometry reference values.' },
    ],
    decoyCaveats: [{ id: 'decoy-altitude-spirometry', text: 'The altitude invalidates the spirometry because the flows are not corrected.' }],
    confidence: 'low', source: 'SPEC-18; S23 (search summaries)',
  }),
  scenario({
    id: 'body-obesity', category: 'Obesity',
    variants: [
      'BMI {bmi} kg/m2. Difficulty exhaling completely to residual volume.',
      'Weight {weight} kg, BMI {bmi} kg/m2; tidal breathing shallow while seated.',
      'Anthropometry: BMI {bmi} kg/m2; pt short of breath on exertion.',
    ],
    applies: (d) => BMI(d) >= 30 && d.archetype !== 'obesity-low-erv',
    weight: 3,
    exclusive: 'bmi',
    effects: { volumes: { ervMult: [0.8, 0.92], frcMult: [0.9, 0.97] }, physiology: { fvcMult: [0.97, 1.0] } },
    vars: (fx, c) => ({ bmi: c.bmi.toFixed(1), weight: String(c.d.weightKg) }),
    caveats: [
      { id: 'obesity-low-erv-not-restriction', weight: 'major', text: 'Obesity lowers ERV and FRC, while TLC is preserved except in severe obesity. A low ERV with a normal TLC reflects obesity rather than restriction, and a low FVC with a normal FEV1/FVC ratio requires a TLC measurement before restriction can be identified.' },
    ],
    decoyCaveats: [{ id: 'decoy-obesity-dlco-unreliable', text: 'The obesity makes the diffusing capacity unreliable.' }],
    confidence: 'medium', source: 'SPEC-19; S19',
  }),
  scenario({
    id: 'body-obesity-note', category: 'Obesity',
    variants: [
      'BMI {bmi} kg/m2. Difficulty exhaling completely to residual volume.',
      'Weight {weight} kg, BMI {bmi} kg/m2; tidal breathing shallow while seated.',
      'Anthropometry: BMI {bmi} kg/m2; short of breath on exertion.',
    ],
    applies: (d) => d.archetype === 'obesity-low-erv',
    weight: 4,
    exclusive: 'bmi',
    vars: (fx, c) => ({ bmi: c.bmi.toFixed(1), weight: String(c.d.weightKg) }),
    caveats: [
      { id: 'obesity-low-erv-not-restriction', weight: 'major', text: 'Obesity lowers ERV and FRC, while TLC is preserved except in severe obesity. A low ERV with a normal TLC reflects obesity rather than restriction, and a low FVC with a normal FEV1/FVC ratio requires a TLC measurement before restriction can be identified.' },
    ],
    decoyCaveats: [{ id: 'decoy-obesity-dlco-unreliable', text: 'The obesity makes the diffusing capacity unreliable.' }],
    confidence: 'medium', source: 'SPEC-19; S19',
  }),
  scenario({
    id: 'body-anemia-note', category: 'Anemia', exclusive: 'hb',
    variants: [
      'Hb {hb} g/dL from today\'s draw; DLCO adjusted for hemoglobin.',
      'Hemoglobin {hb} g/dL (blood count this morning). The reported DLCO includes the hemoglobin adjustment.',
      'CBC: Hb {hb} g/dL; adjustment applied by the laboratory software.',
    ],
    applies: (d) => d.panel === 'full' && d.hbGdl < (d.sex === 'M' ? 13 : 12),
    weight: 3,
    vars: (fx, c) => ({ hb: c.hb.toFixed(1) }),
    caveats: [
      { id: 'anemia-dlco-adjusted', weight: 'major', text: 'Low hemoglobin lowers the measured DLCO and KCO while VA is unchanged. The measured values are therefore compared with a reference adjusted for hemoglobin, as the 2017 standard recommends, so a DLCO that is low against the unadjusted reference can be within normal limits.' },
    ],
    decoyCaveats: [{ id: 'decoy-anemia-va', text: 'The anemia lowers the VA.' }],
    confidence: 'medium', source: 'SPEC-20; S22',
  }),
  scenario({
    id: 'dlco-hb-missing', category: 'Anemia', exclusive: 'hb', applies: fullPanel,
    variants: [
      'Hemoglobin not available at the time of the test; DLCO reported uncorrected.',
      'No blood count on file in the last month; hemoglobin adjustment skipped.',
      'Hb unknown (no blood drawn); DLCO reported without hemoglobin adjustment.',
    ],
    weight: byArchetype({ anemia: 5 }, 0.5),
    effects: { dlco: { hbAvailable: false } },
    caveats: [
      { id: 'hb-missing-dlco-unadjusted', weight: 'major', text: 'The DLCO is reported without hemoglobin adjustment. Low hemoglobin reduces the unadjusted DLCO and high hemoglobin increases it, so the contribution of anemia to a reduction cannot be determined until the hemoglobin concentration is known. A markedly low DLCO is still reported as impaired gas transfer and is not disregarded because a hemoglobin value is unavailable.' },
    ],
    decoyCaveats: [{ id: 'decoy-hb-missing-va', text: 'The missing hemoglobin makes the VA unreliable.' }],
    confidence: 'medium', source: 'DLC-10; S2; S22',
  }),
];

