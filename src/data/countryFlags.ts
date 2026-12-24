export type FlagPattern =
  | 'h3'
  | 'v3'
  | 'h2'
  | 'cross-nordic'
  | 'union'
  | 'usa'
  | 'chile'
  | 'czechia'
  | 'china'
  | 'japan'
  | 'south-korea'
  | 'brazil'
  | 'uruguay'
  | 'south-africa'
  | 'ale'
  | 'fr-it';

export interface CountryFlagInfo {
  code: string;
  pattern: FlagPattern;
  colors: [string, string, string];
  primaryHex: number;
  emissiveHex: number;
}

const FLAG_MAP: Record<string, CountryFlagInfo> = {
  Argentina: {
    code: 'AR',
    pattern: 'h3',
    colors: ['#74acdf', '#ffffff', '#74acdf'],
    primaryHex: 0x74acdf,
    emissiveHex: 0x3b82f6,
  },
  Australia: {
    code: 'AU',
    pattern: 'union',
    colors: ['#012169', '#ffffff', '#e4002b'],
    primaryHex: 0x1d4ed8,
    emissiveHex: 0x1e40af,
  },
  Belgium: {
    code: 'BE',
    pattern: 'v3',
    colors: ['#18181b', '#facc15', '#dc2626'],
    primaryHex: 0xfacc15,
    emissiveHex: 0xd97706,
  },
  Brazil: {
    code: 'BR',
    pattern: 'brazil',
    colors: ['#009c3b', '#ffdf00', '#002776'],
    primaryHex: 0x16a34a,
    emissiveHex: 0x15803d,
  },
  Bulgaria: {
    code: 'BG',
    pattern: 'h3',
    colors: ['#ffffff', '#00966e', '#d62612'],
    primaryHex: 0x00966e,
    emissiveHex: 0x047857,
  },
  Chile: {
    code: 'CL',
    pattern: 'chile',
    colors: ['#0039a6', '#ffffff', '#d52b1e'],
    primaryHex: 0xd52b1e,
    emissiveHex: 0xb91c1c,
  },
  China: {
    code: 'CN',
    pattern: 'china',
    colors: ['#de2910', '#ffde00', '#de2910'],
    primaryHex: 0xde2910,
    emissiveHex: 0xdc2626,
  },
  Czechia: {
    code: 'CZ',
    pattern: 'czechia',
    colors: ['#11457e', '#ffffff', '#d7141a'],
    primaryHex: 0xd7141a,
    emissiveHex: 0x1d4ed8,
  },
  Finland: {
    code: 'FI',
    pattern: 'cross-nordic',
    colors: ['#ffffff', '#003580', '#003580'],
    primaryHex: 0x003580,
    emissiveHex: 0x2563eb,
  },
  France: {
    code: 'FR',
    pattern: 'v3',
    colors: ['#0055a4', '#ffffff', '#ef4135'],
    primaryHex: 0x0055a4,
    emissiveHex: 0x2563eb,
  },
  'France / Italy': {
    code: 'FR·IT',
    pattern: 'fr-it',
    colors: ['#0055a4', '#ffffff', '#009246'],
    primaryHex: 0x009246,
    emissiveHex: 0x0284c7,
  },
  Germany: {
    code: 'DE',
    pattern: 'h3',
    colors: ['#18181b', '#dd0000', '#ffce00'],
    primaryHex: 0xffce00,
    emissiveHex: 0xdc2626,
  },
  India: {
    code: 'IN',
    pattern: 'h3',
    colors: ['#ff9933', '#ffffff', '#138808'],
    primaryHex: 0xff9933,
    emissiveHex: 0xea580c,
  },
  Italy: {
    code: 'IT',
    pattern: 'v3',
    colors: ['#009246', '#ffffff', '#ce2b37'],
    primaryHex: 0x009246,
    emissiveHex: 0x16a34a,
  },
  Japan: {
    code: 'JP',
    pattern: 'japan',
    colors: ['#ffffff', '#bc002d', '#ffffff'],
    primaryHex: 0xbc002d,
    emissiveHex: 0xe11d48,
  },
  'New Zealand': {
    code: 'NZ',
    pattern: 'union',
    colors: ['#00247d', '#ffffff', '#cc142b'],
    primaryHex: 0x00247d,
    emissiveHex: 0x2563eb,
  },
  Norway: {
    code: 'NO',
    pattern: 'cross-nordic',
    colors: ['#ba0c2f', '#00205b', '#ffffff'],
    primaryHex: 0xba0c2f,
    emissiveHex: 0xef4444,
  },
  Peru: {
    code: 'PE',
    pattern: 'v3',
    colors: ['#d91023', '#ffffff', '#d91023'],
    primaryHex: 0xd91023,
    emissiveHex: 0xdc2626,
  },
  Poland: {
    code: 'PL',
    pattern: 'h2',
    colors: ['#ffffff', '#dc143c', '#dc143c'],
    primaryHex: 0xdc143c,
    emissiveHex: 0xe11d48,
  },
  'Private / ALE': {
    code: 'ALE',
    pattern: 'ale',
    colors: ['#f97316', '#0f172a', '#fbbf24'],
    primaryHex: 0xf97316,
    emissiveHex: 0xea580c,
  },
  Romania: {
    code: 'RO',
    pattern: 'v3',
    colors: ['#002b7f', '#fcd116', '#ce1126'],
    primaryHex: 0xfcd116,
    emissiveHex: 0xca8a04,
  },
  Russia: {
    code: 'RU',
    pattern: 'h3',
    colors: ['#ffffff', '#0039a6', '#d52b1e'],
    primaryHex: 0x2563eb,
    emissiveHex: 0x3b82f6,
  },
  'South Africa': {
    code: 'ZA',
    pattern: 'south-africa',
    colors: ['#007a4d', '#de3831', '#002395'],
    primaryHex: 0x007a4d,
    emissiveHex: 0x16a34a,
  },
  'South Korea': {
    code: 'KR',
    pattern: 'south-korea',
    colors: ['#ffffff', '#cd2e3a', '#0047a0'],
    primaryHex: 0x0047a0,
    emissiveHex: 0x2563eb,
  },
  Spain: {
    code: 'ES',
    pattern: 'h3',
    colors: ['#aa151b', '#f1bf00', '#aa151b'],
    primaryHex: 0xf1bf00,
    emissiveHex: 0xd97706,
  },
  Sweden: {
    code: 'SE',
    pattern: 'cross-nordic',
    colors: ['#006aa7', '#fecc00', '#fecc00'],
    primaryHex: 0x006aa7,
    emissiveHex: 0x0284c7,
  },
  UK: {
    code: 'GB',
    pattern: 'union',
    colors: ['#012169', '#ffffff', '#c8102e'],
    primaryHex: 0xc8102e,
    emissiveHex: 0x2563eb,
  },
  USA: {
    code: 'US',
    pattern: 'usa',
    colors: ['#3c3b6e', '#ffffff', '#b22234'],
    primaryHex: 0x2563eb,
    emissiveHex: 0xef4444,
  },
  Ukraine: {
    code: 'UA',
    pattern: 'h2',
    colors: ['#0057b7', '#ffd700', '#ffd700'],
    primaryHex: 0x0057b7,
    emissiveHex: 0xeab308,
  },
  Uruguay: {
    code: 'UY',
    pattern: 'uruguay',
    colors: ['#0038a8', '#ffffff', '#fcd116'],
    primaryHex: 0x0038a8,
    emissiveHex: 0x3b82f6,
  },
};

const DEFAULT_FLAG: CountryFlagInfo = {
  code: 'AT',
  pattern: 'h2',
  colors: ['#38bdf8', '#f8fafc', '#0284c7'],
  primaryHex: 0x38bdf8,
  emissiveHex: 0x0284c7,
};

export function getCountryFlagInfo(country: string): CountryFlagInfo {
  return FLAG_MAP[country] || DEFAULT_FLAG;
}
