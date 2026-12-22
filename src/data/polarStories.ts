/**
 * Grounded Antarctic educational content: live webcam stations, penguin species guide,
 * Scott vs Amundsen 1911-1912 South Pole expedition comparison, and cosmic speed math.
 */

export const LIVE_CAM_STATION_IDS = new Set([
  'south-pole',
  'mcmurdo',
  'scott-base',
  'neumayer',
  'rothera',
  'halley',
  'mawson',
  'casey',
  'davis',
  'syowa',
  'dumont',
  'palmer',
  'troll',
  'concordia',
  'marambio',
  'union-glacier',
]);

export interface PenguinSpeciesInfo {
  id: 'emperor' | 'adelie' | 'chinstrap';
  name: string;
  heightCm: string;
  weightKg: string;
  breeding: string;
  idMark: string;
  fact: string;
  accent: string;
}

export const PENGUIN_SPECIES: PenguinSpeciesInfo[] = [
  {
    id: 'emperor',
    name: 'Emperor',
    heightCm: '110–130 cm',
    weightKg: '23–45 kg',
    breeding: 'Antarctic Winter (on sea ice)',
    idMark: 'Golden orange ear & neck patch',
    fact: 'Largest penguin; dives to 560 m and holds breath 20+ min while males balance one egg in −40°C blizzards.',
    accent: '#f59e0b',
  },
  {
    id: 'adelie',
    name: 'Adélie',
    heightCm: '65–75 cm',
    weightKg: '4–6 kg',
    breeding: 'Antarctic Summer (pebble nests)',
    idMark: 'Crisp white ring around black eye',
    fact: 'Classic tuxedo swimmer; males gift smooth pebbles to mates and gather in mega-colonies like Danger Islands (~750k pairs).',
    accent: '#38bdf8',
  },
  {
    id: 'chinstrap',
    name: 'Chinstrap',
    heightCm: '68–76 cm',
    weightKg: '3.5–5.5 kg',
    breeding: 'Summer (volcanic rocky shores)',
    idMark: 'Thin black line under white chin',
    fact: 'Boldest climber of the Antarctic Peninsula, taking thousands of tiny 4-second micro-naps per day to guard chicks.',
    accent: '#a78bfa',
  },
];

export const SCOTT_AMUNDSEN_STORY = {
  title: 'Race to the South Pole (1911–1912)',
  subtitle: 'Two expeditions, opposite strategies, 34 days apart',
  teams: [
    {
      name: 'Roald Amundsen (Norway)',
      date: 'Reached Pole: Dec 14, 1911',
      base: 'Bay of Whales (Ross Ice Shelf)',
      route: 'Axel Heiberg Glacier (~2,980 km round trip)',
      transport: '52 Greenland sled dogs & skis',
      outcome: 'All 5 men returned safely in Jan 1912 (99 days).',
      keyTip: 'Relied on Inuit fur clothing, dogsled supply depots marked with black flags, and brisk ski pace.',
      accent: '#34d399',
    },
    {
      name: 'Robert Falcon Scott (UK)',
      date: 'Reached Pole: Jan 17, 1912',
      base: 'Cape Evans / McMurdo Sound',
      route: 'Beardmore Glacier (~2,840 km round trip)',
      transport: 'Man-hauling, Siberian ponies & early motor sledges',
      outcome: 'Found Norway’s tent already there; perished in a blizzard 18 km short of One Ton Depot.',
      keyTip: 'Carried 16 kg of fossil rock specimens to the end — proving Antarctic forests existed 250M yrs ago.',
      accent: '#fb923c',
    },
  ],
};

export interface RingSpeedInfo {
  label: string;
  latDeg: number;
  kmh: number;
  mph: number;
  kmPerMin: number;
  kmPerSec: number;
  miPerSec: number;
}

const EARTH_RADIUS_KM = 6378.137;
const SIDEREAL_HR = 23.9344696;
const KM_TO_MI = 0.621371;

export function getLatitudeRingSpeed(label: string, latDeg: number): RingSpeedInfo {
  const r = EARTH_RADIUS_KM * Math.cos((Math.abs(latDeg) * Math.PI) / 180);
  const circKm = 2 * Math.PI * r;
  const kmh = circKm / SIDEREAL_HR;
  const mph = kmh * KM_TO_MI;
  const kmPerMin = kmh / 60;
  const kmPerSec = kmh / 3600;
  return {
    label,
    latDeg,
    kmh,
    mph,
    kmPerMin,
    kmPerSec,
    miPerSec: kmPerSec * KM_TO_MI,
  };
}

export const ANGULAR_SPEED_INFO = {
  degPerHour: '15.04° / hr',
  degPerMin: '0.251° / min',
  degPerSec: '0.00418° / sec',
};

export const COSMIC_SPEEDS = {
  earthOrbitKmh: 107_200,
  earthOrbitMph: 66_600,
  earthOrbitKms: 29.78,
  earthOrbitMis: 18.5,
  sunMilkyWayKmh: 828_000,
  sunMilkyWayMph: 514_000,
  sunMilkyWayKms: 230,
  sunMilkyWayMis: 143,
  galacticYearMyr: 230,
  cmbKmh: 2_160_000,
  cmbMph: 1_340_000,
  cmbKms: 600,
};

