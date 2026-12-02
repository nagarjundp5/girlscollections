const COLOUR_MAP: Record<string, string> = {
  red: '#B91C1C',
  crimson: '#991B1B',
  maroon: '#6B1D2F',
  wine: '#722F37',
  burgundy: '#5C162E',
  pink: '#EC4899',
  rose: '#E11D48',
  blush: '#F9A8D4',
  magenta: '#C026D3',
  rani: '#DB2777',
  fuchsia: '#D946EF',
  peach: '#FDBA74',
  coral: '#FB7185',
  orange: '#EA580C',
  rust: '#B45309',
  gold: '#C5A059',
  golden: '#C5A059',
  mustard: '#CA8A04',
  yellow: '#EAB308',
  haldi: '#FACC15',
  green: '#15803D',
  emerald: '#047857',
  mehndi: '#4D7C0F',
  olive: '#65A30D',
  mint: '#6EE7B7',
  sage: '#84A98C',
  teal: '#0D9488',
  turquoise: '#06B6D4',
  blue: '#2563EB',
  navy: '#1A1E3A',
  royal: '#1D4ED8',
  sky: '#38BDF8',
  pastel: '#BAE6FD',
  purple: '#7E22CE',
  plum: '#3A1530',
  violet: '#6D28D9',
  lavender: '#C4B5FD',
  lilac: '#DDD6FE',
  ivory: '#FAF8F5',
  cream: '#F5EFE6',
  white: '#FFFFFF',
  beige: '#D6C7B2',
  sand: '#E2D4C0',
  brown: '#78350F',
  coffee: '#451A03',
  black: '#1C1417',
  grey: '#6B7280',
  gray: '#6B7280',
  silver: '#CBD5E1',
};

export function getColourSwatchStyle(colourName: string): string {
  const lower = colourName.toLowerCase().trim();
  if (lower.includes('multi')) {
    return 'conic-gradient(#B91C1C, #EAB308, #15803D, #2563EB, #7E22CE, #B91C1C)';
  }
  if (COLOUR_MAP[lower]) return COLOUR_MAP[lower];
  for (const [key, hex] of Object.entries(COLOUR_MAP)) {
    if (lower.includes(key)) return hex;
  }
  return '#B8924A';
}
