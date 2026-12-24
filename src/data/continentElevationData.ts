export type ElevationCompareMode = 'average' | 'peak' | 'ice-dome';

export interface ContinentElevationEntry {
  id: string;
  code: string;
  name: string;
  shortName: string;
  avgElevM: number;
  bedrockAvgM: number;
  iceThicknessAvgM: number;
  maxIceM: number;
  peakName: string;
  peakElevM: number;
  areaMillionKm2: number;
  centerLat: number;
  centerLon: number;
  isIceSheetDome: boolean;
  /** Simplified coastline outline in normalized [-1, 1] x/z coordinates for crisp 3D extrusion */
  shapeXZ: Array<[number, number]>;
  /** Peak offset in normalized [-1, 1] x/z coordinates */
  peakOffsetXZ: [number, number];
  /** Concise comparison takeaway */
  fact: string;
  /** Accent phosphor tint */
  tintHex: string;
}

/**
 * Authoritative global continental & Greenland elevation comparison dataset.
 * Average elevations highlight why Antarctica (~2,500 m) towers over every other continent,
 * and how Greenland (~1,792 m) is a smaller, lower twin ice-sheet dome.
 */
export const CONTINENT_ELEVATIONS: ContinentElevationEntry[] = [
  {
    id: 'antarctica',
    code: 'ANT',
    name: 'Antarctica',
    shortName: 'Antarctica',
    avgElevM: 2500,
    bedrockAvgM: 410,
    iceThicknessAvgM: 2160,
    maxIceM: 4776,
    peakName: 'Vinson Massif',
    peakElevM: 4892,
    areaMillionKm2: 14.2,
    centerLat: -82.0,
    centerLon: 0.0,
    isIceSheetDome: true,
    shapeXZ: [
      [-0.78, -0.18], [-0.55, -0.58], [-0.1, -0.68], [0.42, -0.56],
      [0.74, -0.22], [0.8, 0.2], [0.56, 0.56], [0.12, 0.62],
      [-0.36, 0.54], [-0.72, 0.28], [-0.92, 0.62], [-0.84, 0.14],
    ],
    peakOffsetXZ: [-0.46, 0.34],
    fact: 'Highest continent on Earth by average height (2,500 m) — ~7.6× Australia! Over 85% of that height is glacial ice (avg 2.16 km thick).',
    tintHex: '#86efac',
  },
  {
    id: 'greenland',
    code: 'GRL',
    name: 'Greenland (Ice Dome)',
    shortName: 'Greenland',
    avgElevM: 1792,
    bedrockAvgM: 290,
    iceThicknessAvgM: 1500,
    maxIceM: 3410,
    peakName: 'Gunnbjørn Fjeld',
    peakElevM: 3694,
    areaMillionKm2: 2.16,
    centerLat: 72.0,
    centerLon: -40.0,
    isIceSheetDome: true,
    shapeXZ: [
      [-0.32, -0.88], [0.22, -0.92], [0.48, -0.55], [0.36, 0.02],
      [0.16, 0.56], [-0.04, 0.9], [-0.28, 0.66], [-0.42, 0.1],
      [-0.34, -0.45],
    ],
    peakOffsetXZ: [0.2, 0.32],
    fact: 'Earth’s only other major ice-sheet dome: similar bowl shape to Antarctica, but ~708 m lower on average and ~6.5× smaller in area.',
    tintHex: '#4ade80',
  },
  {
    id: 'asia',
    code: 'ASI',
    name: 'Asia',
    shortName: 'Asia',
    avgElevM: 950,
    bedrockAvgM: 950,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Mount Everest',
    peakElevM: 8849,
    areaMillionKm2: 44.6,
    centerLat: 34.0,
    centerLon: 92.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.86, -0.35], [-0.38, -0.68], [0.32, -0.72], [0.88, -0.42],
      [0.78, 0.08], [0.42, 0.48], [-0.02, 0.68], [-0.32, 0.42],
      [-0.64, 0.35], [-0.82, 0.05],
    ],
    peakOffsetXZ: [-0.06, 0.24],
    fact: 'Holds Earth’s highest summit (Everest, 8,849 m) and the Tibetan Plateau, yet averages only 950 m because of vast low plains across Siberia & China.',
    tintHex: '#34d399',
  },
  {
    id: 'africa',
    code: 'AFR',
    name: 'Africa',
    shortName: 'Africa',
    avgElevM: 750,
    bedrockAvgM: 750,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Kilimanjaro',
    peakElevM: 5895,
    areaMillionKm2: 30.3,
    centerLat: 2.0,
    centerLon: 20.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.56, -0.66], [0.16, -0.72], [0.64, -0.42], [0.54, 0.04],
      [0.34, 0.46], [0.06, 0.86], [-0.22, 0.64], [-0.32, 0.14],
      [-0.68, -0.1], [-0.74, -0.4],
    ],
    peakOffsetXZ: [0.3, 0.14],
    fact: 'High plateau continent (~750 m avg) lifted by the East African Rift domes, rising from the Cape escarpment to Kilimanjaro (5,895 m).',
    tintHex: '#2dd4bf',
  },
  {
    id: 'north-america',
    code: 'NAM',
    name: 'North America',
    shortName: 'N. America',
    avgElevM: 720,
    bedrockAvgM: 720,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Denali',
    peakElevM: 6190,
    areaMillionKm2: 24.7,
    centerLat: 45.0,
    centerLon: -100.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.86, -0.6], [-0.28, -0.72], [0.46, -0.58], [0.68, -0.2],
      [0.32, 0.24], [0.04, 0.72], [-0.22, 0.64], [-0.46, 0.18],
      [-0.78, -0.12],
    ],
    peakOffsetXZ: [-0.66, -0.44],
    fact: 'Western Rockies & Denali (6,190 m) balance vast flat central plains, producing a moderate 720 m continental average.',
    tintHex: '#22c55e',
  },
  {
    id: 'south-america',
    code: 'SAM',
    name: 'South America',
    shortName: 'S. America',
    avgElevM: 600,
    bedrockAvgM: 600,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Aconcagua',
    peakElevM: 6961,
    areaMillionKm2: 17.8,
    centerLat: -22.0,
    centerLon: -60.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.36, -0.78], [0.22, -0.64], [0.62, -0.26], [0.36, 0.22],
      [0.02, 0.62], [-0.12, 0.88], [-0.32, 0.62], [-0.38, 0.08],
      [-0.52, -0.34],
    ],
    peakOffsetXZ: [-0.26, 0.28],
    fact: 'Nearest continent across Drake Passage: the razor-steep Andes wall (6,961 m) drops sharply into the low Amazon Basin (~600 m avg).',
    tintHex: '#10b981',
  },
  {
    id: 'new-zealand',
    code: 'NZL',
    name: 'New Zealand',
    shortName: 'New Zealand',
    avgElevM: 388,
    bedrockAvgM: 388,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Aoraki / Mt Cook',
    peakElevM: 3724,
    areaMillionKm2: 0.27,
    centerLat: -41.8,
    centerLon: 172.5,
    isIceSheetDome: false,
    shapeXZ: [
      [0.14, -0.78], [0.44, -0.44], [0.26, -0.06], [0.02, 0.14],
      [-0.18, 0.42], [-0.46, 0.78], [-0.6, 0.56], [-0.32, 0.1],
      [-0.08, -0.32],
    ],
    peakOffsetXZ: [-0.28, 0.36],
    fact: 'Ross Sea gateway north of McMurdo: tiny landmass with dramatic alpine relief rising to 3,724 m (taller peak than Australia!).',
    tintHex: '#16a34a',
  },
  {
    id: 'europe',
    code: 'EUR',
    name: 'Europe',
    shortName: 'Europe',
    avgElevM: 340,
    bedrockAvgM: 340,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Mount Elbrus',
    peakElevM: 5642,
    areaMillionKm2: 10.2,
    centerLat: 50.0,
    centerLon: 15.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.68, 0.22], [-0.48, -0.22], [-0.14, -0.68], [0.34, -0.58],
      [0.72, -0.22], [0.68, 0.28], [0.34, 0.46], [-0.12, 0.32],
      [-0.48, 0.54],
    ],
    peakOffsetXZ: [0.58, 0.22],
    fact: 'Second-lowest continent (340 m avg) — expansive Northern European plains offset by the Alps and Caucasus (5,642 m).',
    tintHex: '#15803d',
  },
  {
    id: 'australia',
    code: 'AUS',
    name: 'Australia',
    shortName: 'Australia',
    avgElevM: 330,
    bedrockAvgM: 330,
    iceThicknessAvgM: 0,
    maxIceM: 0,
    peakName: 'Mt Kosciuszko',
    peakElevM: 2228,
    areaMillionKm2: 7.7,
    centerLat: -25.5,
    centerLon: 134.0,
    isIceSheetDome: false,
    shapeXZ: [
      [-0.74, -0.2], [-0.4, -0.6], [0.22, -0.62], [0.7, -0.28],
      [0.76, 0.22], [0.46, 0.56], [-0.12, 0.44], [-0.64, 0.4],
      [-0.82, 0.14],
    ],
    peakOffsetXZ: [0.56, 0.38],
    fact: 'Lowest and flattest continent on Earth (330 m avg). Antarctica’s average surface is ~7.6× taller than Australia’s!',
    tintHex: '#059669',
  },
];

export const COMPASS_CONTINENTS = CONTINENT_ELEVATIONS.filter((c) => c.id !== 'antarctica');