export const GLASS_RING_SPEEDS: RingSpeedInfo[] = [
  getLatitudeRingSpeed('Equator (0°)', 0),
  getLatitudeRingSpeed('Tropics (±23.44°)', 23.44),
  getLatitudeRingSpeed('Antarctic Circle (66.56°S)', -66.56),
  getLatitudeRingSpeed('South Pole (90°S)', -90),
];

export type CamSceneKind =
  | 'volcano'
  | 'plateau'
  | 'peninsula'
  | 'ice-shelf'
  | 'coastal'
  | 'runway';

export interface StationWebcamInfo {
  stationId: string;
  camName: string;
  operator: string;
  officialUrl: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
  updateNote: string;
  bearingLabel: string;
  sceneKind: CamSceneKind;
}

export const STATION_WEBCAMS: Record<string, StationWebcamInfo> = {
  mcmurdo: {
    stationId: 'mcmurdo',
    camName: 'Arrival Heights / Hut Point Cam',
    operator: 'US Antarctic Program (NSF)',
    officialUrl: 'https://www.usap.gov/webcams/mcmurdo',
    secondaryUrl: 'https://www.windy.com/webcams/Antarctica',
    secondaryLabel: 'Windy Map Cam',
    updateNote: 'Updated intervals · Mt. Erebus & Ross Ice Shelf',
    bearingLabel: 'North across McMurdo Sound toward Mt. Erebus',
    sceneKind: 'volcano',
  },
  'south-pole': {
    stationId: 'south-pole',
    camName: 'NOAA ARO Live Camera',
    operator: 'NOAA Global Monitoring Lab',
    officialUrl: 'https://gml.noaa.gov/obop/spo/livecamera.html',
    secondaryUrl: 'https://www.usap.gov/',
    secondaryLabel: 'USAP Portal',
    updateNote: '~15 min snapshots · Dark Mar–Sep (polar night)',
    bearingLabel: 'Looking across the South Pole plateau (2,835 m)',
    sceneKind: 'plateau',
  },
  palmer: {
    stationId: 'palmer',
    camName: 'Palmer & Torgersen Island Cam',
    operator: 'US Antarctic Program (NSF)',
    officialUrl: 'https://www.usap.gov/webcams/palmer',
    secondaryUrl: 'https://www.windy.com/webcams/Antarctica',
    secondaryLabel: 'Windy Map Cam',
    updateNote: 'Station & Adélie penguin colony viewpoint',
    bearingLabel: 'Across Arthur Harbor toward Torgersen Island',
    sceneKind: 'peninsula',
  },
  neumayer: {
    stationId: 'neumayer',
    camName: 'Neumayer III Tower Panorama',
    operator: 'Alfred Wegener Institute (AWI)',
    officialUrl: 'https://www.awi.de/en/nc/en/science/long-term-observations/atmosphere/neumayer-station/webcam.html',
    updateNote: 'Elevated hydraulic station · B&W in polar night',
    bearingLabel: 'West across the Ekström Ice Shelf',
    sceneKind: 'ice-shelf',
  },
  rothera: {
    stationId: 'rothera',
    camName: 'Rothera Research Station Cam',
    operator: 'British Antarctic Survey (BAS)',
    officialUrl: 'https://www.bas.ac.uk/data/our-data/webcams/rothera-webcam/',
    updateNote: 'Gravel runway & Adelaide Island mountains',
    bearingLabel: 'Across Ryder Bay & Antarctic Peninsula peaks',
    sceneKind: 'peninsula',
  },
  halley: {
    stationId: 'halley',
    camName: 'Halley VI Brunt Ice Shelf Cam',
    operator: 'British Antarctic Survey (BAS)',
    officialUrl: 'https://www.bas.ac.uk/data/our-data/images/webcams/halley-webcam/',
    updateNote: 'Relocatable blue/red ski-mounted modules',
    bearingLabel: 'Across the floating Brunt Ice Shelf',
    sceneKind: 'ice-shelf',
  },
  mawson: {
    stationId: 'mawson',
    camName: 'Mawson Horseshoe Harbour Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/mawson/',
    updateNote: 'Oldest continuous station south of 66.5°S',
    bearingLabel: 'Over Horseshoe Harbour toward the ice plateau',
    sceneKind: 'coastal',
  },
  davis: {
    stationId: 'davis',
    camName: 'Davis Vestfold Hills Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/davis/',
    updateNote: 'Ice-free oasis & coastal sea-ice channel',
    bearingLabel: 'Out across Prydz Bay sea ice',
    sceneKind: 'coastal',
  },
  casey: {
    stationId: 'casey',
    camName: 'Casey Windmill Islands Cam',
    operator: 'Australian Antarctic Program (AAD)',
    officialUrl: 'https://www.antarctica.gov.au/antarctic-operations/webcams/casey/',
    updateNote: 'Known for extreme katabatic winds & snowdrifts',
    bearingLabel: 'Over Newcomb Bay & Windmill Islands',
    sceneKind: 'coastal',
  },
  'scott-base': {
    stationId: 'scott-base',
    camName: 'Scott Base & Ross Island Cam',
    operator: 'Antarctica New Zealand',
    officialUrl: 'https://www.antarcticanz.govt.nz/scott-base/webcams',
    updateNote: 'Classic green base buildings & Observation Hill',
    bearingLabel: 'Over Pram Point toward the Ross Ice Shelf',
    sceneKind: 'volcano',
  },
  syowa: {
    stationId: 'syowa',
    camName: 'Syowa East Ongul Island Cam',
    operator: 'NIPR Japan (VISHOP Portal)',
    officialUrl: 'https://www.nipr.ac.jp/~webcam/',
    updateNote: 'Automated roof & east-facing cameras',
    bearingLabel: 'Across Lützow-Holm Bay & sea ice',
    sceneKind: 'coastal',
  },
  troll: {
    stationId: 'troll',
    camName: 'Troll & Trollhaugen Observatory',
    operator: 'Norwegian Polar Institute',
    officialUrl: 'https://www.npolar.no/',
    updateNote: 'Queen Maud Land nunataks & blue-ice airfield',
    bearingLabel: 'Across Jutulsessen ice-free rock valley',
    sceneKind: 'runway',
  },
  concordia: {
    stationId: 'concordia',
    camName: 'Concordia / Dome C Weather Portal',
    operator: 'IPEV / PNRA (Climantartide)',
    officialUrl: 'https://www.climantartide.it/',
    updateNote: 'Internal observatory telemetry & intermittent shots',
    bearingLabel: 'Flat 3,233 m East Antarctic Dome C plateau',
    sceneKind: 'plateau',
  },
  dumont: {
    stationId: 'dumont',
    camName: "Dumont d'Urville Station Portal",
    operator: 'French Polar Institute (IPEV)',
    officialUrl: 'https://institut-polaire.fr/',
    updateNote: 'Petrels Island · Famous Emperor penguin rookery',
    bearingLabel: 'Across Adélie Coast sea ice & rocky islets',
    sceneKind: 'coastal',
  },
  marambio: {
    stationId: 'marambio',
    camName: 'Marambio Base Weather Portal',
    operator: 'SMN Argentina',
    officialUrl: 'https://www.smn.gob.ar/',
    updateNote: 'Seymour Island permafrost plateau & airstrip',
    bearingLabel: 'Over Weddell Sea coast & volcanic ridges',
    sceneKind: 'peninsula',
  },
  'union-glacier': {
    stationId: 'union-glacier',
    camName: 'Union Glacier Blue-Ice Runway',
    operator: 'Windy / ALE Expedition Area',
    officialUrl: 'https://www.windy.com/webcams/Antarctica',
    updateNote: 'Regional weather cameras · Heritage Range peaks',
    bearingLabel: 'Blue-ice runway facing the Ellsworth Mountains',
    sceneKind: 'runway',
  },
};

