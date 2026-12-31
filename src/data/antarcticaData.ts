import {
  clamp,
  fbm2D,
  latLonToXZ,
  lerp,
  pointInPolygon,
  ridgedNoise2D,
  signedDistToPolygon,
  smoothstep,
  xzToLatLon,
} from './polarMath';
import { getSolarElevationDeg } from '../services/weatherService';
import type {
  HourlyPoint,
  IceCoreSiteInfo,
  IcebergInfo,
  PlaceLabel,
  ProbeReading,
  StationInfo,
  StationWeather,
  SubglacialLakeInfo,
  TransectSample,
  TraverseRoute,
  WildlifeSiteInfo,
} from '../types';

export type LatLon = [number, number];
export type XZ = [number, number];

function toXZPoly(latLons: LatLon[]): XZ[] {
  return latLons.map(([lat, lon]) => latLonToXZ(lat, lon));
}

/**
 * Grounded Antarctic continent coastline (lat, lon in degrees).
 * Ordered clockwise around the South Pole in EPSG:3031 view (0° -> E -> 180 -> W -> 0°).
 */
export const ANTARCTICA_COAST_LATLON: LatLon[] = [
  [-70.3, -2],
  [-70.1, 4],
  [-70.4, 9],
  [-70.1, 14],
  [-69.8, 20],
  [-70.1, 25],
  [-69.7, 30],
  [-69.4, 34],
  [-69.1, 39],
  [-67.9, 44],
  [-66.5, 49],
  [-66.0, 54],
  [-66.9, 59],
  [-67.6, 63],
  [-67.8, 67],
  [-69.2, 69.5],
  [-71.2, 70.5],
  [-72.8, 69.5],
  [-72.3, 72.5],
  [-70.6, 75.5],
  [-69.2, 77.5],
  [-68.0, 81],
  [-66.8, 86],
  [-66.6, 92],
  [-66.2, 98],
  [-66.1, 105],
  [-66.3, 111],
  [-66.1, 117],
  [-66.6, 123],
  [-66.3, 129],
  [-66.4, 134],
  [-66.8, 139],
  [-67.3, 144],
  [-68.4, 149],
  [-69.2, 155],
  [-70.2, 161],
  [-70.8, 166],
  [-71.6, 170.5],
  [-73.5, 169.5],
  [-75.1, 165.5],
  [-76.8, 163.5],
  [-78.0, 164.0],
  [-79.8, 161.5],
  [-81.8, 162.5],
  [-83.5, 167.0],
  [-84.7, 175.0],
  [-85.1, -172.0],
  [-84.4, -160.0],
  [-82.8, -152.5],
  [-80.8, -151.0],
  [-78.9, -155.0],
  [-77.3, -158.0],
  [-76.3, -152.0],
  [-75.5, -145.0],
  [-74.6, -137.0],
  [-74.2, -129.0],
  [-74.4, -121.0],
  [-73.8, -114.0],
  [-74.8, -108.0],
  [-75.3, -101.5],
  [-74.2, -98.5],
  [-72.8, -98.0],
  [-73.2, -92.0],
  [-73.4, -85.0],
  [-72.8, -79.0],
  [-72.4, -74.0],
  [-71.3, -70.0],
  [-69.8, -68.0],
  [-68.2, -67.6],
  [-66.7, -66.5],
  [-65.4, -64.6],
  [-64.2, -62.0],
  [-63.3, -59.5],
  [-63.1, -56.9],
  [-63.9, -57.2],
  [-64.8, -59.8],
  [-66.0, -62.2],
  [-67.4, -64.3],
  [-68.9, -64.8],
  [-70.5, -63.0],
  [-72.0, -61.8],
  [-73.8, -61.5],
  [-75.5, -64.5],
  [-77.2, -70.0],
  [-78.9, -76.0],
  [-80.6, -77.5],
  [-81.8, -71.0],
  [-82.1, -60.0],
  [-81.6, -49.0],
  [-80.4, -40.0],
  [-78.8, -35.0],
  [-77.6, -32.0],
  [-76.8, -28.0],
  [-75.5, -24.5],
  [-74.3, -21.0],
  [-72.9, -18.0],
  [-72.1, -14.0],
  [-71.3, -9.5],
  [-70.8, -5.5],
];

export interface IceShelfDef {
  id: string;
  name: string;
  elevationM: number;
  poly: XZ[];
}

export const ICE_SHELVES: IceShelfDef[] = [
  {
    id: 'ross',
    name: 'Ross Ice Shelf',
    elevationM: 58,
    poly: toXZPoly([
      [-77.5, 165.0],
      [-77.6, 173.0],
      [-77.9, -177.0],
      [-78.1, -168.0],
      [-77.6, -159.5],
      [-79.2, -153.5],
      [-81.2, -149.8],
      [-83.1, -151.5],
      [-84.8, -159.5],
      [-85.4, -172.0],
      [-85.0, 174.5],
      [-83.6, 165.5],
      [-81.6, 161.2],
      [-79.6, 160.2],
    ]),
  },
  {
    id: 'ronne-filchner',
    name: 'Filchner-Ronne Ice Shelf',
    elevationM: 52,
    poly: toXZPoly([
      [-74.4, -61.2],
      [-75.3, -55.0],
      [-76.4, -47.5],
      [-77.6, -41.5],
      [-77.5, -35.0],
      [-77.8, -31.0],
      [-79.1, -34.5],
      [-80.8, -39.5],
      [-82.0, -49.0],
      [-82.4, -61.0],
      [-82.1, -72.0],
      [-80.8, -78.5],
      [-78.8, -76.5],
      [-76.8, -69.5],
      [-75.2, -64.0],
    ]),
  },
  {
    id: 'amery',
    name: 'Amery Ice Shelf',
    elevationM: 64,
    poly: toXZPoly([
      [-68.6, 68.5],
      [-68.8, 72.5],
      [-69.2, 76.2],
      [-70.9, 75.8],
      [-72.9, 72.4],
      [-73.2, 68.8],
      [-71.2, 69.8],
    ]),
  },
  {
    id: 'larsen-c',
    name: 'Larsen C Ice Shelf',
    elevationM: 44,
    poly: toXZPoly([
      [-66.0, -61.6],
      [-66.4, -60.2],
      [-67.6, -61.0],
      [-68.8, -62.4],
      [-68.9, -65.1],
      [-67.4, -64.7],
      [-66.0, -62.7],
    ]),
  },
  {
    id: 'getz',
    name: 'Getz Ice Shelf',
    elevationM: 48,
    poly: toXZPoly([
      [-73.7, -135.0],
      [-73.3, -126.0],
      [-73.5, -118.0],
      [-74.6, -115.0],
      [-74.9, -122.0],
      [-74.6, -131.0],
      [-74.9, -136.5],
    ]),
  },
  {
    id: 'shackleton',
    name: 'Shackleton Ice Shelf',
    elevationM: 45,
    poly: toXZPoly([
      [-65.4, 95.0],
      [-65.2, 100.5],
      [-65.6, 104.5],
      [-66.6, 104.0],
      [-66.9, 98.0],
      [-66.8, 94.0],
    ]),
  },
];

export interface IslandDef {
  id: string;
  name: string;
  peakM: number;
  isAntarctic: boolean;
  poly: XZ[];
}

export const ISLANDS: IslandDef[] = [
  {
    id: 'alexander',
    name: 'Alexander Island',
    peakM: 2150,
    isAntarctic: true,
    poly: toXZPoly([
      [-68.9, -71.2],
      [-69.5, -69.5],
      [-71.2, -68.9],
      [-72.6, -70.0],
      [-72.4, -73.0],
      [-70.9, -73.5],
      [-69.4, -72.5],
    ]),
  },
  {
    id: 'thurston',
    name: 'Thurston Island',
    peakM: 1030,
    isAntarctic: true,
    poly: toXZPoly([
      [-71.7, -101.8],
      [-71.8, -98.0],
      [-72.4, -96.8],
      [-72.7, -99.8],
      [-72.4, -102.6],
    ]),
  },
  {
    id: 'ross-island',
    name: 'Ross Island',
    peakM: 3794,
    isAntarctic: true,
    poly: toXZPoly([
      [-77.15, 166.1],
      [-77.25, 168.9],
      [-77.78, 169.2],
      [-77.88, 166.5],
      [-77.52, 165.8],
    ]),
  },
  {
    id: 'south-shetlands',
    name: 'South Shetland Islands',
    peakM: 1400,
    isAntarctic: true,
    poly: toXZPoly([
      [-61.8, -58.4],
      [-62.1, -57.5],
      [-62.9, -60.2],
      [-62.6, -61.2],
    ]),
  },
  {
    id: 'south-orkneys',
    name: 'South Orkney Islands',
    peakM: 1265,
    isAntarctic: true,
    poly: toXZPoly([
      [-60.5, -46.2],
      [-60.4, -44.6],
      [-60.8, -44.4],
      [-60.9, -46.0],
    ]),
  },
  {
    id: 'south-georgia',
    name: 'South Georgia',
    peakM: 2935,
    isAntarctic: true,
    poly: toXZPoly([
      [-54.1, -37.9],
      [-54.2, -36.5],
      [-54.8, -35.8],
      [-55.0, -36.7],
      [-54.5, -38.1],
    ]),
  },
  {
    id: 'bouvet',
    name: 'Bouvet Island',
    peakM: 780,
    isAntarctic: true,
    poly: toXZPoly([
      [-54.25, 3.1],
      [-54.25, 3.7],
      [-54.6, 3.7],
      [-54.6, 3.1],
    ]),
  },
  {
    id: 'macquarie',
    name: 'Macquarie Island',
    peakM: 433,
    isAntarctic: false,
    poly: toXZPoly([
      [-54.4, 158.7],
      [-54.4, 159.1],
      [-54.9, 159.0],
      [-54.9, 158.6],
    ]),
  },
  {
    id: 'tierra-del-fuego',
    name: 'Tierra del Fuego',
    peakM: 1850,
    isAntarctic: false,
    poly: toXZPoly([
      [-54.0, -72.8],
      [-54.0, -66.0],
      [-55.2, -66.2],
      [-55.8, -67.6],
      [-55.5, -70.1],
      [-54.8, -72.5],
    ]),
  },
];

