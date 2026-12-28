/**
 * Peak expiratory flow reference values, NHANES III (Hankinson, Odencrantz and Fedan, Am J Respir Crit Care Med 1999;159:179-87,
 * Tables 4 and 5), the equations most laboratories in the United States print for PEF. The Global Lung Function Initiative
 * published no PEF equation.
 *
 *   PEF (L/s) = b0 + b1 age + b2 age^2 + b3 height^2        age in years, height in cm
 *
 * The lower limit replaces b3 by its lower-limit value. The coefficients are those of the Caucasian subjects and are applied to every
 * patient, which the report states. Ages 8 to 80. The article gives no z-score, so none is computed.
 */
const PEF = {
  M: { young: [20, [-0.5962, -0.12357, 0.013135]], adult: [1.0523, 0.08272, -0.001301], predicted: 0.00024962, lln: 0.00017635 },
  F: { young: [18, [-3.6181, 0.60644, -0.016846]], adult: [0.9267, 0.06929, -0.001031], predicted: 0.00018623, lln: 0.00012148 },
};
export const PEF_AGE_RANGE = [8, 80];

/**
 * @param {{ age: number, sex: 'M'|'F', heightCm: number }} p
 * @returns {{ predicted: number, lln: number }|null} L/s; null outside the published ages
 */
export function pefReference({ age, sex, heightCm }) {
  if (!(age >= PEF_AGE_RANGE[0] && age <= PEF_AGE_RANGE[1])) return null;
  const e = PEF[sex];
  const [b0, b1, b2] = age < e.young[0] ? e.young[1] : e.adult;
  const base = b0 + b1 * age + b2 * age * age, h2 = heightCm * heightCm;
  return { predicted: base + e.predicted * h2, lln: base + e.lln * h2 };
}
