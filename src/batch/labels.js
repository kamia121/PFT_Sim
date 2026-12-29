/**
 * Display labels of the batch page: the diagnostic patterns (archetypes) and the encounter scenarios ("issues") of
 * src/scenarios. The labels are UI text only; they change no case. A test checks that every archetype and every scenario
 * id has a label, so a scenario added to the catalog cannot be missing from the batch page.
 */
import { PREP_SCENARIOS } from '../scenarios/catalog-prep.js';
import { REFERENCE_SCENARIOS } from '../scenarios/catalog-reference.js';
import { QUALITY_SCENARIOS } from '../scenarios/catalog-quality.js';

export const PATTERN_LABELS = {
  normal: 'Normal',
  obstruction: 'Obstruction',
  'restriction-parenchymal': 'Restriction, parenchymal (low DLCO)',
  'restriction-extraparenchymal': 'Restriction, extraparenchymal (preserved KCO)',
  mixed: 'Mixed obstruction and restriction',
  nonspecific: 'Nonspecific pattern (low FVC, normal TLC)',
  'low-dlco': 'Isolated low DLCO',
  anemia: 'Anemia (hemoglobin-corrected DLCO)',
  'obesity-low-erv': 'Obesity (low ERV and FRC)',
  'bd-discordant': 'Discordant bronchodilator response',
  'central-airway': 'Central or upper airway obstruction (flattened loop)',
};

export const ISSUE_LABELS = {
  // preparation and clinical context
  'med-saba-recent': 'Short-acting bronchodilator not withheld',
  'med-laba-recent': 'Long-acting beta-agonist not withheld',
  'med-lama-recent': 'Long-acting antimuscarinic not withheld',
  'med-usual-inhalers': 'Tested on usual inhalers by request',
  'med-ics-today': 'Inhaled corticosteroid and montelukast taken today (no effect)',
  'med-allergy-spray': 'Nasal spray or antihistamine today (no effect)',
  'sub-smoked-within-hour': 'Smoked within 1 h of testing',
  'sub-vaped-within-hour': 'Vaped within 1 h of testing',
  'sub-smoked-hours-ago': 'Smoked hours before the DLCO, COHb not measured',
  'sub-cohb-measured': 'Raised carboxyhemoglobin measured, DLCO not adjusted',
  'sub-alcohol': 'Alcohol within 8 h of testing',
  'sub-caffeine': 'Caffeine before testing',
  'prep-exercise-recent': 'Vigorous exercise within 1 h',
  'prep-exercise-yesterday': 'Exercise the day before (no effect)',
  'prep-heavy-meal': 'Heavy meal before testing',
  'prep-binder': 'Chest binder or restrictive garment',
  'prep-oxygen-dlco': 'Supplemental oxygen shortly before the DLCO',
  'clin-mi-recent': 'Myocardial infarction within 1 wk',
  'clin-abdominal-surgery': 'Recent abdominal surgery with splinting',
  'clin-uri': 'Upper respiratory infection',
  'clin-fev1-falls-each-blow': 'FEV1 falls with each blow (maneuver-induced bronchospasm)',
  'clin-syncope-cough': 'Cough syncope, effort eased',
  // reference values and patient factors
  'height-kyphoscoliosis': 'Kyphoscoliosis, height from arm span',
  'height-no-legs': 'Lower-limb amputation, height from arm span',
  'height-unable-stand-ulna': 'Unable to stand, height from ulna length',
  'height-one-forearm-halfspan': 'Forearm amputation, height from half arm span',
  'height-old-chart': 'Height taken from an old chart entry',
  'sex-birth-default': 'Gender identity differs, sex assigned at birth used',
  'sex-identity-entered': 'Gender identity used for the reference',
  'sex-not-recorded': 'Sex not recorded, laboratory default used',
  'race-field-missing': 'Race and ethnicity field missing',
  'ref-european-only': 'Volume and DLCO equations from European-ancestry data only',
  'iface-tracheostomy': 'Tested through a tracheostomy',
  'iface-dentures-loose': 'Loose dentures',
  'iface-dentures-ok': 'Well-fitting dentures left in (no effect)',
  'iface-facial-weakness': 'Facial weakness, poor lip seal',
  'coop-language-cognitive': 'Language barrier or cognitive impairment',
  'coop-anxiety': 'Anxiety and hyperventilation',
  'coop-pain-chest-wall': 'Chest wall pain limits inspiration',
  'env-altitude': 'Laboratory at altitude',
  'body-obesity': 'Obesity noted (case without the obesity pattern)',
  'body-obesity-note': 'Obesity noted (obesity pattern case)',
  'body-anemia-note': 'Anemia, DLCO adjusted for hemoglobin',
  'dlco-hb-missing': 'Hemoglobin not available, DLCO uncorrected',
  // test quality
  'qs-submaximal-effort': 'Submaximal effort on every blow',
  'qs-slow-start': 'Slow start (large back-extrapolated volume)',
  'qs-early-termination': 'Early termination',
  'qs-no-plateau': 'No end-of-test plateau',
  'qs-cough-first-second': 'Cough in the first second',
  'qs-glottic-closure': 'Glottic closure',
  'qs-leak': 'Leak at the mouth',
  'qs-tongue-teeth': 'Tongue obstructing the mouthpiece',
  'qs-pause-at-tlc': 'Pause at full inspiration before the blast',
  'qs-variable-effort': 'Variable effort between blows',
  'qs-bd-set-small': 'Small post-bronchodilator set',
  'qs-bd-timing-short': 'Post-bronchodilator blows started too early',
  'qs-bd-better-effort': 'Better effort after the bronchodilator',
  'dlco-low-inspired-volume': 'DLCO: low inspired volume',
  'dlco-valsalva': 'DLCO: Valsalva during the breath-hold',
  'dlco-mueller': 'DLCO: Mueller maneuver during the breath-hold',
  'dlco-leak': 'DLCO: leak during the breath-hold',
  'pleth-pant-fast': 'Plethysmography: panting too fast',
  'pleth-thermal-drift': 'Plethysmography: thermal drift',
  'pleth-incomplete-ic': 'Plethysmography: incomplete inspiratory capacity',
};

/** The issue checkboxes of the batch page, in three groups that follow the three scenario catalogs. */
export const ISSUE_GROUPS = [
  { id: 'prep', label: 'Preparation and clinical context', ids: PREP_SCENARIOS.map((s) => s.id) },
  { id: 'reference', label: 'Reference values and patient factors', ids: REFERENCE_SCENARIOS.map((s) => s.id) },
  { id: 'quality', label: 'Test quality', ids: QUALITY_SCENARIOS.map((s) => s.id) },
];