export const ANTARCTICA_COAST_XZ: XZ[] = toXZPoly(ANTARCTICA_COAST_LATLON);

interface GaussianFeature {
  x: number;
  z: number;
  sigma: number;
  amp: number;
}

function makeFeature(lat: number, lon: number, sigma: number, amp: number): GaussianFeature {
  const [x, z] = latLonToXZ(lat, lon);
  return { x, z, sigma, amp };
}

const ICE_DOMES: GaussianFeature[] = [
  makeFeature(-80.4, 77.4, 2.55, 4050), // Dome A
  makeFeature(-75.1, 123.3, 2.1, 3270), // Dome C
  makeFeature(-77.3, 39.7, 2.0, 3810), // Dome Fuji
  makeFeature(-90.0, 0.0, 2.15, 2880), // South Pole plateau
  makeFeature(-72.0, 5.0, 1.5, 2350),
  makeFeature(-70.5, 138.0, 1.25, 2050),
  makeFeature(-66.7, 112.8, 0.75, 1380),
  makeFeature(-80.0, -119.0, 1.7, 1850), // WAIS Divide
  makeFeature(-76.5, -130.0, 1.15, 1520),
  makeFeature(-69.0, -66.5, 0.55, 1620),
  makeFeature(-66.0, -63.5, 0.48, 1480),
];

const BEDROCK_FEATURES: GaussianFeature[] = [
  makeFeature(-80.5, 76.0, 1.05, 2850), // Gamburtsev Subglacial Mts
  makeFeature(-81.8, 70.0, 0.75, 2350),
  makeFeature(-74.0, 163.0, 0.45, 2650), // Transantarctic Mts
  makeFeature(-77.5, 162.5, 0.48, 2850),
  makeFeature(-80.8, 158.0, 0.48, 2750),
  makeFeature(-84.2, 170.0, 0.52, 3100),
  makeFeature(-86.0, -155.0, 0.52, 2600),
  makeFeature(-83.5, -60.0, 0.52, 1850),
  makeFeature(-78.5, -85.6, 0.42, 4200), // Vinson / Ellsworth
  makeFeature(-72.0, 2.5, 0.52, 2350), // Queen Maud Mts
  makeFeature(-72.2, 23.0, 0.62, 2450),
  // Deep Subglacial Basins (below sea level!)
  makeFeature(-80.3, -110.0, 1.15, -2450), // Bentley Trench
  makeFeature(-77.5, -128.0, 1.35, -1550), // Byrd Basin
  makeFeature(-74.5, 112.0, 1.5, -1400), // Aurora Basin
  makeFeature(-71.0, 145.0, 1.4, -1250), // Wilkes Basin
  makeFeature(-78.0, 106.0, 0.7, -950), // Lake Vostok trough
  makeFeature(-75.2, -101.0, 0.85, -1800), // Pine Island marine bed
  makeFeature(-70.5, 69.5, 0.75, -1500), // Lambert Graben
];

const ICE_STREAMS: GaussianFeature[] = [
  makeFeature(-75.1, -100.5, 0.75, 4200),
  makeFeature(-75.4, -106.8, 0.80, 3800),
  makeFeature(-71.0, 70.5, 0.85, 1500),
  makeFeature(-80.3, 158.0, 0.65, 900),
  makeFeature(-77.8, -81.0, 0.65, 1200),
  makeFeature(-66.8, 116.5, 0.70, 1800),
  makeFeature(-66.8, 99.5, 0.60, 1950),
  makeFeature(-70.5, 0.5, 0.65, 720),
  makeFeature(-67.2, -62.5, 0.55, 850),
  makeFeature(-79.5, -152.0, 0.85, 1100),
];

const GRAVITY_LOBES: GaussianFeature[] = [
  makeFeature(-80.5, 77.0, 1.5, -160),
  makeFeature(-72.0, 110.0, 1.8, 55),
  makeFeature(-79.0, -112.0, 1.3, 95),
  makeFeature(-70.5, 70.5, 0.8, 82),
  makeFeature(-74.0, -45.0, 1.6, -45),
  makeFeature(-60.0, -27.0, 1.1, -135),
  makeFeature(-75.0, 175.0, 1.4, 48),
  makeFeature(-65.0, -60.0, 0.9, 65),
];