export interface AntarcticLawInfo {
  statute: string;
  article: string;
  summary: string;
  penalty: string;
  minDistance: string;
}

export const ANTARCTIC_WILDLIFE_LAWS: AntarcticLawInfo[] = [
  {
    statute: 'Antarctic Treaty — Madrid Protocol',
    article: 'Annex II (Conservation of Fauna & Flora)',
    summary:
      'Strictly bans "taking" (killing, injuring, handling, molesting) or "harmful interference" — including driving vehicles or flying aircraft in a way that disturbs penguin colonies.',
    penalty: 'Mandatory permit revocation & home-nation criminal prosecution',
    minDistance: '5 m (16 ft) from penguins · 15 m from penguin highways',
  },
  {
    statute: 'U.S. Antarctic Conservation Act (ACA)',
    article: 'Public Law 95-541',
    summary:
      'Illegal for citizens or expeditions to harass, injure, or strike native Antarctic birds/mammals without a federal scientific permit.',
    penalty: 'Civil & criminal fines of $10,000+ per violation and up to 1 YEAR in prison',
    minDistance: '5 m general · up to 50 m for Emperor penguin groups',
  },
  {
    statute: 'Antarctic Treaty Environmental Liability',
    article: 'Vehicle, Aircraft & Vessel Rules',
    summary:
      'Operators whose Snowcat, aircraft, or boat breaches wildlife protection zones face severe enforcement under national statutes (US, Australia, NZ, UK, Norway, etc.).',
    penalty: 'Heavy fines, crew imprisonment, license loss & vessel/asset seizure',
    minDistance: 'Stop immediately if any penguin alters its behavior',
  },
  {
    statute: 'IAATO & Treaty Behavior Rule',
    article: 'Right-of-Way Mandate',
    summary:
      'Penguins always have right of way. Even outside 5 meters, if a bird stands up, calls out, or flees from your vehicle, you are legally required to halt and back away.',
    penalty: 'Permanent expedition ban & incident report to Treaty Parties',
    minDistance: 'Give wildlife a wide berth · 100 m from nesting albatrosses',
  },
];

