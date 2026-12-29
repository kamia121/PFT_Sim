import { definePuzzler } from './session.js';

const ats2023 = ['ATS 2023: race and ethnicity in PFT interpretation', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10112445/'];
const ats2019 = ['ATS/ERS 2019: patient details', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6794117/'];
const ers2022 = ['ERS/ATS 2022: comparison with a healthy population', 'https://doi.org/10.1183/13993003.01499-2021'];
const foer = ['Foer 2021: reference inputs in transgender patients', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7919147/'];

/** Fixed synthetic raw values only. No numerical GLI outputs or unverified label changes are authored. */
export const PUZZLERS = Object.freeze([
  definePuzzler({
    id: 'same-breath-new-benchmark', version: 1, title: 'Two copies of one study',
    intro: 'A Black patient brings two copies of the same acceptable study. The software prints different percent-predicted values.',
    measurements: [{ label: 'FEV₁, both copies', value: 2.7, unit: 'L' }, { label: 'FVC, both copies', value: 3.6, unit: 'L' }, { label: 'TLC, both copies', value: 5.4, unit: 'L' }],
    sources: [ats2023, ['GLI Global original study', 'https://pubmed.ncbi.nlm.nih.gov/36383197/']],
    stages: [
      { reveal: 'The measured volumes, test date and quality assessment are identical. The reference-equation headers are on the next page.',
        question: { id: 'check', domain: 'metadata', claims: ['reference.scope', 'reference.measurements', 'reference.inputs'], prompt: 'Which check best identifies the cause of the discrepancy?', options: [['metadata', 'Compare the reference equation family, version and demographic inputs'], ['decline', 'Call the change a physiological decline'], ['race', 'Apply a race adjustment to the measured volumes']], accepted: ['metadata'], why: 'Identical measured values can yield different derived values when the reference equation or its inputs change. Check the reference header before interpreting a trend.' } },
      { reveal: 'Copy A uses the historical group-specific GLI-2012 spirometry equations. Copy B uses the race-neutral GLI Global spirometry equations. Both use the GLI-2021 equations for static lung volumes.',
        question: { id: 'domains', domain: 'metadata', claims: ['reference.scope', 'reference.measurements', 'reference.inputs'], prompt: 'Which comparison keeps measured values distinct from reference values?', options: [['same', 'Keep measured FEV₁, FVC and TLC fixed; compare the spirometry reference values'], ['tlc2012', 'Compare GLI-2012 TLC with GLI-2021 TLC'], ['compensate', 'Assume a physiological racial compensation lowered measured FVC']], accepted: ['same'], why: 'GLI-2012 and GLI Global provide spirometry reference equations. GLI-2021 provides reference equations for static lung volumes. Race does not justify altering measured volumes or applying an adjustment factor to TLC.' } },
      { reveal: 'The patient asks whether the revised report proves disease, or proves the first report was normal.',
        question: { id: 'limits', domain: 'uncertainty', claims: ['reference.measurements'], prompt: 'Which conclusion is supported?', options: [['context', 'Explain the change in reference equations and review test quality, prior measured values and clinical context'], ['artifact', 'Any new abnormality must be an artifact'], ['disease', 'An equation switch establishes a new diagnosis']], accepted: ['context'], why: 'A change in reference equations can alter classification without any change in measured values. Discordance alone cannot establish or exclude disease; assess the complete study and clinical context.' } },
    ],
  }),
  definePuzzler({
    id: 'registration-field-changed', version: 1, title: 'Two exports of one study',
    intro: 'A transgender woman has two exports of the same acceptable study after a registration update. The measured values are identical.',
    measurements: [{ label: 'FEV₁, both exports', value: 3.1, unit: 'L' }, { label: 'FVC, both exports', value: 4.2, unit: 'L' }],
    sources: [ats2019, ers2022, foer],
    stages: [
      { reveal: 'The registration system updated the recorded gender identity. The reference-input field is absent from the report export.',
        question: { id: 'input', domain: 'metadata', claims: ['reference.scope', 'reference.measurements', 'reference.inputs'], prompt: 'What should be checked before comparing percent-predicted values?', options: [['document', 'Ask the patient respectfully and verify the reference input and measured height used in each export'], ['guess', 'Infer the equation input from appearance or name'], ['normal', 'Choose the input that makes the study normal']], accepted: ['document'], why: 'Document the input actually used by the laboratory. Gender identity should not be guessed or silently substituted for a reference-equation input.' } },
      { reveal: 'The laboratory confirms that the software changed its binary reference-sex input between exports. The equation family and measured values were unchanged.',
        question: { id: 'sensitivity', domain: 'uncertainty', claims: ['reference.inputs', 'reference.transgender-uncertainty'], prompt: 'How should the two calculations be described?', options: [['sensitivity', 'A sensitivity analysis of the reference input, with the laboratory’s approach and its limitations documented'], ['true', 'The calculation matching gender identity is universally validated'], ['wrong', 'The identity update proves the original measurement was wrong']], accepted: ['sensitivity'], why: 'Changing a reference-equation input can alter derived values. Neither calculation validates an individual reference choice. Review the documented approach and longitudinal measured values.' } },
      { reveal: 'Further history includes puberty suppression and gender-affirming hormone therapy during adolescence. No numerical reference values and no diagnostic category have been supplied.',
        question: { id: 'development', domain: 'uncertainty', claims: ['reference.transgender-uncertainty'], prompt: 'Which response acknowledges the evidence gap?', options: [['uncertain', 'Review developmental history and corroborating data; acknowledge uncertainty in reference selection'], ['switch', 'Automatically switch equations after a fixed duration of hormone therapy'], ['diagnosis', 'Assign a pulmonary diagnosis from gender identity']], accepted: ['uncertain'], why: 'The optimal reference equation for transgender patients remains unresolved. No universal threshold for hormone therapy duration is established, and small studies in adults do not validate predictions in adolescents.' } },
    ],
  }),
  definePuzzler({
    id: 'normal-fev1-low-ratio', version: 2, title: 'Spirometry in an adult with exertional symptoms',
    intro: 'An adult with exertional symptoms has a preserved FEV₁. The referral calls the study normal.',
    measurements: [{ label: 'FEV₁', value: 4, unit: 'L' }, { label: 'FVC', value: 6, unit: 'L' }],
    sources: [ers2022, ['2024 authors’ clarification', 'https://doi.org/10.1183/13993003.00055-2024']],
    stages: [
      { reveal: 'The first page reports an FEV₁ within its reference range. The FEV₁/FVC reference limits and quality details are on the next page.',
        question: { id: 'ratio-check', domain: 'metadata', claims: ['reference.measurements'], prompt: 'What needs review before calling the study normal?', options: [['ratio', 'FEV₁/FVC against its reference limit, with test quality and metadata'], ['fev1', 'FEV₁ alone is enough to exclude obstruction'], ['copd', 'A large FVC establishes COPD']], accepted: ['ratio'], why: 'Airflow obstruction is identified from a low FEV₁/FVC ratio. FEV₁ and the FEV₁/FVC ratio answer different questions.' } },
      { reveal: 'In this qualitative scenario, an acceptable spirometry report shows an FEV₁/FVC ratio below the LLN with an FEV₁ above the LLN. No specific GLI predicted values are implied.',
        question: { id: 'grade', domain: 'interpretation', claims: ['severity.obstruction-normal-fev1-grade'], prompt: 'Which statement about severity is best supported?', options: [['mild', 'Mild obstructive impairment, following the 2024 authors’ reply'], ['normal', 'Normal spirometry because FEV₁ is normal'], ['ungraded', 'The 2022 standard defines no severity band when FEV₁ is within normal limits']], accepted: ['mild', 'ungraded'], why: 'The 2022 standard grades severity by z-score (normal above −1.645, mild to −2.5, moderate to −4, severe below −4). It defines no severity band for a low FEV₁/FVC ratio with an FEV₁ within normal limits and notes that this pattern may be a normal variant (dysanapsis). The 2024 authors’ reply is read here as classifying it as mild impairment; that reading has not been independently confirmed, so this question is not scored. Impairment grading is not a measure of overall disease severity.' } },
      { reveal: 'The FVC is large. There is no established pulmonary diagnosis and no longitudinal comparison yet.',
        question: { id: 'context', domain: 'uncertainty', claims: ['pattern.low-ratio-normal-fev1'], prompt: 'Which qualification is appropriate?', options: [['assess', 'Consider dysanapsis and assess symptoms, exposures, test quality and prior results'], ['diagnose', 'The ratio alone proves COPD'], ['dismiss', 'A large FVC excludes clinically important disease']], accepted: ['assess'], why: 'A low FEV₁/FVC ratio with an FEV₁ within normal limits may be a normal variant (dysanapsis); whether it represents airflow obstruction depends on the prior probability of obstructive disease and on further testing (2022 standard, p. 17 and Table 5). The clinical setting and longitudinal results matter; this pattern alone does not establish a diagnosis of COPD.' } },
    ],
  }),
  definePuzzler({
    id: 'normal-fvc-low-tlc', version: 2, title: 'Spirometry with a flagged volume section',
    intro: 'An adult has spirometry described as within normal limits, but the lung-volume section has been flagged.',
    measurements: [{ label: 'FEV₁', value: 3, unit: 'L' }, { label: 'FVC', value: 3.7, unit: 'L' }, { label: 'TLC', value: 4.2, unit: 'L' }],
    sources: [ers2022, ['Restriction despite normal spirometry: original study', 'https://pubmed.ncbi.nlm.nih.gov/40927550/']],
    stages: [
      { reveal: 'The referral summary states that the FVC is normal and that lung-volume testing is not needed. The quality of plethysmography and its reference header have not yet been reviewed.',
        question: { id: 'volume-check', domain: 'metadata', claims: ['volume.restriction'], prompt: 'What is the most useful next check?', options: [['check', 'Review measured TLC, lung-volume test quality and reference metadata'], ['ignore', 'Ignore the volume section because FVC is normal'], ['adjust', 'Apply a race factor to TLC until it agrees']], accepted: ['check'], why: 'In adults, a normal FVC and FEV₁/FVC ratio are highly reliable for ruling out restriction, and a normal FVC usually excludes it (2022 standard, p. 21 and Table 8). However, when TLC has been measured, TLC defines restriction and should be reviewed alongside measurement quality and reference metadata rather than overridden by spirometry.' } },
      { reveal: 'Assume the lung-volume measurement and reference inputs are appropriate: TLC is below the LLN, while FVC and FEV₁/FVC are not reduced. These are qualitative scenario assumptions rather than newly computed GLI values.',
        question: { id: 'restriction', domain: 'interpretation', claims: ['volume.restriction'], prompt: 'Which physiological pattern do these findings indicate?', options: [['restriction', 'Restrictive ventilatory impairment'], ['normal', 'Normal physiology because FVC is normal'], ['mixed', 'Mixed obstruction and restriction']], accepted: ['restriction'], why: 'A TLC below the LLN defines restrictive impairment. A normal FEV₁/FVC ratio does not indicate obstruction, and a normal FVC does not override a low measured TLC.' } },
      { reveal: 'The clinical team asks whether every patient with normal spirometry now needs lung-volume testing.',
        question: { id: 'scope', domain: 'uncertainty', claims: ['volume.restriction'], prompt: 'Which conclusion stays within the scope of this finding?', options: [['context', 'Consider clinical probability and the quality of available tests; this case is not a universal testing mandate'], ['all', 'Order volumes for every normal spirometry result'], ['ild', 'The discrepancy proves interstitial lung disease']], accepted: ['context'], why: 'This case addresses interpretation when lung volumes are already available. It does not specify an indication for lung-volume testing or establish the cause of restriction.' } },
    ],
  }),
]);

export function findPuzzler(id) {
  const c = PUZZLERS.find((item) => item.id === id);
  if (!c) throw new RangeError('Unknown puzzler');
  return c;
}