export const RESEARCH_STATIONS: StationInfo[] = [
  // --- Major Year-Round Stations ---
  {
    id: 'south-pole',
    name: 'Amundsen-Scott South Pole',
    shortName: 'South Pole',
    country: 'USA',
    lat: -90.0,
    lon: 0.0,
    elevationM: 2835,
    iceThicknessM: 2700,
    type: 'Year-round',
    established: 1956,
    notes: 'Geographic South Pole observatory perched on 2.7 km of moving polar ice.',
  },
  {
    id: 'mcmurdo',
    name: 'McMurdo Station',
    shortName: 'McMurdo',
    country: 'USA',
    lat: -77.846,
    lon: 166.668,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1955,
    notes: 'Largest Antarctic logistics hub on volcanic Ross Island overlooking McMurdo Sound.',
  },
  {
    id: 'scott-base',
    name: 'Scott Base',
    shortName: 'Scott Base',
    country: 'New Zealand',
    lat: -77.849,
    lon: 166.768,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1957,
    notes: 'New Zealand station at Pram Point on Ross Island beside McMurdo Sound.',
  },
  {
    id: 'vostok',
    name: 'Vostok Station',
    shortName: 'Vostok',
    country: 'Russia',
    lat: -78.464,
    lon: 106.837,
    elevationM: 3488,
    iceThicknessM: 3750,
    type: 'Year-round',
    established: 1957,
    notes: 'Site of Earth’s coldest recorded air temperature (-89.2°C) above Lake Vostok.',
  },
  {
    id: 'concordia',
    name: 'Concordia (Dome C)',
    shortName: 'Concordia',
    country: 'France / Italy',
    lat: -75.1,
    lon: 123.35,
    elevationM: 3233,
    iceThicknessM: 3270,
    type: 'Year-round',
    established: 2005,
    notes: 'High-plateau station hosting the EPICA ice core spanning 800,000 years.',
  },
  {
    id: 'rothera',
    name: 'Rothera',
    shortName: 'Rothera',
    country: 'UK',
    lat: -67.568,
    lon: -68.126,
    elevationM: 4,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1975,
    notes: 'Marine biology and atmospheric gateway on Adelaide Island, Antarctic Peninsula.',
  },
  {
    id: 'palmer',
    name: 'Palmer Station',
    shortName: 'Palmer',
    country: 'USA',
    lat: -64.774,
    lon: -64.053,
    elevationM: 8,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1968,
    notes: 'Coastal research lab studying rapid warming and Southern Ocean krill ecosystems.',
  },
  {
    id: 'casey',
    name: 'Casey Station',
    shortName: 'Casey',
    country: 'Australia',
    lat: -66.282,
    lon: 110.528,
    elevationM: 42,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1969,
    notes: 'East Antarctic coastal station near Law Dome with fierce katabatic storms.',
  },
  {
    id: 'davis',
    name: 'Davis Station',
    shortName: 'Davis',
    country: 'Australia',
    lat: -68.576,
    lon: 77.967,
    elevationM: 13,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1957,
    notes: 'Located in the ice-free Vestfold Hills oasis along Prydz Bay.',
  },
  {
    id: 'mawson',
    name: 'Mawson Station',
    shortName: 'Mawson',
    country: 'Australia',
    lat: -67.603,
    lon: 62.874,
    elevationM: 16,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1954,
    notes: 'Oldest continuously occupied station south of the Antarctic Circle.',
  },
  {
    id: 'syowa',
    name: 'Syowa Station',
    shortName: 'Syowa',
    country: 'Japan',
    lat: -69.004,
    lon: 39.582,
    elevationM: 29,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1957,
    notes: 'East Ongul Island observatory monitoring aurora, upper atmosphere, and sea ice.',
  },
  {
    id: 'neumayer',
    name: 'Neumayer III',
    shortName: 'Neumayer III',
    country: 'Germany',
    lat: -70.674,
    lon: -8.274,
    elevationM: 42,
    iceThicknessM: 200,
    type: 'Year-round',
    established: 2009,
    notes: 'Elevated hydraulic station on the Ekström Ice Shelf running seismic monitoring.',
  },
  {
    id: 'troll',
    name: 'Troll Station',
    shortName: 'Troll',
    country: 'Norway',
    lat: -72.011,
    lon: 2.535,
    elevationM: 1270,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1990,
    notes: 'Norwegian Polar Institute station on snow-free rock supporting Quantarctica.',
  },
  {
    id: 'dumont',
    name: "Dumont d'Urville",
    shortName: "d'Urville",
    country: 'France',
    lat: -66.663,
    lon: 140.001,
    elevationM: 43,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1956,
    notes: 'Adélie Land base near the South Magnetic Pole and emperor penguin colonies.',
  },
  {
    id: 'zhongshan',
    name: 'Zhongshan Station',
    shortName: 'Zhongshan',
    country: 'China',
    lat: -69.373,
    lon: 76.372,
    elevationM: 11,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1989,
    notes: 'Larsemann Hills base serving inland traverses toward Dome A.',
  },
  {
    id: 'qinling',
    name: 'Qinling Station',
    shortName: 'Qinling',
    country: 'China',
    lat: -74.93,
    lon: 163.7,
    elevationM: 20,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 2024,
    notes: 'Year-round station on Inexpressible Island overlooking Terra Nova Bay in the Ross Sea.',
  },
  {
    id: 'jang-bogo',
    name: 'Jang Bogo Station',
    shortName: 'Jang Bogo',
    country: 'South Korea',
    lat: -74.624,
    lon: 164.229,
    elevationM: 36,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 2014,
    notes: 'Modern year-round station in Terra Nova Bay supporting glaciology and geophysics.',
  },
  {
    id: 'marambio',
    name: 'Base Marambio',
    shortName: 'Marambio',
    country: 'Argentina',
    lat: -64.241,
    lon: -56.625,
    elevationM: 198,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1969,
    notes: 'Year-round gravel-runway airfield at the northern tip of the Peninsula.',
  },
  {
    id: 'esperanza',
    name: 'Esperanza Base',
    shortName: 'Esperanza',
    country: 'Argentina',
    lat: -63.398,
    lon: -56.997,
    elevationM: 24,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1953,
    notes: 'Hope Bay settlement and weather station at the northernmost tip of the Peninsula.',
  },
  {
    id: 'belgrano-ii',
    name: 'Belgrano II',
    shortName: 'Belgrano II',
    country: 'Argentina',
    lat: -77.874,
    lon: -34.627,
    elevationM: 256,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1979,
    notes: 'Argentina’s southernmost base, anchored on bare rock beside the Filchner Ice Shelf.',
  },
  {
    id: 'san-martin',
    name: 'San Martín Base',
    shortName: 'San Martín',
    country: 'Argentina',
    lat: -68.13,
    lon: -67.101,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1951,
    notes: 'Rocky islet station inside Marguerite Bay studying glaciers and geomagnetism.',
  },
  {
    id: 'orcadas',
    name: 'Orcadas Base',
    shortName: 'Orcadas',
    country: 'Argentina',
    lat: -60.738,
    lon: -44.738,
    elevationM: 4,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1904,
    notes: 'Oldest continuously operated weather station in Antarctica on Laurie Island.',
  },
  {
    id: 'sanae-iv',
    name: 'SANAE IV',
    shortName: 'SANAE IV',
    country: 'South Africa',
    lat: -71.673,
    lon: -2.84,
    elevationM: 856,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1997,
    notes: 'Cliff-top elevated station on Vesleskarvet nunatak in Queen Maud Land.',
  },
  {
    id: 'novolazarevskaya',
    name: 'Novolazarevskaya',
    shortName: 'Novolazarev.',
    country: 'Russia',
    lat: -70.777,
    lon: 11.825,
    elevationM: 119,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1961,
    notes: 'Schirmacher Oasis base and major blue-ice air hub linking Cape Town to Antarctica.',
  },
  {
    id: 'maitri',
    name: 'Maitri Station',
    shortName: 'Maitri',
    country: 'India',
    lat: -70.767,
    lon: 11.732,
    elevationM: 117,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1989,
    notes: 'India’s second permanent station in the ice-free Schirmacher Oasis.',
  },
  {
    id: 'bharati',
    name: 'Bharati Station',
    shortName: 'Bharati',
    country: 'India',
    lat: -69.408,
    lon: 76.187,
    elevationM: 35,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 2012,
    notes: 'Coastal Larsemann Hills station focusing on oceanography and Prydz Bay geology.',
  },
  {
    id: 'progress',
    name: 'Progress Station',
    shortName: 'Progress',
    country: 'Russia',
    lat: -69.378,
    lon: 76.389,
    elevationM: 64,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1988,
    notes: 'Logistics gateway in the Larsemann Hills supporting inland traverses to Vostok.',
  },
  {
    id: 'mirny',
    name: 'Mirny Station',
    shortName: 'Mirny',
    country: 'Russia',
    lat: -66.553,
    lon: 93.01,
    elevationM: 35,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1956,
    notes: 'Historic Davis Sea coastal station staging glaciological studies in East Antarctica.',
  },
  {
    id: 'vernadsky',
    name: 'Vernadsky Base',
    shortName: 'Vernadsky',
    country: 'Ukraine',
    lat: -65.246,
    lon: -64.258,
    elevationM: 7,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1947,
    notes: 'Former Faraday Base where the Antarctic ozone hole was continuously tracked.',
  },
  {
    id: 'ohiggins',
    name: "O'Higgins Base",
    shortName: "O'Higgins",
    country: 'Chile',
    lat: -63.321,
    lon: -57.9,
    elevationM: 12,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1948,
    notes: 'Satellite-tracking and coastal research base on Trinity Peninsula.',
  },
  {
    id: 'bellingshausen',
    name: 'Bellingshausen',
    shortName: 'Bellingsh.',
    country: 'Russia',
    lat: -62.198,
    lon: -58.96,
    elevationM: 16,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1968,
    notes: 'King George Island station adjacent to the South Shetland Islands airfield.',
  },
  {
    id: 'great-wall',
    name: 'Great Wall Station',
    shortName: 'Great Wall',
    country: 'China',
    lat: -62.217,
    lon: -58.962,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1985,
    notes: 'China’s first Antarctic station on Fildes Peninsula, King George Island.',
  },
  {
    id: 'frei',
    name: 'Frei Montalva',
    shortName: 'Frei',
    country: 'Chile',
    lat: -62.2,
    lon: -58.963,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1969,
    notes: 'Meteorological hub operating Teniente Marsh airfield on King George Island.',
  },
  {
    id: 'carlini',
    name: 'Carlini Base',
    shortName: 'Carlini',
    country: 'Argentina',
    lat: -62.238,
    lon: -58.667,
    elevationM: 15,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1982,
    notes: 'Potter Cove marine biology station studying coastal glacier retreat.',
  },
  {
    id: 'king-sejong',
    name: 'King Sejong Station',
    shortName: 'King Sejong',
    country: 'South Korea',
    lat: -62.223,
    lon: -58.787,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1988,
    notes: 'Barton Peninsula station on King George Island researching coastal ecology.',
  },
  {
    id: 'arctowski',
    name: 'Arctowski Station',
    shortName: 'Arctowski',
    country: 'Poland',
    lat: -62.16,
    lon: -58.473,
    elevationM: 2,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1977,
    notes: 'Admiralty Bay year-round station monitoring penguin and seal populations.',
  },
  {
    id: 'ferraz',
    name: 'Comandante Ferraz',
    shortName: 'Ferraz',
    country: 'Brazil',
    lat: -62.085,
    lon: -58.391,
    elevationM: 8,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1984,
    notes: 'Modern rebuilt Brazilian station in Admiralty Bay on King George Island.',
  },
  {
    id: 'artigas',
    name: 'Artigas Base',
    shortName: 'Artigas',
    country: 'Uruguay',
    lat: -62.185,
    lon: -58.904,
    elevationM: 17,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1984,
    notes: 'Year-round base on King George Island running glaciology and atmospheric labs.',
  },
  {
    id: 'escudero',
    name: 'Escudero Station',
    shortName: 'Escudero',
    country: 'Chile',
    lat: -62.201,
    lon: -58.962,
    elevationM: 12,
    iceThicknessM: 0,
    type: 'Year-round',
    established: 1995,
    notes: 'Chilean Antarctic Institute scientific base on Fildes Peninsula.',
  },

  // --- Seasonal / Summer Stations ---
  {
    id: 'halley',
    name: 'Halley VI',
    shortName: 'Halley VI',
    country: 'UK',
    lat: -75.568,
    lon: -26.208,
    elevationM: 30,
    iceThicknessM: 150,
    type: 'Seasonal',
    established: 1956,
    notes: 'Relocatable ski-mounted modules on the Brunt Ice Shelf where the ozone hole was found.',
  },
  {
    id: 'kunlun',
    name: 'Kunlun Station (Dome A)',
    shortName: 'Kunlun',
    country: 'China',
    lat: -80.417,
    lon: 77.116,
    elevationM: 4087,
    iceThicknessM: 2900,
    type: 'Seasonal',
    established: 2009,
    notes: 'Highest station on the East Antarctic plateau near the Gamburtsev subglacial range.',
  },
  {
    id: 'taishan',
    name: 'Taishan Station',
    shortName: 'Taishan',
    country: 'China',
    lat: -73.864,
    lon: 76.974,
    elevationM: 2621,
    iceThicknessM: 1900,
    type: 'Seasonal',
    established: 2014,
    notes: 'Inland traverse waypoint midway between Zhongshan and Kunlun at Dome A.',
  },
  {
    id: 'dome-fuji',
    name: 'Dome Fuji Station',
    shortName: 'Dome Fuji',
    country: 'Japan',
    lat: -77.317,
    lon: 39.702,
    elevationM: 3810,
    iceThicknessM: 3090,
    type: 'Seasonal',
    established: 1995,
    notes: 'Second-highest Antarctic plateau base with a 720,000-year paleoclimate ice core.',
  },
  {
    id: 'mario-zucchelli',
    name: 'Mario Zucchelli',
    shortName: 'Zucchelli',
    country: 'Italy',
    lat: -74.694,
    lon: 164.113,
    elevationM: 15,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1986,
    notes: 'Italian summer headquarters at Terra Nova Bay supporting Concordia flights.',
  },
  {
    id: 'princess-elisabeth',
    name: 'Princess Elisabeth',
    shortName: 'P. Elisabeth',
    country: 'Belgium',
    lat: -71.95,
    lon: 23.347,
    elevationM: 1382,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 2009,
    notes: 'Zero-emission wind-and-solar station on Utsteinen Ridge in Queen Maud Land.',
  },
  {
    id: 'kohnen',
    name: 'Kohnen Station',
    shortName: 'Kohnen',
    country: 'Germany',
    lat: -75.0,
    lon: 0.067,
    elevationM: 2892,
    iceThicknessM: 2774,
    type: 'Seasonal',
    established: 2001,
    notes: 'Dronning Maud Land summer base drilling high-resolution deep ice cores.',
  },
  {
    id: 'aboa',
    name: 'Aboa Station',
    shortName: 'Aboa',
    country: 'Finland',
    lat: -73.042,
    lon: -13.407,
    elevationM: 480,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1988,
    notes: 'Finnish station on the Basen nunatak paired with neighboring Swedish Wasa.',
  },
  {
    id: 'wasa',
    name: 'Wasa Station',
    shortName: 'Wasa',
    country: 'Sweden',
    lat: -73.043,
    lon: -13.412,
    elevationM: 480,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1989,
    notes: 'Swedish summer research station sharing Vestfjella logistics with Aboa.',
  },
  {
    id: 'juan-carlos-i',
    name: 'Juan Carlos I',
    shortName: 'Juan Carlos I',
    country: 'Spain',
    lat: -62.663,
    lon: -60.389,
    elevationM: 12,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1988,
    notes: 'Livingston Island summer base in the South Shetland Islands.',
  },
  {
    id: 'gabriel-de-castilla',
    name: 'Gabriel de Castilla',
    shortName: 'G. de Castilla',
    country: 'Spain',
    lat: -62.976,
    lon: -60.675,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1989,
    notes: 'Volcanology observatory inside the flooded caldera of Deception Island.',
  },
  {
    id: 'mendel',
    name: 'Johann Gregor Mendel',
    shortName: 'Mendel',
    country: 'Czechia',
    lat: -63.801,
    lon: -57.882,
    elevationM: 9,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 2006,
    notes: 'James Ross Island summer station studying deglaciation and permafrost.',
  },
  {
    id: 'ohridski',
    name: 'St. Kliment Ohridski',
    shortName: 'Ohridski',
    country: 'Bulgaria',
    lat: -62.641,
    lon: -60.365,
    elevationM: 12,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1988,
    notes: 'Bulgarian research station along South Bay on Livingston Island.',
  },
  {
    id: 'machu-picchu',
    name: 'Machu Picchu Base',
    shortName: 'Machu Picchu',
    country: 'Peru',
    lat: -62.091,
    lon: -58.47,
    elevationM: 10,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1989,
    notes: 'Peruvian summer oceanography base in Admiralty Bay, King George Island.',
  },
  {
    id: 'law-racovita',
    name: 'Law-Racoviță-Negoiță',
    shortName: 'Law-Racoviță',
    country: 'Romania',
    lat: -69.388,
    lon: 76.379,
    elevationM: 35,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1986,
    notes: 'Larsemann Hills seasonal station focusing on biology and geomagnetism.',
  },
  {
    id: 'signy',
    name: 'Signy Research Station',
    shortName: 'Signy',
    country: 'UK',
    lat: -60.708,
    lon: -45.595,
    elevationM: 5,
    iceThicknessM: 0,
    type: 'Seasonal',
    established: 1947,
    notes: 'South Orkney Islands marine biology station monitoring seals and penguins.',
  },

  // --- Major Field & Blue-Ice Logistics Camps ---
  {
    id: 'union-glacier',
    name: 'Union Glacier Camp',
    shortName: 'Union Glacier',
    country: 'Private / ALE',
    lat: -79.768,
    lon: -83.262,
    elevationM: 700,
    iceThicknessM: 1200,
    type: 'Camp',
    established: 2010,
    notes: 'Major private seasonal camp and 3 km blue-ice runway in the Ellsworth Mountains.',
  },
  {
    id: 'wais-divide',
    name: 'WAIS Divide Camp',
    shortName: 'WAIS Divide',
    country: 'USA',
    lat: -79.483,
    lon: -112.086,
    elevationM: 1766,
    iceThicknessM: 3405,
    type: 'Camp',
    established: 2005,
    notes: 'Deep-field West Antarctic ice-coring and aviation hub on the ice divide.',
  },
  {
    id: 'byrd-camp',
    name: 'Byrd Surface Camp',
    shortName: 'Byrd Camp',
    country: 'USA',
    lat: -80.02,
    lon: -119.53,
    elevationM: 1530,
    iceThicknessM: 2100,
    type: 'Camp',
    established: 2011,
    notes: 'Seasonal skiway camp in Marie Byrd Land supporting Thwaites and Pine Island flights.',
  },
  {
    id: 'siple-dome',
    name: 'Siple Dome Field Camp',
    shortName: 'Siple Dome',
    country: 'USA',
    lat: -81.65,
    lon: -148.82,
    elevationM: 620,
    iceThicknessM: 1004,
    type: 'Camp',
    established: 1996,
    notes: 'West Antarctic aviation relay and glaciology camp flanking the Ross Ice Shelf.',
  },
  {
    id: 'lake-hoare',
    name: 'Lake Hoare (Dry Valleys)',
    shortName: 'Lake Hoare',
    country: 'USA',
    lat: -77.626,
    lon: 162.868,
    elevationM: 73,
    iceThicknessM: 0,
    type: 'Camp',
    established: 1978,
    notes: 'Permanent field camp inside the polar desert of the McMurdo Dry Valleys.',
  },
  {
    id: 'allan-hills',
    name: 'Allan Hills Camp',
    shortName: 'Allan Hills',
    country: 'USA',
    lat: -76.73,
    lon: 159.37,
    elevationM: 1850,
    iceThicknessM: 180,
    type: 'Camp',
    established: 2010,
    notes: 'Blue-ice paleoclimate field camp yielding million-year-old ancient ice cores.',
  },
  {
    id: 'sky-blu',
    name: 'Sky Blu Field Station',
    shortName: 'Sky Blu',
    country: 'UK',
    lat: -74.85,
    lon: -71.568,
    elevationM: 1350,
    iceThicknessM: 1100,
    type: 'Camp',
    established: 1993,
    notes: 'BAS blue-ice runway camp in Ellsworth Land serving deep-field Twin Otter operations.',
  },
  {
    id: 'fossil-bluff',
    name: 'Fossil Bluff Camp',
    shortName: 'Fossil Bluff',
    country: 'UK',
    lat: -71.326,
    lon: -68.278,
    elevationM: 90,
    iceThicknessM: 0,
    type: 'Camp',
    established: 1961,
    notes: 'Alexander Island fuel depot and weather camp on George VI Sound.',
  },
];

