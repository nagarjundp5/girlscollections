import { KIDS_MASTER_SIZES } from '@/data/masterSizes';
import { formatSizeLabel, isKidsGender } from '@/lib/formatSizeLabel';

export interface FormattedCardSize {
  raw: string;
  label: string; // Compact readable label e.g. "S", "M", "22Y", "3-4Y"
  inStock: boolean;
  sizeParam: string; // The URL query param e.g. "k22" or "M"
}

// Build fast lookup table
const KIDS_LOOKUP = new Map<string, { label: string; ageRange?: string; numericSize?: string }>();
KIDS_MASTER_SIZES.forEach((s) => {
  KIDS_LOOKUP.set(s.code.toLowerCase(), {
    label: formatSizeLabel(s.numeric_size || s.code, true),
    ageRange: s.age_range,
    numericSize: s.numeric_size,
  });
});

export function formatCardSize(
  rawSize: string | { size: string; inStock?: boolean; stock?: number },
  target?: string
): FormattedCardSize {
  const sizeStr = typeof rawSize === 'string' ? rawSize : rawSize.size || '';
  const inStock = typeof rawSize === 'string' ? true : (rawSize.inStock ?? ((rawSize.stock ?? 1) > 0));

  const clean = sizeStr.trim();
  const lower = clean.toLowerCase();
  const isKids = isKidsGender(target);

  // 1. Check Kids size (explicit target or k-prefixed code)
  if (isKids || (lower.startsWith('k') && /k\d+/.test(lower))) {
    return {
      raw: clean,
      label: formatSizeLabel(clean, true),
      inStock,
      sizeParam: clean,
    };
  }

  // 2. Women alpha sizes
  const womenUpper = clean.toUpperCase();
  if (['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL', '6XL', 'FS'].includes(womenUpper)) {
    return {
      raw: clean,
      label: womenUpper === '2XL' ? 'XXL' : womenUpper,
      inStock,
      sizeParam: clean,
    };
  }

  if (womenUpper === 'FREE SIZE') {
    return {
      raw: clean,
      label: 'FS',
      inStock,
      sizeParam: clean,
    };
  }

  return {
    raw: clean,
    label: clean,
    inStock,
    sizeParam: clean,
  };
}

