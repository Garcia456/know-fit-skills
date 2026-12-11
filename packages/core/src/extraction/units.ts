const LB_TO_KG = 0.45359237;

export interface ConvertedWeight {
  weight_kg: number | null;
  is_inferred: boolean;
}

export function toKilograms(
  weight: number | null,
  unit: 'kg' | 'lb' | null,
  isInferred: boolean,
): ConvertedWeight {
  if (weight === null) return { weight_kg: null, is_inferred: isInferred };
  if (unit === 'lb') return { weight_kg: Math.round(weight * LB_TO_KG * 100) / 100, is_inferred: isInferred };
  return { weight_kg: weight, is_inferred: isInferred };
}