export const SUBGLACIAL_LAKES: SubglacialLakeInfo[] = [
  {
    id: 'lake-vostok',
    name: 'Lake Vostok',
    lat: -77.5,
    lon: 106.0,
    depthBelowIceM: 4000,
    areaKm2: 12500,
    waterDepthM: 900,
    notes: 'Largest known subglacial lake, sealed under 4 km of ice for ~15 million years.',
  },
  {
    id: 'lake-concordia',
    name: 'Lake Concordia',
    lat: -74.0,
    lon: 125.0,
    depthBelowIceM: 3900,
    areaKm2: 800,
    waterDepthM: 250,
    notes: 'Deep tectonic basin beneath Dome C identified via ice-penetrating radar.',
  },
  {
    id: 'lake-sovetskaya',
    name: 'Lake Sovetskaya',
    lat: -77.9,
    lon: 89.2,
    depthBelowIceM: 4100,
    areaKm2: 1600,
    waterDepthM: 900,
    notes: 'Deep subglacial lake adjacent to the buried Gamburtsev massif.',
  },
  {
    id: 'lake-ellsworth',
    name: 'Lake Ellsworth',
    lat: -78.9,
    lon: -90.6,
    depthBelowIceM: 3100,
    areaKm2: 29,
    waterDepthM: 156,
    notes: 'Isolated West Antarctic lake nestled in a deep fjord-like bedrock trough.',
  },
  {
    id: 'lake-mercer',
    name: 'Lake Mercer',
    lat: -84.6,
    lon: -149.5,
    depthBelowIceM: 1067,
    areaKm2: 160,
    waterDepthM: 15,
    notes: 'Hydrologically active lake beneath the Whillans Ice Plain sampled in 2018.',
  },
  {
    id: 'lake-whillans',
    name: 'Lake Whillans',
    lat: -84.2,
    lon: -153.6,
    depthBelowIceM: 800,
    areaKm2: 60,
    waterDepthM: 2,
    notes: 'Hosts chemosynthetic microbial life fed by geothermal heat.',
  },
  {
    id: 'lake-recovery',
    name: 'Recovery Lakes',
    lat: -81.1,
    lon: -28.0,
    depthBelowIceM: 3200,
    areaKm2: 4500,
    waterDepthM: 300,
    notes: 'Chain of giant lakes feeding rapid ice discharge into the Filchner Shelf.',
  },
];

export const WILDLIFE_SITES: WildlifeSiteInfo[] = [
  // Penguins (Emperor & Adélie)
  { id: 'cape-crozier', name: 'Cape Crozier', animal: 'penguin', animalLabel: 'Adélie Penguin', species: 'Adélie & Emperor Penguins', lat: -77.45, lon: 169.25, populationNote: '~270,000 Adélie pairs + Emperor colony' },
  { id: 'halley-bay', name: 'Halley Bay Colony', animal: 'penguin', animalLabel: 'Emperor Penguin', species: 'Emperor Penguins', lat: -75.6, lon: -27.2, populationNote: '15,000–25,000 breeding pairs' },
  { id: 'pointe-geologie', name: 'Pointe Géologie', animal: 'penguin', animalLabel: 'Emperor Penguin', species: 'Emperor Penguins', lat: -66.67, lon: 140.01, populationNote: '~3,500 pairs studied since 1952' },
  { id: 'snow-hill', name: 'Snow Hill Island', animal: 'penguin', animalLabel: 'Emperor Penguin', species: 'Emperor Penguins', lat: -64.52, lon: -57.45, populationNote: 'Northernmost Emperor colony (~4,000 pairs)' },
  { id: 'hope-bay', name: 'Hope Bay', animal: 'penguin', animalLabel: 'Adélie Penguin', species: 'Adélie Penguins', lat: -63.4, lon: -57.0, populationNote: '~120,000 breeding pairs' },
  { id: 'danger-islands', name: 'Danger Islands', animal: 'penguin', animalLabel: 'Adélie Penguin', species: 'Adélie Penguins', lat: -63.42, lon: -54.68, populationNote: '~750,000 pairs — Peninsula hotspot' },
  { id: 'atkabay', name: 'Atka Bay', animal: 'penguin', animalLabel: 'Emperor Penguin', species: 'Emperor Penguins', lat: -70.62, lon: -8.13, populationNote: '~9,000 pairs near Neumayer III' },
  { id: 'maud-coast', name: 'Amanda Bay', animal: 'penguin', animalLabel: 'Emperor Penguin', species: 'Emperor Penguins', lat: -69.26, lon: 76.83, populationNote: '~7,000 Emperor breeding pairs' },

  // Weddell Seals
  { id: 'erebus-bay', name: 'Erebus Bay Fast Ice', animal: 'seal', animalLabel: 'Weddell Seal', species: 'Weddell Seals (Leptonychotes weddellii)', lat: -77.72, lon: 166.15, populationNote: 'World’s longest-studied Weddell seal population (~600 adults)' },
  { id: 'marguerite-seals', name: 'Marguerite Bay Haul-out', animal: 'seal', animalLabel: 'Weddell Seal', species: 'Weddell Seals', lat: -67.85, lon: -68.9, populationNote: 'Seasonal breeding haul-outs along fast-ice cracks' },

  // Whales (Southern Ocean)
  { id: 'gerlache-whales', name: 'Gerlache Strait', animal: 'whale', animalLabel: 'Humpback Whale', species: 'Humpback Whales (Megaptera novaeangliae)', lat: -64.18, lon: -62.88, populationNote: 'Peak austral summer krill-feeding corridor in open water along the Peninsula' },
  { id: 'ross-blue-whale', name: 'Ross Sea Shelf Break', animal: 'whale', animalLabel: 'Blue Whale', species: 'Antarctic Blue Whale (Balaenoptera musculus)', lat: -71.2, lon: 175.8, populationNote: 'Summer feeding waters near rich Antarctic krill upwelling' },
  { id: 'weddell-whales', name: 'Scotia–Weddell Front', animal: 'whale', animalLabel: 'Blue Whale', species: 'Antarctic Blue & Fin Whales', lat: -64.8, lon: -39.5, populationNote: 'Major migratory baleen whale foraging zone' },

  // Wandering Albatross (Sub-Antarctic / Drake Passage)
  { id: 'south-georgia-alb', name: 'South Georgia (Bird Island)', animal: 'albatross', animalLabel: 'Wandering Albatross', species: 'Wandering Albatross (Diomedea exulans)', lat: -54.5, lon: -37.2, populationNote: 'Iconic sub-Antarctic nesting colony (~3.1 m wingspan)' },
  { id: 'drake-alb', name: 'Drake Passage Flyway', animal: 'albatross', animalLabel: 'Wandering Albatross', species: 'Wandering Albatross', lat: -57.8, lon: -64.5, populationNote: 'Dynamic soaring loop using roaring circumpolar westerlies' },
  { id: 'macquarie-alb', name: 'Macquarie Island', animal: 'albatross', animalLabel: 'Wandering Albatross', species: 'Wandering & Royal Albatross', lat: -54.65, lon: 158.9, populationNote: 'Protected Southern Ocean seabird breeding reserve' },
];

export const ICE_CORE_SITES: IceCoreSiteInfo[] = [
  { id: 'epica-dome-c', name: 'EPICA Dome C', lat: -75.1, lon: 123.35, depthM: 3270, ageKyr: 800, notes: 'Continuous 800,000-year greenhouse gas & deuterium record.' },
  { id: 'vostok-core', name: 'Vostok Core 5G', lat: -78.46, lon: 106.84, depthM: 3769, ageKyr: 420, notes: 'Four-glacial-cycle core terminating just above Lake Vostok.' },
  { id: 'dome-fuji-core', name: 'Dome Fuji Core', lat: -77.32, lon: 39.7, depthM: 3035, ageKyr: 720, notes: 'High-resolution East Antarctic record cross-validating Dome C.' },
  { id: 'wais-divide', name: 'WAIS Divide', lat: -79.48, lon: -112.09, depthM: 3405, ageKyr: 68, notes: 'Annual-layer resolved West Antarctic core capturing rapid bipolar shifts.' },
  { id: 'law-dome', name: 'Law Dome DSS', lat: -66.77, lon: 112.81, depthM: 1200, ageKyr: 90, notes: 'High-accumulation coastal core bridging modern & pre-industrial CO₂.' },
];

/**
 * Curated cartographic place-name labels projected crisp in screen space.
 */
export const PLACE_LABELS: PlaceLabel[] = [
  { id: 'east-ant', text: 'EAST ANTARCTICA', lat: -77.0, lon: 72.0, tier: 'continent' },
  { id: 'west-ant', text: 'WEST ANTARCTICA', lat: -79.5, lon: -108.0, tier: 'continent' },
  { id: 'south-pole', text: 'SOUTH POLE · 90°S', lat: -89.2, lon: 0.0, tier: 'feature' },
  { id: 'dome-a', text: 'Dome A (4,093 m)', lat: -80.4, lon: 77.4, tier: 'feature' },
  { id: 'peninsula', text: 'ANTARCTIC PENINSULA', lat: -66.8, lon: -64.5, tier: 'region' },
  { id: 'tam', text: 'TRANSANTARCTIC MTS', lat: -80.8, lon: 158.0, tier: 'region' },
  { id: 'qml', text: 'QUEEN MAUD LAND', lat: -73.0, lon: 12.0, tier: 'region' },
  { id: 'wilkes', text: 'WILKES LAND', lat: -70.5, lon: 125.0, tier: 'region' },
  { id: 'mbl', text: 'MARIE BYRD LAND', lat: -76.0, lon: -135.0, tier: 'region' },
  { id: 'ross-shelf', text: 'Ross Ice Shelf', lat: -81.5, lon: -175.0, tier: 'feature' },
  { id: 'ronne-shelf', text: 'Filchner-Ronne Shelf', lat: -78.8, lon: -56.0, tier: 'feature' },
  { id: 'amery-shelf', text: 'Amery Shelf', lat: -70.5, lon: 72.0, tier: 'feature' },
  { id: 'weddell', text: 'WEDDELL SEA', lat: -67.5, lon: -36.0, tier: 'sea' },
  { id: 'ross-sea', text: 'ROSS SEA', lat: -72.0, lon: 178.0, tier: 'sea' },
  { id: 'amundsen', text: 'AMUNDSEN SEA', lat: -69.5, lon: -108.0, tier: 'sea' },
  { id: 'bellings', text: 'BELLINGSHAUSEN SEA', lat: -67.0, lon: -82.0, tier: 'sea' },
  { id: 'drake', text: 'DRAKE PASSAGE', lat: -58.5, lon: -66.0, tier: 'sea' },
  { id: 'deception-island', text: 'Deception Island', lat: -62.976, lon: -60.675, tier: 'feature' },
  { id: 'mcmurdo-erebus', text: 'McMurdo & Erebus', lat: -77.849, lon: 166.669, tier: 'feature' },
  { id: 'vostok-hotspot', text: 'Lake Vostok', lat: -77.5, lon: 106.85, tier: 'feature' },
];

/**
 * Real Antarctic overland traverses, air supply corridors, and maritime shipping lanes.
 */
export const TRAVERSE_ROUTES: TraverseRoute[] = [
  {
    id: 'spot-route',
    name: 'South Pole Overland Traverse (SPoT)',
    kind: 'overland',
    points: [
      [-77.85, 166.67],
      [-79.6, 167.2],
      [-82.4, 168.5],
      [-84.9, 174.0],
      [-87.5, -168.0],
      [-90.0, 0.0],
    ],
  },
  {
    id: 'dome-c-traverse',
    name: 'French–Italian Dome C Traverse',
    kind: 'overland',
    points: [
      [-66.66, 140.0],
      [-68.6, 134.5],
      [-71.2, 129.0],
      [-73.5, 125.6],
      [-75.1, 123.35],
    ],
  },
  {
    id: 'kunlun-traverse',
    name: 'Zhongshan – Dome A Traverse',
    kind: 'overland',
    points: [
      [-69.37, 76.37],
      [-72.2, 76.8],
      [-75.4, 77.1],
      [-78.2, 77.3],
      [-80.4, 77.4],
    ],
  },
  {
    id: 'peninsula-air',
    name: 'South America – Rothera Air Corridor',
    kind: 'air',
    points: [
      [-54.8, -68.3],
      [-59.2, -66.5],
      [-63.5, -63.0],
      [-67.57, -68.13],
    ],
  },
  {
    id: 'union-glacier-air',
    name: 'Punta Arenas – Union Glacier Corridor',
    kind: 'air',
    points: [
      [-54.0, -70.9],
      [-62.0, -74.5],
      [-71.5, -79.0],
      [-79.77, -83.26],
    ],
  },
  {
    id: 'cape-town-troll',
    name: 'Cape Town – Troll DROMLAN Corridor',
    kind: 'air',
    points: [
      [-54.0, 12.0],
      [-62.0, 7.5],
      [-68.0, 4.2],
      [-72.01, 2.54],
    ],
  },
  {
    id: 'hobart-casey',
    name: 'Hobart – Casey Supply Lane',
    kind: 'maritime',
    points: [
      [-54.0, 136.0],
      [-58.5, 127.0],
      [-62.5, 118.0],
      [-66.28, 110.53],
    ],
  },
  {
    id: 'nz-mcmurdo',
    name: 'Christchurch – McMurdo Supply Lane',
    kind: 'maritime',
    points: [
      [-54.0, 171.0],
      [-61.5, 170.5],
      [-69.5, 171.5],
      [-77.85, 166.67],
    ],
  },
];

/**
 * Major Antarctic geological / tectonic rift systems & South Magnetic Pole.
 */
export const TECTONIC_LINES: Array<{ id: string; name: string; points: LatLon[] }> = [
  {
    id: 'wars',
    name: 'West Antarctic Rift System',
    points: [
      [-72.5, 170.0],
      [-76.5, 164.0],
      [-80.5, 158.0],
      [-83.5, -145.0],
      [-81.0, -112.0],
      [-77.0, -96.0],
      [-73.5, -80.0],
    ],
  },
  {
    id: 'lambert-rift',
    name: 'Lambert–Amery Graben',
    points: [
      [-68.5, 72.5],
      [-71.2, 70.0],
      [-73.8, 68.5],
      [-76.8, 69.5],
    ],
  },
  {
    id: 'sandwich-trench',
    name: 'South Sandwich Subduction Arc',
    points: [
      [-54.8, -28.0],
      [-56.5, -25.2],
      [-58.8, -24.5],
      [-60.6, -26.8],
    ],
  },
];

/**
 * Tracked mega-icebergs & calving fronts.
 */
export const ICEBERGS: IcebergInfo[] = [
  {
    id: 'a23a',
    name: 'Iceberg A-23A',
    lat: -61.2,
    lon: -46.8,
    areaKm2: 3670,
    scale: 1.0,
    notes: 'Calved from Filchner Ice Shelf in 1986; drifting through Scotia Sea.',
  },
  {
    id: 'd28',
    name: 'Iceberg D-28 (Molar)',
    lat: -66.1,
    lon: 56.4,
    areaKm2: 1480,
    scale: 0.72,
    notes: 'Calved from Amery Ice Shelf in 2019; carried west by coastal current.',
  },
  {
    id: 'b15ab',
    name: 'Iceberg B-15AB',
    lat: -66.8,
    lon: 152.5,
    areaKm2: 640,
    scale: 0.54,
    notes: 'Remnant of giant Ross Ice Shelf B-15 calving event of March 2000.',
  },
  {
    id: 'a81',
    name: 'Iceberg A-81',
    lat: -73.8,
    lon: -33.2,
    areaKm2: 1550,
    scale: 0.74,
    notes: 'Calved from Brunt Ice Shelf near Halley VI in January 2023.',
  },
];

export const SOUTH_MAGNETIC_POLE: LatLon = [-63.9, 135.4];

export function getClimatologyWeather(station: StationInfo, month: number): StationWeather {
  const season = Math.cos(((month - 0.5) / 12) * Math.PI * 2);
  const latFactor = clamp((Math.abs(station.lat) - 63) / 27, 0, 1);
  const elevLapse = (station.elevationM / 1000) * -9.8;

  const baseCoastTemp = lerp(-15.5, -1.5, (season + 1) * 0.5);
  const inlandCool = latFactor * lerp(28, 12, (season + 1) * 0.5);
  const temp = baseCoastTemp - inlandCool + elevLapse * 0.65;

  const coastalBand = Math.exp(-Math.pow((latFactor - 0.25) / 0.25, 2));
  const winterBoost = lerp(1.38, 0.85, (season + 1) * 0.5);
  const windSpeed = clamp((5.5 + coastalBand * 9.0) * winterBoost, 3.0, 26.0);
  const windDir = (115 + Math.sin(station.lon * 0.05) * 35 + 360) % 360;
  const pressure = 984 + latFactor * 14 - coastalBand * 9 + season * 5;
  const humidity = clamp(76 - latFactor * 42 + season * 6, 18, 92);
  const cloudCover = clamp(32 + coastalBand * 48, 10, 95);

  let weatherCode = 0;
  if (coastalBand > 0.55 && season < 0.2) weatherCode = 73;
  else if (windSpeed > 15) weatherCode = 85;
  else if (coastalBand > 0.35) weatherCode = 3;

  const hourly: HourlyPoint[] = [];
  for (let h = 0; h < 48; h += 2) {
    const wave = Math.sin((h / 24) * Math.PI * 2 + station.lon * 0.02);
    hourly.push({
      timeIso: '',
      hourLabel: `+${h}h`,
      temperatureC: Math.round((temp + wave * 2.1) * 10) / 10,
      windSpeedMs: Math.round(Math.max(1.5, windSpeed + Math.cos(h * 0.25) * 2.6) * 10) / 10,
      pressureHpa: Math.round((pressure + Math.sin(h * 0.12) * 5.2) * 10) / 10,
      cloudCoverPct: Math.round(clamp(cloudCover + wave * 18, 5, 100)),
      snowfallCm: weatherCode >= 70 ? Math.max(0, Math.round((wave + 0.8) * 3) / 10) : 0,
    });
  }

  return {
    stationId: station.id,
    temperatureC: Math.round(temp * 10) / 10,
    windSpeedMs: Math.round(windSpeed * 10) / 10,
    windDirectionDeg: Math.round(windDir),
    pressureHpa: Math.round(pressure),
    humidityPct: Math.round(humidity),
    cloudCoverPct: Math.round(cloudCover),
    weatherCode,
    source: 'climatology',
    hourly,
  };
}

export interface TerrainSample {
  isLand: boolean;
  isIceShelf: boolean;
  isIsland: boolean;
  isRockOutcrop: boolean;
  coastSignedDist: number;
  iceSurfaceM: number;
  bedrockM: number;
  bathymetryM: number;
  iceThicknessM: number;
  iceVelocityMPerYr: number;
  gravityAnomalyMGal: number;
}

/**
 * High-detail Antarctic topography, bedrock, bathymetry, ice velocity & gravity sampler.
 * Balanced ridge sharpening prevents bulbous smooth mountains.
 */
export function sampleTerrain(x: number, z: number): TerrainSample {
  const r = Math.hypot(x, z);
  const coastDist = signedDistToPolygon(x, z, ANTARCTICA_COAST_XZ);
  const isLand = coastDist >= 0;

  let isIceShelf = false;
  let shelfElev = 0;
  if (!isLand) {
    for (let i = 0; i < ICE_SHELVES.length; i++) {
      const sh = ICE_SHELVES[i];
      if (pointInPolygon(x, z, sh.poly)) {
        isIceShelf = true;
        shelfElev = sh.elevationM;
        break;
      }
    }
  }

  let isIsland = false;
  let islandPeak = 0;
  let islandIsAntarctic = true;
  if (!isLand && !isIceShelf) {
    for (let i = 0; i < ISLANDS.length; i++) {
      const isl = ISLANDS[i];
      if (pointInPolygon(x, z, isl.poly)) {
        isIsland = true;
        islandPeak = isl.peakM;
        islandIsAntarctic = isl.isAntarctic;
        break;
      }
    }
  }

  const nLow = fbm2D(x * 0.48 + 3.1, z * 0.48 - 1.7, 4);
  const nMid = fbm2D(x * 1.45 - 5.2, z * 1.45 + 2.4, 3);
  const nRidge = ridgedNoise2D(x * 2.25 + 1.4, z * 2.25 - 0.8, 4);
  const nFine = ridgedNoise2D(x * 5.2 - 0.6, z * 5.2 + 1.1, 3);

  let domeSum = 0;
  for (let i = 0; i < ICE_DOMES.length; i++) {
    const f = ICE_DOMES[i];
    const dx = x - f.x;
    const dz = z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < f.sigma * f.sigma * 8.0) {
      domeSum = Math.max(domeSum, f.amp * Math.exp(-d2 / (2 * f.sigma * f.sigma)));
    }
  }

  let bedFeature = 0;
  for (let i = 0; i < BEDROCK_FEATURES.length; i++) {
    const f = BEDROCK_FEATURES[i];
    const dx = x - f.x;
    const dz = z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < f.sigma * f.sigma * 9.0) {
      // Slightly sharpen mountain cores while keeping basins broad
      const k = f.amp > 0 ? 1.0 + 0.22 * nRidge : 1.0;
      bedFeature += f.amp * Math.exp(-d2 / (2 * f.sigma * f.sigma)) * k;
    }
  }

  let gravity = nLow * 28 + nMid * 14;
  for (let i = 0; i < GRAVITY_LOBES.length; i++) {
    const f = GRAVITY_LOBES[i];
    const dx = x - f.x;
    const dz = z - f.z;
    gravity += f.amp * Math.exp(-(dx * dx + dz * dz) / (2 * f.sigma * f.sigma));
  }

  if (isLand) {
    const edgeProfile = smoothstep(0, 1.15, coastDist);
    const escarpment = Math.pow(edgeProfile, 0.36);
    const iceBase = 320 + escarpment * 1480;
    let iceSurfaceM = Math.max(
      iceBase,
      domeSum * smoothstep(0, 0.5, coastDist) + 210 * escarpment
    );
    iceSurfaceM += nMid * 115 + nLow * 140;

    const eastBias = smoothstep(-0.5, 0.85, x / (r + 0.001));
    let bedrockM =
      lerp(-380, 380, eastBias) +
      bedFeature +
      (nRidge * 620 + nFine * 260) * smoothstep(0.08, 1.0, coastDist) +
      nLow * 220;

    const isRockOutcrop = bedrockM > iceSurfaceM - 160 || (bedFeature > 1800 && nRidge > 0.42);
    if (isRockOutcrop) {
      bedrockM = Math.max(bedrockM, iceSurfaceM + nRidge * 210 + nFine * 110);
      iceSurfaceM = Math.max(iceSurfaceM, bedrockM);
    }

    const iceThicknessM = Math.max(0, iceSurfaceM - bedrockM);

    let velocity = 12 + (1 - escarpment) * 260 + Math.abs(nMid) * 45;
    for (let i = 0; i < ICE_STREAMS.length; i++) {
      const s = ICE_STREAMS[i];
      const dx = x - s.x;
      const dz = z - s.z;
      velocity += s.amp * Math.exp(-(dx * dx + dz * dz) / (2 * s.sigma * s.sigma));
    }

    return {
      isLand: true,
      isIceShelf: false,
      isIsland: false,
      isRockOutcrop,
      coastSignedDist: coastDist,
      iceSurfaceM,
      bedrockM,
      bathymetryM: Math.min(bedrockM, -20),
      iceThicknessM,
      iceVelocityMPerYr: clamp(velocity, 2, 4800),
      gravityAnomalyMGal: gravity,
    };
  }

  if (isIceShelf) {
    const shelfDepth = -490 - Math.abs(nLow) * 320 + nMid * 110;
    const shelfVel = 420 + Math.abs(nMid) * 320 + smoothstep(-1.4, -0.1, coastDist) * 250;
    return {
      isLand: false,
      isIceShelf: true,
      isIsland: false,
      isRockOutcrop: false,
      coastSignedDist: coastDist,
      iceSurfaceM: shelfElev + nMid * 6,
      bedrockM: shelfDepth,
      bathymetryM: shelfDepth,
      iceThicknessM: lerp(260, 680, smoothstep(-1.6, 0, coastDist)),
      iceVelocityMPerYr: shelfVel,
      gravityAnomalyMGal: gravity - 18,
    };
  }

  if (isIsland) {
    const h = islandPeak * (0.42 + 0.58 * (nRidge * 0.72 + nFine * 0.28));
    return {
      isLand: true,
      isIceShelf: false,
      isIsland: true,
      isRockOutcrop: !islandIsAntarctic || nRidge > 0.5,
      coastSignedDist: 0.08,
      iceSurfaceM: h,
      bedrockM: islandIsAntarctic ? h * 0.88 : h,
      bathymetryM: -180,
      iceThicknessM: islandIsAntarctic ? h * 0.12 : 0,
      iceVelocityMPerYr: 0,
      gravityAnomalyMGal: gravity + 25,
    };
  }

  const shelfDrop = smoothstep(-0.16, -1.15, coastDist);
  const midOceanRidge =
    Math.sin(r * 1.65 + Math.atan2(z, x) * 2.0 + nLow * 2.0) * 620 * smoothstep(0.25, 1.0, shelfDrop);
  let bathy =
    -320 - shelfDrop * 4150 + midOceanRidge + nLow * 560 + nMid * 280 + nFine * 140 * shelfDrop;

  const [tx, tz] = latLonToXZ(-57.5, -26.0);
  const trenchDist = Math.hypot(x - tx, z - tz);
  bathy -= 2650 * Math.exp(-(trenchDist * trenchDist) / (2 * 0.85 * 0.85));

  return {
    isLand: false,
    isIceShelf: false,
    isIsland: false,
    isRockOutcrop: false,
    coastSignedDist: coastDist,
    iceSurfaceM: 0,
    bedrockM: clamp(bathy, -6800, -10),
    bathymetryM: clamp(bathy, -6800, -10),
    iceThicknessM: 0,
    iceVelocityMPerYr: 0,
    gravityAnomalyMGal: gravity,
  };
}

/**
 * Smooth atmospheric height envelope (meters) so wind streamlines glide cleanly
 * over the continent with zero jagged vertical kinks through sharp peaks.
 */
export function sampleWindEnvelopeM(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const east = Math.exp(-((x - 1.4) * (x - 1.4) + (z + 0.1) * (z + 0.1)) / 9.5) * 4100;
  const west = Math.exp(-((x + 2.3) * (x + 2.3) + (z - 0.8) * (z - 0.8)) / 4.2) * 2400;
  const outer = smoothstep(7.2, 3.8, r) * 1400;
  return Math.max(east, west, outer);
}

export function getSeaIceExtentMultiplier(month: number): number {
  const phase = Math.cos(((month - 8.0) / 12) * Math.PI * 2);
  return lerp(0.18, 1.0, (phase + 1) * 0.5);
}

export function sampleSeaIcePresence(x: number, z: number, coastDist: number, month: number): number {
  if (coastDist >= 0) return 0;
  const extent = getSeaIceExtentMultiplier(month);
  const theta = Math.atan2(z, x);
  const weddellRossBoost =
    0.45 * Math.pow(Math.max(0, Math.sin(theta - 2.35)), 2) +
    0.55 * Math.pow(Math.max(0, Math.cos(theta - 1.55)), 2);
  const maxBand = (0.65 + 2.45 * extent) * (0.72 + weddellRossBoost * 0.72);
  const edgeNoise = fbm2D(x * 0.9 + month * 0.4, z * 0.9 - month * 0.3, 3) * 0.45;
  const d = -coastDist;
  return smoothstep(maxBand + edgeNoise + 0.38, maxBand + edgeNoise - 0.35, d);
}

export function sampleTemperatureC(
  x: number,
  z: number,
  iceSurfaceM: number,
  isLand: boolean,
  month: number,
  liveWeather?: Record<string, StationWeather>
): number {
  const [lat] = xzToLatLon(x, z);
  const season = Math.cos(((month - 0.5) / 12) * Math.PI * 2);
  const latNorm = clamp((Math.abs(lat) - 54) / 36, 0, 1);

  const oceanBase = lerp(-1.8, 4.2, (season + 1) * 0.5);
  const landBase = lerp(-18, -2, (season + 1) * 0.5) - latNorm * lerp(26, 9, (season + 1) * 0.5);
  let t = isLand ? landBase - (iceSurfaceM / 1000) * 8.4 : lerp(oceanBase, -6.0, latNorm * 0.75);
  t += Math.sin(Math.atan2(z, x) * 3.0 + month * 0.7) * (isLand ? 1.5 : 2.6);

  if (liveWeather && Object.keys(liveWeather).length > 0) {
    let wSum = 0;
    let deltaSum = 0;
    for (let i = 0; i < RESEARCH_STATIONS.length; i++) {
      const st = RESEARCH_STATIONS[i];
      const obs = liveWeather[st.id];
      if (!obs || obs.source !== 'live') continue;
      const [sx, sz] = latLonToXZ(st.lat, st.lon);
      const d2 = (x - sx) * (x - sx) + (z - sz) * (z - sz);
      const weight = Math.exp(-d2 / 5.5);
      const clim = getClimatologyWeather(st, month);
      deltaSum += (obs.temperatureC - clim.temperatureC) * weight;
      wSum += weight;
    }
    if (wSum > 0.01) {
      t += clamp(deltaSum / (wSum + 0.35), -14, 14);
    }
  }
  return t;
}

export function sampleWindVector(
  x: number,
  z: number,
  timeSec: number,
  month: number
): { vx: number; vz: number; speedMs: number; pressureHpa: number } {
  const r = Math.hypot(x, z) + 1e-4;
  const rx = x / r;
  const rz = z / r;
  const txEast = -rz;
  const tzEast = rx;

  const season = Math.cos(((month - 0.5) / 12) * Math.PI * 2);
  const winterFactor = lerp(1.32, 0.85, (season + 1) * 0.5);

  const westerliesBand = smoothstep(4.2, 6.9, r);
  const katabaticBand = 1.0 - westerliesBand;

  const katSpeed = (0.45 + 0.95 * smoothstep(0.6, 3.8, r)) * katabaticBand * winterFactor;
  let vx = (rx * 0.62 - txEast * 0.78) * katSpeed;
  let vz = (rz * 0.62 - tzEast * 0.78) * katSpeed;

  const westProfile = Math.exp(-Math.pow((r - 7.9) / 2.6, 2)) + 0.35 * smoothstep(6.0, 9.8, r);
  const westSpeed = westProfile * 1.45 * westerliesBand * winterFactor;
  vx += txEast * westSpeed;
  vz += tzEast * westSpeed;

  let pressure = 982 + 24 * smoothstep(5.5, 0.4, r) - 10 * Math.exp(-Math.pow((r - 6.3) / 1.4, 2));
  const cyclones = [
    { baseR: 6.7, baseAng: 0.3, speed: 0.045, strength: 1.05, depth: 28 },
    { baseR: 7.4, baseAng: 2.35, speed: 0.036, strength: 0.88, depth: 23 },
    { baseR: 6.9, baseAng: 4.5, speed: 0.052, strength: 0.95, depth: 25 },
  ];

  for (let i = 0; i < cyclones.length; i++) {
    const c = cyclones[i];
    const ang = c.baseAng + timeSec * c.speed;
    const cx = Math.sin(ang) * c.baseR;
    const cz = -Math.cos(ang) * c.baseR;
    const dx = x - cx;
    const dz = z - cz;
    const d2 = dx * dx + dz * dz;
    const gauss = Math.exp(-d2 / 3.4);
    const d = Math.sqrt(d2) + 0.15;
    const swirl = c.strength * gauss * (d / (d + 0.55));
    vx += (-dz / d - (dx / d) * 0.22) * swirl;
    vz += (dx / d - (dz / d) * 0.22) * swirl;
    pressure -= c.depth * gauss;
  }

  const speedMs = clamp(Math.hypot(vx, vz) * 14.5, 1.5, 38.0);
  return { vx, vz, speedMs, pressureHpa: pressure };
}

export function buildProbeReading(
  x: number,
  z: number,
  month: number,
  timeSec: number,
  liveWeather?: Record<string, StationWeather>
): ProbeReading {
  const [lat, lon] = xzToLatLon(x, z);
  const sample = sampleTerrain(x, z);
  const seaIceVal = sampleSeaIcePresence(x, z, sample.coastSignedDist, month);
  const temp = sampleTemperatureC(x, z, sample.iceSurfaceM, sample.isLand, month, liveWeather);
  const wind = sampleWindVector(x, z, timeSec, month);
  const windDirDeg = (Math.atan2(wind.vx, -wind.vz) * (180 / Math.PI) + 180 + 360) % 360;

  let zone: ProbeReading['zone'] = 'Southern Ocean';
  if (sample.isIsland) zone = 'Island';
  else if (sample.isRockOutcrop) zone = 'Rock Outcrop';
  else if (sample.isLand) zone = 'Ice Sheet';
  else if (sample.isIceShelf) zone = 'Ice Shelf';
  else if (seaIceVal > 0.45) zone = 'Sea Ice';

  return {
    lat,
    lon,
    iceSurfaceM: Math.round(sample.iceSurfaceM),
    bedrockM: Math.round(sample.bedrockM),
    iceThicknessM: Math.round(sample.iceThicknessM),
    bathymetryM: Math.round(sample.bathymetryM),
    temperatureC: Math.round(temp * 10) / 10,
    windSpeedMs: Math.round(wind.speedMs * 10) / 10,
    windDirDeg: Math.round(windDirDeg),
    pressureHpa: Math.round(wind.pressureHpa),
    iceVelocityMPerYr: Math.round(sample.iceVelocityMPerYr),
    gravityAnomalyMGal: Math.round(sample.gravityAnomalyMGal),
    solarElevDeg: Math.round(getSolarElevationDeg(lat, lon) * 10) / 10,
    zone,
  };
}

/**
 * Generate a 108-point Bedmap cross-section transect slicing straight through
 * the South Pole along azimuth `angleDeg` (0° = Prime Meridian to 180°).
 */
export function sampleTransectProfile(angleDeg: number, steps = 108): TransectSample[] {
  const rad = (angleDeg * Math.PI) / 180;
  const maxR = 7.6; // ~±3,000 km across continent & margins
  const out: TransectSample[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / (steps - 1)) * 2 - 1; // -1..+1
    const distR = t * maxR;
    const x = Math.sin(rad) * distR;
    const z = -Math.cos(rad) * distR;
    const [lat, lon] = xzToLatLon(x, z);
    const s = sampleTerrain(x, z);
    out.push({
      distKm: Math.round(t * 3050),
      lat,
      lon,
      iceSurfaceM: Math.round(s.iceSurfaceM),
      bedrockM: Math.round(s.bedrockM),
      bathymetryM: Math.round(s.bathymetryM),
      isLand: s.isLand,
      isIceShelf: s.isIceShelf,
    });
  }
  return out;
}
